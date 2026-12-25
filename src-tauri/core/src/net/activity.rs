use crate::database::Database;
use crate::shared::ActivityEntry;
use crate::{Error, Result, time};

/// The list of every connection Aether has made, kept in its database.
pub struct ActivityLog(Database);

impl ActivityLog {
    pub fn new(db: Database) -> Self {
        Self(db)
    }

    /// Adds a connection that is about to be made. Give what it returns to `finish` once the result is known.
    pub(super) fn start(&self, reason: &str, address: &str) -> Result<i64> {
        self.0
            .with(|db| {
                db.execute("INSERT INTO activity (at, reason, address) VALUES (?, ?, ?)", (time::iso(time::now()), reason, address))?;
                Ok(db.last_insert_rowid())
            })
            .map_err(|_| Error::Other("Aether couldn’t open its activity list, so it didn’t connect."))
    }

    pub(super) fn finish(&self, id: i64, worked: bool) {
        // If this fails the connection is still listed, without its result.
        let _ = self.0.with(|db| db.execute("UPDATE activity SET result = ? WHERE id = ?", (if worked { "worked" } else { "failed" }, id)));
    }

    /// Newest first.
    pub fn list(&self) -> Vec<ActivityEntry> {
        self.0
            .with(|db| {
                db.prepare("SELECT id, at, reason, address, result FROM activity ORDER BY id DESC")?
                    .query_map([], |row| {
                        let result: Option<String> = row.get(4)?;
                        Ok(ActivityEntry { id: row.get(0)?, at: row.get(1)?, reason: row.get(2)?, address: row.get(3)?, failed: result.as_deref() == Some("failed") })
                    })?
                    .collect()
            })
            .unwrap_or_default()
    }
}
