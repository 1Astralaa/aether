use std::path::Path;
use std::sync::{Arc, Mutex};

use rusqlite::{Connection, Transaction};

use crate::turns::lock;
use crate::{Error, Result};

/// Each one runs once, in order. Never change or remove one that has been released: add another.
/// The first seven are the ones the Electron version used, so its database carries on working.
const MIGRATIONS: [&str; 26] = [
    // 1: settings
    "CREATE TABLE setting (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT",
    // 2: every connection made. The result is empty until it is known.
    "CREATE TABLE activity (id INTEGER PRIMARY KEY, at TEXT NOT NULL, reason TEXT NOT NULL, address TEXT NOT NULL, result TEXT) STRICT",
    // 3: games for sale and their prices in pounds
    "CREATE TABLE price (store TEXT NOT NULL, store_id TEXT NOT NULL, name TEXT NOT NULL, pence INTEGER NOT NULL, page TEXT NOT NULL, picture TEXT, checked_at TEXT NOT NULL, PRIMARY KEY (store, store_id)) STRICT",
    // 4: how far through each store's list Aether has got. Prices from before this have no place in it, so they are fetched again.
    "CREATE TABLE store_progress (store TEXT PRIMARY KEY, next_page INTEGER NOT NULL, more INTEGER NOT NULL, checked_at TEXT NOT NULL) STRICT; DELETE FROM price",
    // 5: what a store says about a game, as JSON
    "CREATE TABLE about (store TEXT NOT NULL, store_id TEXT NOT NULL, value TEXT NOT NULL, checked_at TEXT NOT NULL, PRIMARY KEY (store, store_id)) STRICT",
    // 6: connected stores, with each key encrypted by Windows, the games they say the owner has, and stores whose games are hidden
    "CREATE TABLE account (store TEXT PRIMARY KEY, secret BLOB NOT NULL, account_id TEXT NOT NULL, checked_at TEXT NOT NULL) STRICT;
     CREATE TABLE owned (store TEXT NOT NULL, store_id TEXT NOT NULL, name TEXT NOT NULL, minutes INTEGER, minutes_two_weeks INTEGER, last_played TEXT, PRIMARY KEY (store, store_id)) STRICT;
     CREATE TABLE hidden_store (store TEXT PRIMARY KEY) STRICT",
    // 7: the sale on at each store, as JSON
    "CREATE TABLE news (store TEXT PRIMARY KEY, value TEXT NOT NULL, checked_at TEXT NOT NULL) STRICT",
    // 8: each game's tags, as JSON. The stores' lists count as old, so they are fetched again with tags in.
    "ALTER TABLE price ADD COLUMN tags TEXT NOT NULL DEFAULT '[]'; UPDATE store_progress SET checked_at = ''",
    // 9: more than one account at each store, with the name each one shows. The games already saved stay with the account they came from.
    "CREATE TABLE new_account (store TEXT NOT NULL, account_id TEXT NOT NULL, name TEXT, secret BLOB NOT NULL, checked_at TEXT NOT NULL, PRIMARY KEY (store, account_id)) STRICT;
     INSERT INTO new_account (store, account_id, secret, checked_at) SELECT store, account_id, secret, checked_at FROM account;
     CREATE TABLE new_owned (store TEXT NOT NULL, account_id TEXT NOT NULL, store_id TEXT NOT NULL, name TEXT NOT NULL, minutes INTEGER, minutes_two_weeks INTEGER, last_played TEXT, PRIMARY KEY (store, account_id, store_id)) STRICT;
     INSERT INTO new_owned SELECT owned.store, account_id, store_id, name, minutes, minutes_two_weeks, last_played FROM owned JOIN account ON account.store = owned.store ORDER BY owned.rowid;
     DROP TABLE owned; DROP TABLE account;
     ALTER TABLE new_owned RENAME TO owned; ALTER TABLE new_account RENAME TO account",
    // 10: who made each game and who publishes it, as JSON, and what a store says about them. The stores' lists count as old, so they are fetched again with names in.
    "ALTER TABLE price ADD COLUMN makers TEXT NOT NULL DEFAULT '{}'; UPDATE store_progress SET checked_at = '';
     CREATE TABLE maker (name TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT",
    // 11: what Steam last had about each game in the library, as JSON, by Steam's id for the game
    "CREATE TABLE game_news (steam_id TEXT PRIMARY KEY, value TEXT NOT NULL, checked_at TEXT NOT NULL) STRICT",
    // 12: each time a game was played, as Aether timed it. `started` and `seen` are milliseconds since 1970, and `finished` is whether Aether saw it close.
    "CREATE TABLE session (game TEXT NOT NULL, started INTEGER NOT NULL, seen INTEGER NOT NULL, seconds INTEGER NOT NULL, finished INTEGER NOT NULL, PRIMARY KEY (game, started)) STRICT",
    // 13: for recaps. `copy` is the store's copy that was played, or null from before this. `session_day` splits each session
    // by the owner's own days, `store_total` is what a store last said, and `missed` is what it counted while Aether was closed.
    "ALTER TABLE session ADD COLUMN copy TEXT; ALTER TABLE session ADD COLUMN name TEXT;
     CREATE TABLE session_day (game TEXT NOT NULL, started INTEGER NOT NULL, day TEXT NOT NULL, seconds INTEGER NOT NULL, PRIMARY KEY (game, started, day)) STRICT;
     INSERT INTO session_day SELECT game, started, date(started / 1000, 'unixepoch', 'localtime'), seconds FROM session;
     CREATE TABLE store_total (copy TEXT PRIMARY KEY, minutes TEXT NOT NULL, timed INTEGER NOT NULL, at INTEGER NOT NULL) STRICT;
     CREATE TABLE missed (copy TEXT NOT NULL, name TEXT NOT NULL, since INTEGER NOT NULL, until INTEGER NOT NULL, minutes INTEGER NOT NULL, PRIMARY KEY (copy, since)) STRICT;
     CREATE TABLE recap (id TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT",
    // 14: favourites and collections. `copy` is a store's copy of a game, such as "steam:440". A deleted collection's id is never used again.
    "CREATE TABLE favourite (copy TEXT NOT NULL UNIQUE) STRICT;
     CREATE TABLE collection (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, place INTEGER NOT NULL) STRICT;
     CREATE TABLE collection_copy (collection INTEGER NOT NULL, copy TEXT NOT NULL, UNIQUE (collection, copy)) STRICT",
    // 15: the wishlist. `alert` is "drop", "price" or "off", and `target` goes with "price". `below` is what a price has to be under
    // for the next alert, in pence. `removed` can still be undone. `wish_copy` is each store's copy, kept so that its price can be
    // asked for even when it has left the Store's own list.
    "CREATE TABLE wish (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, added_pence INTEGER, alert TEXT NOT NULL, target INTEGER, below INTEGER, unseen INTEGER NOT NULL DEFAULT 0, removed INTEGER NOT NULL DEFAULT 0) STRICT;
     CREATE TABLE wish_copy (wish INTEGER NOT NULL, store TEXT NOT NULL, store_id TEXT NOT NULL, name TEXT NOT NULL, page TEXT NOT NULL, picture TEXT, was INTEGER, checked_at TEXT NOT NULL, PRIMARY KEY (wish, store, store_id)) STRICT",
    // 16: games the owner has hidden, by each store's copy, as for favourites
    "CREATE TABLE hidden_copy (copy TEXT NOT NULL UNIQUE) STRICT",
    // 17: cards the owner has joined. `game` is the same number for every copy of one game.
    "CREATE TABLE joined_copy (copy TEXT NOT NULL UNIQUE, game INTEGER NOT NULL) STRICT",
    // 18: the games Nimbus has a trophy for, by the store's copy. `achievements` is how many there were when the last one was unlocked.
    "CREATE TABLE trophy (copy TEXT PRIMARY KEY, finished TEXT, achievements INTEGER NOT NULL) STRICT",
    // 19: files the owner added. A removed one stays, so that Undo or adding the file again brings back its time and collections. An id is
    // never used again. `cover` is the name of a picture in Aether's own folder.
    "CREATE TABLE own_file (id INTEGER PRIMARY KEY AUTOINCREMENT, file TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL, options TEXT NOT NULL, cover TEXT, removed INTEGER NOT NULL DEFAULT 0) STRICT",
    // 20: what a game has to be to go in a smart collection, as JSON. Null for one whose games the owner chooses.
    "ALTER TABLE collection ADD COLUMN rules TEXT",
    // 21: games the owner has pinned to Home, by each store's copy, as for favourites
    "CREATE TABLE pinned_copy (copy TEXT NOT NULL UNIQUE) STRICT",
    // 22: every store's copy Aether has seen, and when it was new. `added` is null for one the owner already had. `seen_source` is each
    // place they come from, such as an account, once Aether has looked in it. The first look in one is never new.
    "CREATE TABLE seen_copy (copy TEXT PRIMARY KEY, added INTEGER) STRICT;
     CREATE TABLE seen_source (source TEXT PRIMARY KEY) STRICT",
    // 23: how the owner has marked each collection, such as "red" and "heart". Null for one they haven't.
    "ALTER TABLE collection ADD COLUMN colour TEXT; ALTER TABLE collection ADD COLUMN icon TEXT",
    // 24: the owner's lists that have an order: "next" for what to play next and "top" for their top 10. By each store's copy, as for favourites
    "CREATE TABLE listed_copy (list TEXT NOT NULL, copy TEXT NOT NULL, place INTEGER NOT NULL, PRIMARY KEY (list, copy)) STRICT",
    // 25: the stardust Nimbus got for each achievement, by the store's copy, and what it was spent on. Each achievement counts once and
    // for good. `rarity` is null until its store has said, and `early` is for one unlocked before Aether started counting.
    "CREATE TABLE stardust (copy TEXT NOT NULL, achievement TEXT NOT NULL, amount INTEGER NOT NULL, rarity REAL, early INTEGER NOT NULL, PRIMARY KEY (copy, achievement)) STRICT;
     CREATE TABLE nimbus_item (id TEXT PRIMARY KEY, price INTEGER NOT NULL, used INTEGER NOT NULL) STRICT",
    // 26: what the owner thinks of their games. `rating` is out of 10, or null without one, and `words` can be empty. `written` and
    // `changed` are milliseconds since 1970. `name` is for when the game isn't in the library. By each store's copy, as for favourites.
    "CREATE TABLE review (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, rating INTEGER, words TEXT NOT NULL, written INTEGER NOT NULL, changed INTEGER NOT NULL) STRICT;
     CREATE TABLE review_copy (copy TEXT NOT NULL UNIQUE, review INTEGER NOT NULL) STRICT",
];

/// Aether's database, shared by everything that keeps something in it. If it couldn't be opened, every use fails
/// and the file is left as it is.
#[derive(Clone)]
pub struct Database(Arc<Mutex<Option<Connection>>>);

impl Database {
    /// Opens the database, bringing an older one up to date.
    pub fn open(file: &Path) -> Result<Self> {
        Self::prepare(Connection::open(file)?)
    }

    pub fn in_memory() -> Result<Self> {
        Self::prepare(Connection::open_in_memory()?)
    }

    /// One that never works, for when the real one can't be opened.
    pub fn unavailable() -> Self {
        Self(Arc::new(Mutex::new(None)))
    }

    fn prepare(mut db: Connection) -> Result<Self> {
        // Blanks what is deleted, so a disconnected store's key doesn't linger in the file.
        db.pragma_update(None, "secure_delete", true)?;
        let version: u32 = db.pragma_query_value(None, "user_version", |row| row.get(0))?;
        if version as usize > MIGRATIONS.len() {
            return Err(Error::Other("This database was made by a newer version of Aether."));
        }
        for (number, change) in (1u32..).zip(MIGRATIONS).skip(version as usize) {
            let step = db.transaction()?;
            step.execute_batch(change)?;
            step.pragma_update(None, "user_version", number)?;
            step.commit()?;
        }
        Ok(Self(Arc::new(Mutex::new(Some(db)))))
    }

    pub fn with<T>(&self, work: impl FnOnce(&Connection) -> rusqlite::Result<T>) -> Result<T> {
        let db = lock(&self.0);
        Ok(work(db.as_ref().ok_or(Error::Other("There is no database."))?)?)
    }

    /// All of the changes, or none of them.
    pub fn in_one_go(&self, change: impl FnOnce(&Transaction) -> rusqlite::Result<()>) -> Result<()> {
        let mut db = lock(&self.0);
        let all = db.as_mut().ok_or(Error::Other("There is no database."))?.transaction()?;
        change(&all)?;
        Ok(all.commit()?)
    }
}
