//! Cards the owner has joined because they are the same game under two names. It is only kept here: no store is told.

use std::collections::HashMap;
use std::sync::Mutex;

use rusqlite::{Transaction, params};

use crate::Result;
use crate::database::Database;
use crate::turns::lock;

/// Each store's copy that has been joined, with a number that is the same for every copy of one game.
pub type Joined = HashMap<String, i64>;

pub struct Joins {
    db: Database,
    /// How everything was before the last change, until Aether closes.
    before: Mutex<Option<Joined>>,
}

impl Joins {
    pub fn new(db: Database) -> Self {
        Self { db, before: Mutex::default() }
    }

    /// If they can't be read, every game is shown on its own.
    pub fn get(&self) -> Joined {
        self.read().unwrap_or_default()
    }

    fn read(&self) -> Result<Joined> {
        self.db.with(|db| db.prepare("SELECT copy, game FROM joined_copy")?.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?.collect())
    }

    pub fn join(&self, copies: &[String]) -> Result<()> {
        self.change(|db| {
            let game: i64 = db.query_row("SELECT coalesce(max(game), 0) + 1 FROM joined_copy", [], |row| row.get(0))?;
            for copy in copies {
                db.execute("INSERT OR REPLACE INTO joined_copy (copy, game) VALUES (?, ?)", params![copy, game])?;
            }
            Ok(())
        })
    }

    /// Takes these copies and any others joined to them apart, even ones whose store is out of view.
    pub fn separate(&self, copies: &[String]) -> Result<()> {
        self.change(|db| {
            for copy in copies {
                db.execute("DELETE FROM joined_copy WHERE game = (SELECT game FROM joined_copy WHERE copy = ?)", [copy])?;
            }
            Ok(())
        })
    }

    /// Puts everything back as it was before the last change. False if there is nothing to undo.
    pub fn undo(&self) -> Result<bool> {
        let mut before = lock(&self.before);
        let Some(saved) = before.as_ref() else { return Ok(false) };
        self.db.in_one_go(|db| {
            db.execute("DELETE FROM joined_copy", [])?;
            for (copy, game) in saved {
                db.execute("INSERT INTO joined_copy (copy, game) VALUES (?, ?)", params![copy, game])?;
            }
            Ok(())
        })?;
        *before = None;
        Ok(true)
    }

    fn change(&self, change: impl FnOnce(&Transaction) -> rusqlite::Result<()>) -> Result<()> {
        let mut before = lock(&self.before);
        let saved = self.read()?;
        self.db.in_one_go(change)?;
        *before = Some(saved);
        Ok(())
    }
}
