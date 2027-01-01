//! What the owner thinks of their games: a rating out of 10, a review in their own words, or both. They are only ever kept here.
//! No store is asked for its reviews or told about these, and nothing here connects.

use std::sync::{Arc, Mutex};

use rusqlite::{Connection, OptionalExtension, params};

use crate::database::Database;
use crate::library::Library;
use crate::shared::{Review, ReviewChange};
use crate::time::{self, Clock};
use crate::turns::lock;

/// In the letters the page counts, which is what its field allows.
pub const LONGEST_REVIEW: usize = 5_000;
pub const BEST: u8 = 10;
const NOT_SAVED: &str = "Aether couldn’t save that. Close Aether, open it again, then try once more.";

/// One that was deleted, so that it can be put back.
struct Deleted {
    id: i64,
    name: String,
    rating: Option<u8>,
    words: String,
    written: i64,
    changed: i64,
    copies: Vec<String>,
}

/// Each review is kept by its game's copies, as favourites are. It stays when the game leaves the library, with the name the game had.
///
/// Joining two cards can give one game two reviews. The newest is the one it shows and changes, and the other is kept as it was.
pub struct ReviewBook {
    db: Database,
    library: Arc<Library>,
    clock: Clock,
    /// Only the last one, until Aether closes.
    deleted: Mutex<Option<Deleted>>,
}

impl ReviewBook {
    pub fn new(db: Database, library: Arc<Library>, clock: Clock) -> Self {
        Self { db, library, clock, deleted: Mutex::default() }
    }

    /// Every review, the last one changed first. None if they can't be read, so that nobody takes that for having none.
    pub fn get(&self) -> Option<Vec<Review>> {
        let ids = self.library.ids_by_copy();
        self.db
            .with(|db| {
                let mut all: Vec<Review> = db
                    .prepare("SELECT id, name, rating, words, written, changed FROM review ORDER BY changed DESC, id DESC")?
                    .query_map([], |row| {
                        let at = |milliseconds| time::iso(milliseconds).unwrap_or_default();
                        Ok(Review { id: row.get(0)?, games: Vec::new(), name: row.get(1)?, rating: row.get(2)?, words: row.get(3)?, written: at(row.get(4)?), changed: at(row.get(5)?) })
                    })?
                    .collect::<rusqlite::Result<_>>()?;
                for one in &mut all {
                    for game in copies_of(db, one.id)?.iter().filter_map(|copy| ids.get(copy)) {
                        if !one.games.contains(game) {
                            one.games.push(game.clone());
                        }
                    }
                }
                Ok(all)
            })
            .ok()
    }

    /// Writes or changes a game's review. With no rating and no words there is nothing to keep, so it is deleted.
    pub fn save(&self, game: &str, rating: Option<u8>, words: &str) -> ReviewChange {
        if rating.is_some_and(|rating| !(1..=BEST).contains(&rating)) {
            return self.failed(format!("A rating has to be from 1 to {BEST}."));
        }
        let words = tidied(words);
        if words.encode_utf16().count() > LONGEST_REVIEW {
            return self.failed(format!("That review is too long. Use up to {LONGEST_REVIEW} letters."));
        }
        let copies = self.library.copy_ids(game);
        let (false, Some(name)) = (copies.is_empty(), self.library.name(game)) else {
            return self.failed("Aether can’t find that game any more. Scan again in Settings.");
        };
        let Ok(there) = self.db.with(|db| newest_of(db, &copies)) else { return self.failed(NOT_SAVED) };
        if rating.is_none() && words.is_empty() {
            return there.map_or_else(|| self.worked(None), |id| self.delete(id));
        }
        let now = (self.clock)();
        let saved = self.db.in_one_go(|db| {
            let id = match there {
                Some(id) => {
                    db.execute("UPDATE review SET name = ?, rating = ?, words = ?, changed = ? WHERE id = ?", params![name, rating, words, now, id])?;
                    id
                }
                None => {
                    db.execute("INSERT INTO review (name, rating, words, written, changed) VALUES (?, ?, ?, ?, ?)", params![name, rating, words, now, now])?;
                    db.last_insert_rowid()
                }
            };
            add(db, id, &copies)
        });
        if saved.is_err() { self.failed(NOT_SAVED) } else { self.worked(None) }
    }

    /// It can be put back until another is deleted or Aether closes.
    pub fn delete(&self, id: i64) -> ReviewChange {
        let mut deleted = lock(&self.deleted);
        let found = self.db.with(|db| {
            let found = db
                .query_row("SELECT name, rating, words, written, changed FROM review WHERE id = ?", [id], |row| {
                    Ok(Deleted { id, name: row.get(0)?, rating: row.get(1)?, words: row.get(2)?, written: row.get(3)?, changed: row.get(4)?, copies: Vec::new() })
                })
                .optional()?;
            found.map(|found| Ok(Deleted { copies: copies_of(db, id)?, ..found })).transpose()
        });
        let found = match found {
            Ok(Some(found)) => found,
            Ok(None) => return self.failed("That review isn’t there any more."),
            Err(_) => return self.failed(NOT_SAVED),
        };
        let removed = self.db.in_one_go(|db| {
            db.execute("DELETE FROM review_copy WHERE review = ?", [id])?;
            db.execute("DELETE FROM review WHERE id = ?", [id])?;
            Ok(())
        });
        if removed.is_err() {
            return self.failed(NOT_SAVED);
        }
        *deleted = Some(found);
        self.worked(Some(id))
    }

    /// Puts back the last one that was deleted, as it was.
    pub fn restore(&self, id: i64) -> ReviewChange {
        let mut deleted = lock(&self.deleted);
        let Some(last) = deleted.as_ref().filter(|last| last.id == id) else { return self.failed("That review can’t be put back any more.") };
        match self.db.with(|db| last.copies.iter().try_fold(false, |taken, copy| Ok(taken || review_of(db, copy)?.is_some()))) {
            Ok(false) => {}
            Ok(true) => return self.failed(format!("Aether can’t put that back, because you’ve reviewed {} again since.", last.name)),
            Err(_) => return self.failed(NOT_SAVED),
        }
        let back = self.db.in_one_go(|db| {
            db.execute("INSERT INTO review (id, name, rating, words, written, changed) VALUES (?, ?, ?, ?, ?, ?)", params![last.id, last.name, last.rating, last.words, last.written, last.changed])?;
            add(db, last.id, &last.copies)
        });
        if back.is_err() {
            return self.failed(NOT_SAVED);
        }
        *deleted = None;
        self.worked(None)
    }

    fn worked(&self, deleted: Option<i64>) -> ReviewChange {
        ReviewChange { ok: true, message: String::new(), reviews: self.get(), deleted }
    }

    fn failed(&self, message: impl Into<String>) -> ReviewChange {
        ReviewChange { ok: false, message: message.into(), reviews: self.get(), deleted: None }
    }
}

/// Keeps line breaks, without anything else that can't be seen or spaces round it all.
fn tidied(words: &str) -> String {
    words.replace("\r\n", "\n").chars().filter(|letter| *letter == '\n' || !letter.is_control()).collect::<String>().trim().to_owned()
}

fn review_of(db: &Connection, copy: &str) -> rusqlite::Result<Option<i64>> {
    db.query_row("SELECT review FROM review_copy WHERE copy = ?", [copy], |row| row.get(0)).optional()
}

/// The review that a game with these copies shows.
fn newest_of(db: &Connection, copies: &[String]) -> rusqlite::Result<Option<i64>> {
    let mut newest: Option<(i64, i64)> = None;
    for copy in copies {
        let found = db.query_row("SELECT changed, id FROM review JOIN review_copy ON review = id WHERE copy = ?", [copy], |row| Ok((row.get(0)?, row.get(1)?))).optional()?;
        newest = newest.max(found);
    }
    Ok(newest.map(|(_, id)| id))
}

/// A copy that already has another review keeps it.
fn add(db: &Connection, id: i64, copies: &[String]) -> rusqlite::Result<()> {
    for copy in copies {
        db.execute("INSERT OR IGNORE INTO review_copy (copy, review) VALUES (?, ?)", params![copy, id])?;
    }
    Ok(())
}

fn copies_of(db: &Connection, id: i64) -> rusqlite::Result<Vec<String>> {
    db.prepare("SELECT copy FROM review_copy WHERE review = ? ORDER BY rowid")?.query_map([id], |row| row.get(0))?.collect()
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicI64, Ordering};

    use super::*;
    use crate::Result;
    use crate::joins::Joins;
    use crate::shared::{GameKind, StoreId};
    use crate::stores::{FoundGame, StoreAdapter, StoreScan};

    /// Its games can change, as when one is uninstalled.
    struct Store(StoreId, Arc<Mutex<Vec<&'static str>>>);

    impl StoreAdapter for Store {
        fn id(&self) -> StoreId {
            self.0
        }

        fn scan(&self) -> Result<StoreScan> {
            Ok(StoreScan { found: true, games: lock(&self.1).iter().map(|name| FoundGame::new(*name, *name, GameKind::Game)).collect(), ..StoreScan::default() })
        }
    }

    struct Pc {
        library: Arc<Library>,
        gog: Arc<Mutex<Vec<&'static str>>>,
        now: Arc<AtomicI64>,
        book: ReviewBook,
    }

    /// "Both" is one card, and "Thaw" and "Thawed" can be joined.
    fn pc(db: Database) -> Pc {
        let gog = Arc::new(Mutex::new(vec!["Both", "Thawed"]));
        let stores: Vec<Arc<dyn StoreAdapter>> = vec![Arc::new(Store(StoreId::Steam, Arc::new(Mutex::new(vec!["Both", "Thaw"])))), Arc::new(Store(StoreId::Gog, Arc::clone(&gog)))];
        let library = Arc::new(Library::new(Arc::new(stores), Arc::new(Nobody), Arc::new(|_| Ok(())), Box::new(|_| Ok(()))).joined_by(Joins::new(db.clone())));
        library.scan();
        let now = Arc::new(AtomicI64::new(1_000));
        let clock = Arc::clone(&now);
        let book = ReviewBook::new(db, Arc::clone(&library), Arc::new(move || clock.fetch_add(1_000, Ordering::SeqCst)));
        Pc { library, gog, now, book }
    }

    struct Nobody;

    impl crate::library::OwnedGames for Nobody {
        fn owned(&self, _: StoreId) -> Vec<crate::library::OwnedBy> {
            Vec::new()
        }

        fn is_hidden(&self, _: StoreId) -> bool {
            false
        }
    }

    fn here() -> Pc {
        pc(Database::in_memory().unwrap())
    }

    impl Pc {
        fn all(&self) -> Vec<(Vec<String>, Option<u8>, String)> {
            self.book.get().unwrap().into_iter().map(|one| (one.games, one.rating, one.words)).collect()
        }
    }

    fn one(game: &str, rating: Option<u8>, words: &str) -> (Vec<String>, Option<u8>, String) {
        (vec![game.into()], rating, words.into())
    }

    #[test]
    fn keeps_a_rating_and_a_review_after_closing() {
        let folder = tempfile::tempdir().unwrap();
        let file = folder.path().join("aether.db");
        let first = pc(Database::open(&file).unwrap());
        assert_eq!(first.all(), []);
        assert!(first.book.save("steam:Both", Some(9), "").ok);
        assert!(first.book.save("steam:Both", Some(8), "  Lovely.\r\n\r\nToo short,\u{7} though. 🗺️\n").ok);
        assert!(first.book.save("steam:Thaw", None, "Not for me").ok);
        let again = pc(Database::open(&file).unwrap());
        assert_eq!(again.all(), [one("steam:Thaw", None, "Not for me"), one("steam:Both", Some(8), "Lovely.\n\nToo short, though. 🗺️")]);
        let both = again.book.get().unwrap().remove(1);
        assert_eq!((both.name.as_str(), both.written.as_str(), both.changed.as_str()), ("Both", "1970-01-01T00:00:01.000Z", "1970-01-01T00:00:02.000Z"));
    }

    #[test]
    fn refuses_what_cant_be_kept_and_leaves_the_last_one() {
        let pc = here();
        assert!(pc.book.save("steam:Both", Some(10), &"é".repeat(LONGEST_REVIEW)).ok);
        let before = pc.all();
        for (game, rating, words) in [("steam:Both", Some(0), ""), ("steam:Both", Some(11), ""), ("steam:Both", None, &*"a".repeat(LONGEST_REVIEW + 1)), ("steam:Nothing", Some(5), "")] {
            let result = pc.book.save(game, rating, words);
            assert!(!result.ok && !result.message.is_empty());
        }
        assert_eq!(pc.all(), before);
        let broken = ReviewBook::new(Database::unavailable(), Arc::clone(&pc.library), time::real_clock());
        assert!(!broken.save("steam:Both", Some(5), "").ok);
        assert_eq!(broken.get(), None, "not the same as having none");
    }

    #[test]
    fn deletes_one_with_nothing_in_it_and_puts_it_back() {
        let pc = here();
        let nothing = pc.book.save("steam:Both", None, " \n ");
        assert!(nothing.ok && nothing.deleted.is_none() && pc.all().is_empty());
        pc.book.save("steam:Both", Some(7), "Good");
        let before = pc.book.get();
        let id = pc.book.save("steam:Both", None, "").deleted.unwrap();
        assert_eq!(pc.all(), []);
        assert!(pc.book.restore(id).ok);
        assert_eq!(pc.book.get(), before, "with the same dates");
        assert!(!pc.book.restore(id).ok, "only once");

        pc.book.delete(id);
        pc.book.save("steam:Both", Some(2), "");
        assert!(!pc.book.restore(id).ok, "the new one isn't replaced");
        assert_eq!(pc.all(), [one("steam:Both", Some(2), "")]);
        assert!(!pc.book.delete(99).ok);
    }

    #[test]
    fn stays_when_its_game_leaves_the_library() {
        let pc = here();
        pc.book.save("gog:Thawed", Some(6), "Cold");
        lock(&pc.gog).retain(|name| *name != "Thawed");
        pc.library.scan();
        let left = pc.book.get().unwrap().remove(0);
        assert_eq!((left.games, left.name.as_str(), left.rating), (vec![], "Thawed", Some(6)));
        lock(&pc.gog).push("Thawed");
        pc.library.scan();
        assert_eq!(pc.all(), [one("gog:Thawed", Some(6), "Cold")]);
    }

    #[test]
    fn loses_neither_review_when_cards_are_joined() {
        let pc = here();
        pc.book.save("steam:Thaw", Some(3), "On Steam");
        pc.book.save("gog:Thawed", Some(9), "On GOG");
        let game = pc.library.join("steam:Thaw", "gog:Thawed").game.unwrap();
        pc.book.save(&game, Some(10), "On GOG, again");
        assert_eq!(pc.all(), [one(&game, Some(10), "On GOG, again"), one(&game, Some(3), "On Steam")]);
        pc.library.separate(&game);
        assert_eq!(pc.all(), [one("gog:Thawed", Some(10), "On GOG, again"), one("steam:Thaw", Some(3), "On Steam")]);
        assert!(pc.now.load(Ordering::SeqCst) > 1_000);
    }
}
