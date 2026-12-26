use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use crate::database::Database;
use crate::library::{Adapters, OwnedGames};
use crate::net::{NetworkGate, Request};
use crate::shared::{AccountCheck, AccountState, ActionResult, StoreAccount, StoreId};
use crate::stores::{AccountSource, OwnedGame};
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
    failures: Mutex<HashMap<StoreId, Failure>>,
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

    /// What to show for each store. Never holds the key.
    pub fn list(&self) -> Vec<StoreAccount> {
        StoreId::ALL
            .into_iter()
            .map(|store| {
                let saved = self.saved(store);
                let state = if saved.is_some() {
                    AccountState::Connected
                } else if self.is_hidden(store) {
                    AccountState::Hidden
                } else if self.source(store).is_some() {
                    AccountState::Ready
                } else {
                    AccountState::Unavailable
                };
                StoreAccount { store, state, checked_at: saved.map(|saved| saved.checked_at), problem: lock(&self.failures).get(&store).map(|failure| failure.problem.clone()) }
            })
            .collect()
    }

    /// Whether this store has an account to connect, and the owner hasn't connected it.
    pub fn is_missing(&self, store: StoreId) -> bool {
        self.source(store).is_some() && self.saved(store).is_none()
    }

    /// Checks a key with the store and saves it only if it works.
    pub fn connect(&self, store: StoreId, key: &str) -> ActionResult {
        let _turn = lock(&self.turn);
        let name = store.name();
        let Some(source) = self.source(store) else { return ActionResult::failed(format!("Aether can’t connect to {name} yet.")) };
        if !self.gate.online() {
            return ActionResult::failed(format!("Aether is Offline. Switch it to Online at the top, then connect {name}."));
        }
        let check = || -> Result<ActionResult> {
            let key = source.read_key(key)?;
            let account_id = source.find_account_id()?;
            let games = self.ask(store, source, &key, &account_id)?;
            let Ok(secret) = self.vault.encrypt(&key) else {
                return Ok(ActionResult::failed("Windows couldn’t encrypt the key, so Aether didn’t save it. Restart your PC, then try again."));
            };
            self.save(store, &secret, &account_id, &games)?;
            Ok(ActionResult::worked(format!("{name} is connected. {} {} found in your account.", games.len(), if games.len() == 1 { "game" } else { "games" })))
        };
        check().unwrap_or_else(|error| ActionResult::failed(self.explain(store, &error)))
    }

    /// Deletes the saved key and list, and hides the store's games. Works at once, even while a check is running.
    pub fn disconnect(&self, store: StoreId) -> ActionResult {
        let name = store.name();
        let deleted = self.db.in_one_go(|db| {
            db.execute("DELETE FROM account WHERE store = ?", [store.id()])?;
            db.execute("DELETE FROM owned WHERE store = ?", [store.id()])?;
            db.execute("INSERT OR IGNORE INTO hidden_store (store) VALUES (?)", [store.id()])?;
            Ok(())
        });
        if deleted.is_err() {
            return ActionResult::failed(format!("Aether couldn’t delete its saved {name} key. Close Aether, open it again, then disconnect {name} once more."));
        }
        lock(&self.failures).remove(&store);
        ActionResult::worked(format!("{name} disconnected. Aether deleted its key and hid its games. Nothing was uninstalled."))
    }

    /// Brings back games found on this PC, without connecting.
    pub fn show_installed(&self, store: StoreId) -> ActionResult {
        match self.db.with(|db| db.execute("DELETE FROM hidden_store WHERE store = ?", [store.id()])) {
            Ok(_) => ActionResult::worked(format!("Showing the {} games installed on this PC.", store.name())),
            Err(_) => ActionResult::failed("Aether couldn’t save that. Close Aether, open it again, then try once more."),
        }
    }

    /// Gets each connected store's list again if it's old, or now if `force` is true.
    pub fn refresh(&self, force: bool) -> AccountCheck {
        let _turn = lock(&self.turn);
        let (mut problems, mut checked) = (Vec::new(), false);
        for adapter in self.adapters.iter() {
            let store = adapter.id();
            let (Some(source), Some(saved)) = (adapter.account(), self.saved(store)) else { continue };
            if !self.gate.online() || !(force || self.is_due(store, &saved)) {
                continue;
            }
            match self.check(store, source, &saved) {
                Ok(saved) => checked |= saved,
                // Going Offline or disconnecting partway isn't a problem with the store.
                Err(_) if !self.gate.online() || self.saved(store).is_none() => {}
                Err(error) => {
                    let problem = self.explain(store, &error);
                    lock(&self.failures).insert(store, Failure { problem: problem.clone(), at: time::stamp(&self.clock) });
                    problems.push(problem);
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
        if self.saved(store).as_ref() != Some(saved) {
            return Ok(false);
        }
        self.save(store, &saved.secret, &saved.account_id, &games)?;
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
        let failed_at = lock(&self.failures).get(&store).map(|failure| failure.at.clone());
        let within = |since: Option<&str>, limit| time::age(&self.clock, since).is_some_and(|age| age < limit);
        !within(Some(&saved.checked_at), KEEP_FOR) && !within(failed_at.as_deref(), TRY_AGAIN)
    }

    fn saved(&self, store: StoreId) -> Option<SavedAccount> {
        self.db
            .with(|db| {
                db.query_row("SELECT secret, account_id, checked_at FROM account WHERE store = ?", [store.id()], |row| {
                    Ok(SavedAccount { secret: row.get(0)?, account_id: row.get(1)?, checked_at: row.get(2)? })
                })
            })
            .ok()
    }

    fn save(&self, store: StoreId, secret: &[u8], account_id: &str, games: &[OwnedGame]) -> Result<()> {
        self.db.in_one_go(|db| {
            db.execute(
                "INSERT INTO account (store, secret, account_id, checked_at) VALUES (?, ?, ?, ?)
                 ON CONFLICT (store) DO UPDATE SET secret = excluded.secret, account_id = excluded.account_id, checked_at = excluded.checked_at",
                (store.id(), secret, account_id, time::stamp(&self.clock)),
            )?;
            db.execute("DELETE FROM hidden_store WHERE store = ?", [store.id()])?;
            db.execute("DELETE FROM owned WHERE store = ?", [store.id()])?;
            let mut add = db.prepare("INSERT INTO owned (store, store_id, name, minutes, minutes_two_weeks, last_played) VALUES (?, ?, ?, ?, ?, ?)")?;
            for game in games {
                add.execute((store.id(), &game.store_id, &game.name, game.minutes_played.map(|n| n as i64), game.minutes_two_weeks.map(|n| n as i64), &game.last_played))?;
            }
            Ok(())
        })?;
        lock(&self.failures).remove(&store);
        Ok(())
    }
}

impl OwnedGames for Accounts {
    fn owned(&self, store: StoreId) -> Vec<OwnedGame> {
        self.db
            .with(|db| {
                db.prepare("SELECT store_id, name, minutes, minutes_two_weeks, last_played FROM owned WHERE store = ? ORDER BY rowid")?
                    .query_map([store.id()], |row| {
                        let minutes = |i| Ok::<_, rusqlite::Error>(row.get::<_, Option<i64>>(i)?.and_then(|n| u64::try_from(n).ok()));
                        Ok(OwnedGame { store_id: row.get(0)?, name: row.get(1)?, minutes_played: minutes(2)?, minutes_two_weeks: minutes(3)?, last_played: row.get(4)? })
                    })?
                    .collect()
            })
            .unwrap_or_default()
    }

    fn is_hidden(&self, store: StoreId) -> bool {
        self.db.with(|db| db.query_row("SELECT 1 FROM hidden_store WHERE store = ?", [store.id()], |_| Ok(()))).is_ok()
    }
}
