//! Brings the owner's choices and Steam connection over from the Electron version, once.

use std::fs;
use std::path::Path;

use rusqlite::backup::Backup;
use rusqlite::{Connection, OpenFlags};

use crate::Result;
use crate::vault::Vault;

pub const DATABASE: &str = "aether.db";

/// Reads a key the older version saved.
pub type ReadOld<'a> = &'a dyn Fn(&[u8]) -> Result<String>;

/// Copies the older version's database if this version doesn't have one yet. The older one is only read, so it
/// carries on working. Any key that can't be brought over is left out, and the owner has to connect that store again.
/// Gives true if anything was copied.
pub fn carry_over(older: &Path, newer: &Path, read_old: ReadOld, vault: &dyn Vault) -> Result<bool> {
    let (from, to) = (older.join(DATABASE), newer.join(DATABASE));
    if to.exists() || !from.exists() {
        return Ok(false);
    }
    fs::create_dir_all(newer)?;
    // Moved into place once it is finished, so half a copy is never used.
    let part = newer.join("aether.db.part");
    let _ = fs::remove_file(&part);
    let copied = copy(&from, &part, read_old, vault).and_then(|()| Ok(fs::rename(&part, &to)?));
    if copied.is_err() {
        let _ = fs::remove_file(&part);
    }
    copied.map(|()| true)
}

fn copy(from: &Path, to: &Path, read_old: ReadOld, vault: &dyn Vault) -> Result<()> {
    let from = Connection::open_with_flags(from, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    let mut to = Connection::open(to)?;
    Backup::new(&from, &mut to)?.run_to_completion(1000, std::time::Duration::from_millis(20), None)?;
    drop(from);

    to.pragma_update(None, "secure_delete", true)?;
    // Databases from before accounts have no keys to change.
    if !to.table_exists(None, "account")? {
        return Ok(());
    }
    let all = to.transaction()?;
    let saved: Vec<(String, Vec<u8>)> = all.prepare("SELECT store, secret FROM account")?.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
    for (store, secret) in saved {
        match read_old(&secret).and_then(|key| vault.encrypt(&key)) {
            Ok(secret) => all.execute("UPDATE account SET secret = ? WHERE store = ?", (secret, store))?,
            Err(_) => {
                all.execute("DELETE FROM owned WHERE store = ?", [&store])?;
                all.execute("DELETE FROM account WHERE store = ?", [&store])?
            }
        };
    }
    Ok(all.commit()?)
}
