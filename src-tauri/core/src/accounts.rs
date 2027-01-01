use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use crate::database::Database;
use crate::library::{Adapters, OwnedBy, OwnedGames, person_picture};
use crate::net::{NetworkGate, Request};
use crate::shared::{AccountCheck, AccountState, ActionResult, ConnectedAccount, StoreAccount, StoreId, StorePerson};
use crate::stores::{AccountSource, OwnedGame, Person};
use crate::time::{self, Clock, HOUR, MINUTE};
use crate::turns::lock;
use crate::vault::Vault;
use crate::{Error, Result};

const WAIT: Duration = Duration::from_secs(30);
/// How long a store's list of owned games is used before asking for it again.
pub const KEEP_FOR: i64 = 6 * HOUR;
/// How long to leave a store alone after it didn't work.
pub const TRY_AGAIN: i64 = 15 * MINUTE;

#[derive(PartialEq)]
struct SavedAccount {
    secret: Vec<u8>,
    account_id: String,
    /// The name it showed when it was last checked.
    name: Option<String>,
    checked_at: String,
}

/// The last time a store's account didn't work, and why, in plain words.
struct Failure {
    problem: String,
    at: String,
}

/// The stores the owner has connected, and the games those stores say they own.
pub struct Accounts {
    db: Database,
    gate: Arc<NetworkGate>,
    adapters: Adapters,
    vault: Box<dyn Vault>,
    clock: Clock,
    failures: Mutex<HashMap<(StoreId, String), Failure>>,
    /// One thing at a time, so two checks can't overwrite each other.
    turn: Mutex<()>,
}

impl Accounts {
    pub fn new(db: Database, gate: Arc<NetworkGate>, adapters: Adapters, vault: Box<dyn Vault>, clock: Clock) -> Self {
        Self { db, gate, adapters, vault, clock, failures: Mutex::default(), turn: Mutex::default() }
    }

    fn source(&self, store: StoreId) -> Option<&dyn AccountSource> {
        self.adapters.iter().find(|adapter| adapter.id() == store)?.account()
    }

    /// The store's own page for making a key, if Aether can connect to it.
    pub fn key_page(&self, store: StoreId) -> Option<&'static str> {
        Some(self.source(store)?.key_page())
    }

    /// What to show for each store. Never holds a key.
    pub fn list(&self) -> Vec<StoreAccount> {
        StoreId::ALL.into_iter().map(|store| self.describe(store)).collect()
    }

    fn describe(&self, store: StoreId) -> StoreAccount {
        let source = self.source(store);
        let saved = self.saved(store);
        let state = if !saved.is_empty() {
            AccountState::Connected
        } else if self.is_hidden(store) {
            AccountState::Hidden
        } else if source.is_some() {
            AccountState::Ready
        } else {
            AccountState::Unavailable
        };
        let (people, using) = source.map(|source| (source.people(), source.find_account_id().ok())).unwrap_or_default();
        let show = |id: &str, name: Option<String>, person: Option<&Person>| StorePerson {
            id: id.to_owned(),
            name: person.and_then(|person| person.name.clone()).or(name),
            picture: person.and_then(|person| person.picture_file.as_ref()).map(|_| person_picture(store, id)),
            in_use: using.as_deref() == Some(id),
        };
        let others = people.iter().filter(|person| saved.iter().all(|saved| saved.account_id != person.account_id)).map(|person| show(&person.account_id, None, Some(person))).collect();
        let failures = lock(&self.failures);
        let accounts: Vec<ConnectedAccount> = saved
            .into_iter()
            .map(|saved| ConnectedAccount {
                person: show(&saved.account_id, saved.name, people.iter().find(|person| person.account_id == saved.account_id)),
                checked_at: saved.checked_at,
                problem: failures.get(&(store, saved.account_id)).map(|failure| failure.problem.clone()),
            })
            .collect();
        StoreAccount {
            store,
            state,
            checked_at: accounts.iter().map(|account| account.checked_at.clone()).min(),
            problem: accounts.iter().find_map(|account| account.problem.clone()),
            accounts,
            others,
        }
    }

    /// Whether this store has an account to connect, and the owner hasn't connected one.
    pub fn is_missing(&self, store: StoreId) -> bool {
        self.source(store).is_some() && self.saved(store).is_empty()
    }

    /// Checks a key with the store and saves it only if it works. `account_id` is the account to connect, or None for
    /// the one the store is using.
    pub fn connect(&self, store: StoreId, key: &str, account_id: Option<&str>) -> ActionResult {
        let _turn = lock(&self.turn);
        let name = store.name();
        let Some(source) = self.source(store) else { return ActionResult::failed(format!("Aether can’t connect to {name} yet.")) };
        if !self.gate.online() {
            return ActionResult::failed(format!("Aether is Offline. Switch it to Online at the top, then connect {name}."));
        }
        let check = || -> Result<ActionResult> {
            let key = source.read_key(key)?;
            let account_id = match account_id {
                Some(id) => id.to_owned(),
                None => source.find_account_id()?,
            };
            let Some(person) = source.people().into_iter().find(|person| person.account_id == account_id) else {
                return Ok(ActionResult::failed(format!("Aether can’t find that account on this PC. Sign in to it in {name}, then try again.")));
            };
            let games = self.ask(store, source, &key, &account_id)?;
            let Ok(secret) = self.vault.encrypt(&key) else {
                return Ok(ActionResult::failed("Windows couldn’t encrypt the key, so Aether didn’t save it. Restart your PC, then try again."));
            };
            self.save(store, &secret, &account_id, person.name.as_deref(), &games)?;
            let connected = person.name.as_deref().unwrap_or(name);
            Ok(ActionResult::worked(format!("{connected} is connected. {} {} found in your account.", games.len(), if games.len() == 1 { "game" } else { "games" })))
        };
        check().unwrap_or_else(|error| ActionResult::failed(self.explain(store, &error)))
    }

    /// Deletes one account's saved key and list, or every account's if that is None. Hides the store's games once none is
    /// left. Works at once, even while a check is running.
    pub fn disconnect(&self, store: StoreId, account_id: Option<&str>) -> ActionResult {
        let name = store.name();
        let who = account_id.and_then(|id| self.describe(store).accounts.into_iter().find(|account| account.person.id == id)?.person.name);
        let mut last = true;
        let deleted = self.db.in_one_go(|db| {
            for table in ["account", "owned"] {
                db.execute(&format!("DELETE FROM {table} WHERE store = ?1 AND (?2 IS NULL OR account_id = ?2)"), (store.id(), account_id))?;
            }
            last = db.query_row("SELECT count(*) FROM account WHERE store = ?", [store.id()], |row| row.get::<_, i64>(0))? == 0;
            if last {
                db.execute("INSERT OR IGNORE INTO hidden_store (store) VALUES (?)", [store.id()])?;
            }
            Ok(())
        });
        if deleted.is_err() {
            return ActionResult::failed(format!("Aether couldn’t delete its saved {name} key. Close Aether, open it again, then disconnect {name} once more."));
        }
        lock(&self.failures).retain(|(of, id), _| *of != store || account_id.is_some_and(|account_id| account_id != id));
        if last {
            return ActionResult::worked(format!("{name} disconnected. Aether deleted its key and hid its games. Nothing was uninstalled."));
        }
        let who = who.unwrap_or_else(|| "That account".into());
        ActionResult::worked(format!("{who} disconnected. Aether deleted its key and its list of games. Nothing was uninstalled."))
    }

    /// Brings back games found on this PC, without connecting.
    pub fn show_installed(&self, store: StoreId) -> ActionResult {
        match self.db.with(|db| db.execute("DELETE FROM hidden_store WHERE store = ?", [store.id()])) {
            Ok(_) => ActionResult::worked(format!("Showing the {} games installed on this PC.", store.name())),
            Err(_) => ActionResult::failed("Aether couldn’t save that. Close Aether, open it again, then try once more."),
        }
    }

    /// Lets `ask` use a connected account's key. Its errors reach the owner through whoever called this, so they must never hold the key.
    pub fn with_key<T>(&self, store: StoreId, ask: impl FnOnce(&str) -> Result<T>) -> Result<T> {
        let name = store.name();
        let saved = self.saved(store).into_iter().next().ok_or_else(|| Error::Account(format!("{name} isn’t connected. Connect it in Settings first.")))?;
        let key = self.vault.decrypt(&saved.secret).map_err(|_| Error::Account(format!("Windows couldn’t unlock the saved {name} key. Disconnect {name}, then connect it again.")))?;
        ask(&key)
    }

    /// Gets each connected account's list again if it's old, or now if `force` is true.
    pub fn refresh(&self, force: bool) -> AccountCheck {
        let _turn = lock(&self.turn);
        let (mut problems, mut checked) = (Vec::new(), false);
        for adapter in self.adapters.iter() {
            let store = adapter.id();
            let Some(source) = adapter.account() else { continue };
            for saved in self.saved(store) {
                if !self.gate.online() || !(force || self.is_due(store, &saved)) {
                    continue;
                }
                match self.check(store, source, &saved) {
                    Ok(saved) => checked |= saved,
                    // Going Offline or disconnecting partway isn't a problem with the store.
                    Err(_) if !self.gate.online() || !self.is_saved(store, &saved) => {}
                    Err(error) => {
                        let problem = self.explain(store, &error);
                        lock(&self.failures).insert((store, saved.account_id), Failure { problem: problem.clone(), at: time::stamp(&self.clock) });
                        if !problems.contains(&problem) {
                            problems.push(problem);
                        }
                    }
                }
            }
        }
        AccountCheck { ok: problems.is_empty(), message: problems.join(" "), checked }
    }

    /// Whether a new list was saved.
    fn check(&self, store: StoreId, source: &dyn AccountSource, saved: &SavedAccount) -> Result<bool> {
        let name = store.name();
        let key =
            self.vault.decrypt(&saved.secret).map_err(|_| Error::Account(format!("Windows couldn’t unlock the saved {name} key. Disconnect {name}, then connect it again.")))?;
        let games = self.ask(store, source, &key, &saved.account_id)?;
        // It may have been disconnected while the store was answering.
        if !self.is_saved(store, saved) {
            return Ok(false);
        }
        // Names can change, and the store forgets one if it's removed from this PC.
        let person = source.people().into_iter().find(|person| person.account_id == saved.account_id);
        self.save(store, &saved.secret, &saved.account_id, person.and_then(|person| person.name).or_else(|| saved.name.clone()).as_deref(), &games)?;
        Ok(true)
    }

    fn ask(&self, store: StoreId, source: &dyn AccountSource, key: &str, account_id: &str) -> Result<Vec<OwnedGame>> {
        let reason = format!("Checked your {} games", store.name());
        source.owned_games(&|address, headers| self.gate.request(Request { headers, ..Request::new(address, &reason, WAIT) }), key, account_id)
    }

    /// Only ever uses words written here or by an adapter, because another error's words could hold the key.
    fn explain(&self, store: StoreId, error: &Error) -> String {
        match error {
            Error::Account(words) => words.clone(),
            _ if !self.gate.online() => "Aether went Offline before it finished. Switch to Online, then try again.".into(),
            _ => format!("{} couldn’t be reached. Check your internet connection, then try again.", store.name()),
        }
    }

    fn is_due(&self, store: StoreId, saved: &SavedAccount) -> bool {
        let failed_at = lock(&self.failures).get(&(store, saved.account_id.clone())).map(|failure| failure.at.clone());
        let within = |since: Option<&str>, limit| time::age(&self.clock, since).is_some_and(|age| age < limit);
        !within(Some(&saved.checked_at), KEEP_FOR) && !within(failed_at.as_deref(), TRY_AGAIN)
    }

    /// In the order they were connected.
    fn saved(&self, store: StoreId) -> Vec<SavedAccount> {
        self.db
            .with(|db| {
                db.prepare("SELECT secret, account_id, name, checked_at FROM account WHERE store = ? ORDER BY rowid")?
                    .query_map([store.id()], |row| Ok(SavedAccount { secret: row.get(0)?, account_id: row.get(1)?, name: row.get(2)?, checked_at: row.get(3)? }))?
                    .collect()
            })
            .unwrap_or_default()
    }

    fn is_saved(&self, store: StoreId, account: &SavedAccount) -> bool {
        self.saved(store).contains(account)
    }

    fn save(&self, store: StoreId, secret: &[u8], account_id: &str, name: Option<&str>, games: &[OwnedGame]) -> Result<()> {
        self.db.in_one_go(|db| {
            db.execute(
                "INSERT INTO account (store, account_id, name, secret, checked_at) VALUES (?, ?, ?, ?, ?)
                 ON CONFLICT (store, account_id) DO UPDATE SET name = excluded.name, secret = excluded.secret, checked_at = excluded.checked_at",
                (store.id(), account_id, name, secret, time::stamp(&self.clock)),
            )?;
            db.execute("DELETE FROM hidden_store WHERE store = ?", [store.id()])?;
            db.execute("DELETE FROM owned WHERE store = ? AND account_id = ?", [store.id(), account_id])?;
            let mut add = db.prepare("INSERT INTO owned (store, account_id, store_id, name, minutes, minutes_two_weeks, last_played) VALUES (?, ?, ?, ?, ?, ?, ?)")?;
            for game in games {
                add.execute((store.id(), account_id, &game.store_id, &game.name, game.minutes_played.map(|n| n as i64), game.minutes_two_weeks.map(|n| n as i64), &game.last_played))?;
            }
            Ok(())
        })?;
        lock(&self.failures).remove(&(store, account_id.to_owned()));
        Ok(())
    }

    fn games_of(&self, store: StoreId, account_id: &str) -> Vec<OwnedGame> {
        self.db
            .with(|db| {
                db.prepare("SELECT store_id, name, minutes, minutes_two_weeks, last_played FROM owned WHERE store = ? AND account_id = ? ORDER BY rowid")?
                    .query_map([store.id(), account_id], |row| {
                        let minutes = |i| Ok::<_, rusqlite::Error>(row.get::<_, Option<i64>>(i)?.and_then(|n| u64::try_from(n).ok()));
                        Ok(OwnedGame { store_id: row.get(0)?, name: row.get(1)?, minutes_played: minutes(2)?, minutes_two_weeks: minutes(3)?, last_played: row.get(4)? })
                    })?
                    .collect()
            })
            .unwrap_or_default()
    }
}

impl OwnedGames for Accounts {
    fn owned(&self, store: StoreId) -> Vec<OwnedBy> {
        self.saved(store).into_iter().map(|saved| OwnedBy { games: self.games_of(store, &saved.account_id), account_id: saved.account_id }).collect()
    }

    fn is_hidden(&self, store: StoreId) -> bool {
        self.db.with(|db| db.query_row("SELECT 1 FROM hidden_store WHERE store = ?", [store.id()], |_| Ok(()))).is_ok()
    }
}
