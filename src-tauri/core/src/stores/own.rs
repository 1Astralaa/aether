//! Files the owner added themselves, as games or apps. It is another store as far as the library is concerned.
//!
//! Aether only keeps a record of each: it never changes, moves or deletes the file. The page can't name a file. The owner picks
//! or drops one, which is kept here until they add it.

use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use rusqlite::{OptionalExtension, params};

use crate::database::Database;
use crate::library::ART;
use crate::profile::is_webp;
use crate::shared::{GameKind, OwnChoice, OwnCover, OwnFile, PickedFile, StoreId};
use crate::stores::files::{folder_key, is_on_this_pc};
use crate::stores::gog::split_options;
use crate::stores::{FoundGame, Program, StoreAdapter, StoreScan};
use crate::time::Clock;
use crate::turns::lock;
use crate::{Error, Result};

pub const LONGEST_NAME: usize = 60;
pub const LONGEST_OPTIONS: usize = 1000;
/// The most a cover can be, as the page sends it.
pub const LARGEST_COVER_SENT: usize = 1024 * 1024 / 3 * 4;

const NOT_SAVED: &str = "Aether couldn’t save that. Close Aether, open it again, then try once more.";
const GONE: &str = "Aether can’t find that game any more. Scan again in Settings.";
const PICK_AGAIN: &str = "Choose the file again.";

/// Folders that hold many programs, so a program in one says nothing about another.
const SHARED_FOLDERS: [&str; 11] = ["downloads", "desktop", "documents", "games", "my games", "program files", "program files (x86)", "programs", "common files", "windows", "temp"];
/// Names that say nothing about which game it is, so its folder's name is a better start.
const PLAIN_NAMES: [&str; 11] = ["game", "start", "launcher", "launch", "play", "run", "nw", "main", "app", "client", "windows"];

pub struct OwnFiles {
    db: Database,
    /// Where Aether keeps its copies of the covers.
    covers: PathBuf,
    clock: Clock,
    picked: Mutex<Option<(u64, PathBuf)>>,
}

struct Row {
    id: i64,
    file: String,
    name: String,
    kind: GameKind,
    options: String,
    cover: Option<String>,
}

impl OwnFiles {
    /// `folder` is where Aether keeps its own files.
    pub fn new(db: Database, folder: &Path, clock: Clock) -> Self {
        Self { db, covers: folder.join("own-covers"), clock, picked: Mutex::default() }
    }

    /// Checks a file the owner picked or dropped, and remembers it. Nothing is added yet.
    pub fn pick(&self, file: &Path) -> std::result::Result<PickedFile, String> {
        static NEXT: AtomicU64 = AtomicU64::new(1);
        let name = file.file_name().map(|name| name.to_string_lossy().into_owned()).unwrap_or_default();
        let kind = file.extension().map(|kind| kind.to_string_lossy().to_lowercase()).unwrap_or_default();
        if matches!(kind.as_str(), "lnk" | "url") {
            return Err(format!("{name} is a shortcut. Right-click it, choose Open file location, then add the .exe that shows."));
        }
        if kind != "exe" {
            return Err(format!("{name} isn’t an .exe. Choose the .exe that starts the game or app."));
        }
        let Some(path) = file.to_str().filter(|path| is_on_this_pc(path)) else {
            return Err(format!("{name} isn’t on this PC. Copy it to this PC first, then add it from there."));
        };
        let mut start = [0; 2];
        if fs::File::open(file).and_then(|mut file| file.read_exact(&mut start)).is_err() || &start != b"MZ" {
            return Err(format!("Windows can’t open {name} as a program. Check that it finished downloading, then try again."));
        }
        let pick = NEXT.fetch_add(1, Ordering::Relaxed);
        *lock(&self.picked) = Some((pick, file.to_owned()));
        let installer = is_installer(&name) || is_installer(&described(file));
        Ok(PickedFile { pick, file: path.to_owned(), name: suggested_name(file), installer, already: None, inside: None })
    }

    fn picked(&self, pick: u64) -> std::result::Result<String, String> {
        let picked = lock(&self.picked);
        let (_, file) = picked.as_ref().filter(|(number, _)| *number == pick).ok_or(PICK_AGAIN)?;
        Ok(file.to_str().ok_or(PICK_AGAIN)?.to_owned())
    }

    /// Adds the file that was picked. One that was removed before gets its time and collections back. Gives its number.
    pub fn add(&self, pick: u64, choice: &OwnChoice) -> std::result::Result<i64, String> {
        let file = self.picked(pick)?;
        let (name, options) = checked(choice)?;
        let known = self.with_file(&file).map_err(|_| NOT_SAVED)?;
        if known.is_some_and(|(_, removed)| !removed) {
            return Err("That file is already in your library.".into());
        }
        let cover = self.new_cover(&choice.cover)?.flatten();
        let mut id = 0;
        let saved = self.db.in_one_go(|db| {
            if let Some((old, _)) = known {
                id = old;
                db.execute("UPDATE own_file SET file = ?, name = ?, kind = ?, options = ?, cover = ?, removed = 0 WHERE id = ?", params![file, name, choice.kind.word(), options, cover, old])?;
            } else {
                db.execute("INSERT INTO own_file (file, name, kind, options, cover) VALUES (?, ?, ?, ?, ?)", params![file, name, choice.kind.word(), options, cover])?;
                id = db.last_insert_rowid();
            }
            Ok(())
        });
        saved.map_err(|_| NOT_SAVED)?;
        *lock(&self.picked) = None;
        self.tidy_covers();
        Ok(id)
    }

    /// Changes one. `pick` is another file for it, for when it has moved.
    pub fn change(&self, id: i64, pick: Option<u64>, choice: &OwnChoice) -> std::result::Result<i64, String> {
        let file = pick.map(|pick| self.picked(pick)).transpose()?;
        let (name, options) = checked(choice)?;
        if let Some(file) = &file
            && self.with_file(file).map_err(|_| NOT_SAVED)?.is_some_and(|(other, removed)| other != id && !removed)
        {
            return Err("That file is already in your library as something else.".into());
        }
        let cover = self.new_cover(&choice.cover)?;
        let changed = self.db.with(|db| {
            db.execute(
                "UPDATE own_file SET file = coalesce(?1, file), name = ?2, kind = ?3, options = ?4, cover = CASE WHEN ?5 THEN ?6 ELSE cover END WHERE id = ?7 AND removed = 0",
                params![file, name, choice.kind.word(), options, cover.is_some(), cover.flatten(), id],
            )
        });
        match changed {
            Ok(0) => Err(GONE.into()),
            Ok(_) => {
                self.tidy_covers();
                Ok(id)
            }
            Err(_) => Err(NOT_SAVED.into()),
        }
    }

    /// Takes one out of the library, or puts it back. The file itself is never touched.
    pub fn set_removed(&self, id: i64, removed: bool) -> std::result::Result<i64, String> {
        // It may have been added again since.
        let taken = "SELECT 1 FROM own_file AS other JOIN own_file AS this ON this.id = ? WHERE other.id != this.id AND other.removed = 0 AND other.file = this.file";
        if !removed && self.db.with(|db| db.query_row(taken, [id], |_| Ok(())).optional()).map_err(|_| NOT_SAVED)?.is_some() {
            return Err("That file is already in your library.".into());
        }
        match self.db.with(|db| db.execute("UPDATE own_file SET removed = ? WHERE id = ?", params![removed, id])) {
            Ok(0) => Err(GONE.into()),
            Ok(_) => Ok(id),
            Err(_) => Err(NOT_SAVED.into()),
        }
    }

    /// The number of the record for this file, and whether it was removed. One that is still there comes first.
    fn with_file(&self, file: &str) -> Result<Option<(i64, bool)>> {
        let all: Vec<(i64, String, bool)> =
            self.db.with(|db| db.prepare("SELECT id, file, removed FROM own_file ORDER BY removed, id DESC")?.query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?.collect())?;
        Ok(all.into_iter().find(|(_, other, _)| folder_key(other) == folder_key(file)).map(|(id, _, removed)| (id, removed)))
    }

    /// Keeps a new cover and gives its name. The outer None is for one that stays as it was.
    fn new_cover(&self, cover: &OwnCover) -> std::result::Result<Option<Option<String>>, String> {
        let picture = match cover {
            OwnCover::Keep => return Ok(None),
            OwnCover::Plain => return Ok(Some(None)),
            OwnCover::New { picture } => picture,
        };
        let picture = if picture.len() <= LARGEST_COVER_SENT { STANDARD.decode(picture).unwrap_or_default() } else { Vec::new() };
        if !is_webp(&picture) {
            return Err("Aether couldn’t use that picture. Try a different one.".into());
        }
        static NEXT: AtomicU64 = AtomicU64::new(1);
        let name = format!("{}-{}", (self.clock)(), NEXT.fetch_add(1, Ordering::Relaxed));
        let file = self.covers.join(&name);
        fs::create_dir_all(&self.covers).and_then(|()| fs::write(&file, picture)).map_err(|_| "Aether couldn’t save that picture. Check that your disk has space, then try again.")?;
        Ok(Some(Some(name)))
    }

    /// Deletes Aether's own copies of covers that nothing uses any more.
    fn tidy_covers(&self) {
        let used = self.db.with(|db| db.prepare("SELECT cover FROM own_file WHERE cover IS NOT NULL")?.query_map([], |row| row.get(0))?.collect::<rusqlite::Result<Vec<String>>>());
        let (Ok(used), Ok(files)) = (used, fs::read_dir(&self.covers)) else { return };
        for file in files.flatten() {
            if !used.iter().any(|name| file.file_name() == name.as_str()) {
                let _ = fs::remove_file(file.path());
            }
        }
    }

    fn rows(&self) -> Result<Vec<Row>> {
        self.db.with(|db| {
            db.prepare("SELECT id, file, name, kind, options, cover FROM own_file WHERE removed = 0 ORDER BY id")?
                .query_map([], |row| {
                    let kind = if row.get::<_, String>(3)? == GameKind::App.word() { GameKind::App } else { GameKind::Game };
                    Ok(Row { id: row.get(0)?, file: row.get(1)?, name: row.get(2)?, kind, options: row.get(4)?, cover: row.get(5)? })
                })?
                .collect()
        })
    }
}

impl StoreAdapter for OwnFiles {
    fn id(&self) -> StoreId {
        StoreId::Own
    }

    fn scan(&self) -> Result<StoreScan> {
        let Ok(rows) = self.rows() else {
            return Ok(StoreScan { problems: vec!["The games and apps you added couldn’t be loaded. Close Aether and open it again.".into()], ..StoreScan::default() });
        };
        let games = rows.into_iter().map(|row| {
            let id = row.id.to_string();
            let cover = row.cover.as_ref().map(|name| format!("{ART}{}/{id}/cover/{name}", StoreId::Own.id()));
            FoundGame {
                folder: folder_of_its_own(Path::new(&row.file)),
                cover_file: row.cover.map(|name| self.covers.join(name)),
                own: Some(OwnFile { missing: !Path::new(&row.file).is_file(), file: row.file, name: row.name.clone(), kind: row.kind, options: row.options, cover }),
                ..FoundGame::new(id, row.name, row.kind)
            }
        });
        // Not `found`, because it isn't a store that can be on this PC.
        Ok(StoreScan { games: games.collect(), ..StoreScan::default() })
    }

    fn program(&self, store_id: &str) -> Option<Result<Program>> {
        let row = self.rows().ok()?.into_iter().find(|row| row.id.to_string() == store_id);
        Some(row.ok_or(Error::Missing).and_then(|row| {
            let file = PathBuf::from(row.file);
            // Said here, because Windows gives the same answer for a file it can't find and one that needs another file.
            if !file.is_file() {
                return Err(Error::Missing);
            }
            Ok(Program { folder: file.parent().map(Path::to_owned), options: split_options(&row.options), file })
        }))
    }
}

/// The name and launch options, tidied, or why they can't be used.
fn checked(choice: &OwnChoice) -> std::result::Result<(String, String), String> {
    let name = choice.name.split_whitespace().collect::<Vec<_>>().join(" ").replace(char::is_control, "");
    if name.is_empty() {
        return Err("Type a name first.".into());
    }
    if name.encode_utf16().count() > LONGEST_NAME {
        return Err(format!("That name is too long. Use up to {LONGEST_NAME} letters."));
    }
    let options = choice.options.trim();
    if options.encode_utf16().count() > LONGEST_OPTIONS || options.contains(char::is_control) {
        return Err(format!("Those launch options can’t be used. Keep them on one line, with up to {LONGEST_OPTIONS} letters."));
    }
    Ok((name, options.to_owned()))
}

/// The file's folder, if everything in it is likely to be part of the same game. Many games start with a small program that opens
/// the real one from a folder inside. None for places like Downloads, where only the file itself counts.
fn folder_of_its_own(file: &Path) -> Option<PathBuf> {
    let folder = file.parent()?;
    let name = |folder: &Path| folder.file_name().map(|name| name.to_string_lossy().to_lowercase());
    let own = name(folder)?;
    let above: Vec<String> = folder.ancestors().skip(1).filter_map(name).collect();
    // Somebody's own folder, such as C:\Users\Marlowe, and everything that belongs to Windows.
    let personal = above.len() == 1 && matches!(above[0].as_str(), "users" | "home");
    let windows = above.last().is_some_and(|top| top == "windows");
    (!SHARED_FOLDERS.contains(&own.as_str()) && !personal && !windows).then(|| folder.to_owned())
}

/// Whether a file's name, or what it says about itself, is that of an installer.
fn is_installer(words: &str) -> bool {
    let words = words.to_lowercase();
    let parts: Vec<&str> = words.split(|c: char| !c.is_alphanumeric()).collect();
    // "MothSetup.exe" is one too, but "Setup" inside another word isn't.
    let ends = |end: &str| parts.iter().any(|part| part.ends_with(end));
    parts.iter().any(|part| part.starts_with("install") || part.starts_with("setup") || *part == "uninstall") || ends("setup") || ends("installer")
}

/// A name to start from, such as "Moth Lantern" for "MothLantern-win64.exe".
fn suggested_name(file: &Path) -> String {
    let tidy = |name: &str| {
        let mut spaced = String::new();
        let letters: Vec<char> = name.chars().collect();
        for (at, letter) in letters.iter().enumerate() {
            let before = at.checked_sub(1).map(|at| letters[at]);
            let next_is_small = letters.get(at + 1).is_some_and(|next| next.is_lowercase());
            // "MothLantern" is two words, and so is "RPGMaker", but "RPG" is one.
            if letter.is_uppercase() && before.is_some_and(|before| before.is_lowercase() || (before.is_uppercase() && next_is_small)) {
                spaced.push(' ');
            }
            spaced.push(if matches!(letter, '_' | '-' | '+') { ' ' } else { *letter });
        }
        let mut words: Vec<&str> = spaced.split_whitespace().collect();
        let about_the_build = |word: &str| matches!(word.to_lowercase().as_str(), "win" | "win32" | "win64" | "windows" | "x64" | "x86" | "64bit" | "32bit" | "64" | "32" | "shipping" | "release" | "final" | "pc");
        while words.len() > 1 && words.last().is_some_and(|word| about_the_build(word)) {
            words.pop();
        }
        let mut name = words.join(" ");
        if let Some(first) = name.chars().next().filter(|first| first.is_lowercase()) {
            name.replace_range(..first.len_utf8(), &first.to_uppercase().to_string());
        }
        name.chars().take(LONGEST_NAME / 2).collect::<String>().trim().to_owned()
    };
    let name = tidy(&file.file_stem().unwrap_or_default().to_string_lossy());
    let folder = folder_of_its_own(file).and_then(|folder| Some(tidy(&folder.file_name()?.to_string_lossy()))).filter(|name| !name.is_empty());
    if name.is_empty() || PLAIN_NAMES.contains(&name.to_lowercase().as_str()) { folder.unwrap_or(name) } else { name }
}

/// What a program says it is, in the details Windows shows for it. Empty if it says nothing.
#[cfg(windows)]
fn described(file: &Path) -> String {
    use std::os::windows::ffi::OsStrExt;
    use std::ptr::null_mut;
    use windows_sys::Win32::Storage::FileSystem::{GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW};

    let name: Vec<u16> = file.as_os_str().encode_wide().chain([0]).collect();
    let wide = |text: &str| -> Vec<u16> { text.encode_utf16().chain([0]).collect() };
    // SAFETY: every string ends with a zero and outlives its call, and `all` is as large as Windows asked for. What it finds is
    // inside `all`, with the length it gives, and is copied before `all` goes.
    unsafe {
        let size = GetFileVersionInfoSizeW(name.as_ptr(), null_mut());
        if size == 0 {
            return String::new();
        }
        let mut all = vec![0u8; size as usize];
        if GetFileVersionInfoW(name.as_ptr(), 0, size, all.as_mut_ptr().cast()) == 0 {
            return String::new();
        }
        let look = |what: &str| -> Option<(*const u16, usize)> {
            let (mut found, mut length) = (null_mut(), 0u32);
            let there = VerQueryValueW(all.as_ptr().cast(), wide(what).as_ptr(), &mut found, &mut length) != 0 && !found.is_null() && length > 0;
            there.then(|| (found.cast::<u16>().cast_const(), length as usize))
        };
        // The language is two numbers, and this length is in bytes.
        let Some((language, 4..)) = look("\\VarFileInfo\\Translation") else { return String::new() };
        let (language, letters) = (language.read_unaligned(), language.add(1).read_unaligned());
        let Some((text, length)) = look(&format!("\\StringFileInfo\\{language:04x}{letters:04x}\\FileDescription")) else { return String::new() };
        // This length is in letters, with the zero at the end.
        let text = std::slice::from_raw_parts(text, length);
        String::from_utf16_lossy(text.split(|c| *c == 0).next().unwrap_or_default())
    }
}

#[cfg(not(windows))]
fn described(_file: &Path) -> String {
    String::new()
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use super::*;
    use crate::collections::Collections;
    use crate::library::{Library, OwnedBy, OwnedGames};
    use crate::programs::Running;
    use crate::recaps::RecapBook;
    use crate::sessions::Sessions;
    use crate::shared::LibraryChange;
    use crate::testing::write;
    use crate::time::MINUTE;

    const NOW: i64 = 1_800_000_000_000;

    struct Nobody;

    impl OwnedGames for Nobody {
        fn owned(&self, _: StoreId) -> Vec<OwnedBy> {
            Vec::new()
        }

        fn is_hidden(&self, _: StoreId) -> bool {
            false
        }
    }

    /// A made-up store with one game in `folder`.
    struct Steam(PathBuf);

    impl StoreAdapter for Steam {
        fn id(&self) -> StoreId {
            StoreId::Steam
        }

        fn scan(&self) -> Result<StoreScan> {
            Ok(StoreScan { found: true, games: vec![FoundGame { folder: Some(self.0.clone()), ..FoundGame::new("1", "Moth Lantern", GameKind::Game) }], ..StoreScan::default() })
        }
    }

    struct Pc {
        folder: tempfile::TempDir,
        db: Database,
        own: Arc<OwnFiles>,
        library: Arc<Library>,
        started: Arc<Mutex<Vec<Program>>>,
        now: Arc<std::sync::atomic::AtomicI64>,
    }

    impl Pc {
        fn new() -> Self {
            let folder = tempfile::tempdir().unwrap();
            let db = Database::in_memory().unwrap();
            let now = Arc::new(std::sync::atomic::AtomicI64::new(NOW));
            let time = Arc::clone(&now);
            let clock: Clock = Arc::new(move || time.load(Ordering::SeqCst));
            let own = Arc::new(OwnFiles::new(db.clone(), &folder.path().join("aether"), Arc::clone(&clock)));
            let started = Arc::new(Mutex::new(Vec::new()));
            let starts = Arc::clone(&started);
            let start = move |program: &Program| {
                lock(&starts).push(program.clone());
                Ok(())
            };
            let adapters: Vec<Arc<dyn StoreAdapter>> = vec![Arc::new(Steam(folder.path().join("steam/Moth"))), own.clone()];
            let library = Library::new(Arc::new(adapters), Arc::new(Nobody), Arc::new(|_| Ok(())), Box::new(start)).timed_by(Sessions::new(db.clone(), clock));
            Self { folder, db, own, library: Arc::new(library), started, now }
        }

        fn file(&self, name: &str) -> PathBuf {
            write(self.folder.path(), name, "MZ made up");
            self.folder.path().join(name)
        }

        fn pick(&self, name: &str) -> PickedFile {
            self.library.look_up(self.own.pick(&self.file(name)).unwrap())
        }

        fn add(&self, name: &str, choice: &OwnChoice) -> LibraryChange {
            self.library.after_own(self.own.add(self.pick(name).pick, choice))
        }

        fn open(&self, name: &str) -> Vec<String> {
            let running = [Running { file: self.folder.path().join(name), started: None }];
            self.library.look_at(&running).into_iter().map(|one| one.id).collect()
        }
    }

    fn choice(name: &str) -> OwnChoice {
        OwnChoice { name: name.into(), kind: GameKind::Game, options: String::new(), cover: OwnCover::Keep }
    }

    fn webp(inside: &[u8]) -> OwnCover {
        let file = [b"RIFF", &u32::try_from(inside.len() + 4).unwrap().to_le_bytes()[..], b"WEBP", inside].concat();
        OwnCover::New { picture: STANDARD.encode(file) }
    }

    #[test]
    fn adds_plays_edits_and_removes_a_file_without_touching_it() {
        let pc = Pc::new();
        let added = pc.add("itch/moth/MothLantern.exe", &OwnChoice { options: " -windowed \"--save dir=C:\\My saves\" ".into(), ..choice("  Moth   Lantern ") });
        assert_eq!((added.ok, added.game.as_deref()), (true, Some("own:1")));
        assert!(added.library.stores_found == [StoreId::Steam] && added.library.stores_checked == [StoreId::Steam], "it isn't a store");
        // The store's game with the same name keeps its own card.
        assert_eq!(added.library.games.iter().map(|game| (game.id.as_str(), game.name.as_str())).collect::<Vec<_>>(), [("steam:1", "Moth Lantern"), ("own:1", "Moth Lantern")]);
        assert_eq!(pc.library.by_every_name().len(), 1, "the Store doesn't count it as owned");

        assert_eq!(pc.library.play("own:1", None).message, "Starting Moth Lantern.");
        let file = pc.folder.path().join("itch/moth/MothLantern.exe");
        let expected = Program { file: file.clone(), options: vec!["-windowed".into(), "--save dir=C:\\My saves".into()], folder: Some(pc.folder.path().join("itch/moth")) };
        assert_eq!(*lock(&pc.started), [expected]);

        let id = pc.library.own_file("own:1").unwrap();
        assert_eq!(pc.library.own_file("steam:1"), None);
        let edited = pc.library.after_own(pc.own.change(id, None, &OwnChoice { kind: GameKind::App, ..choice("Moth") }));
        let own = edited.library.games[1].own.clone().unwrap();
        assert_eq!((own.name.as_str(), own.kind, own.options.as_str(), own.missing), ("Moth", GameKind::App, "", false));

        let removed = pc.library.after_own(pc.own.set_removed(id, true));
        assert_eq!((removed.ok, removed.library.games.len(), removed.game), (true, 1, None));
        assert!(!pc.library.play("own:1", None).ok);
        assert_eq!(fs::read(&file).unwrap(), b"MZ made up");
        assert_eq!(pc.library.after_own(pc.own.set_removed(id, false)).game.as_deref(), Some("own:1"));
    }

    #[test]
    fn keeps_time_and_collections_through_removing_and_adding_again() {
        let pc = Pc::new();
        pc.add("itch/moth/Moth.exe", &choice("Moth"));
        let shelves = Collections::new(pc.db.clone(), Arc::clone(&pc.library));
        assert!(shelves.set_favourite("own:1", true).ok && shelves.create("Cosy", Some("own:1")).ok);
        for _ in 0..=30 {
            assert_eq!(pc.open("itch/moth/Moth.exe"), ["own:1"]);
            pc.now.fetch_add(MINUTE, Ordering::SeqCst);
        }
        assert!(pc.library.look_at(&[]).is_empty());
        let played = pc.library.just_played().unwrap();
        assert_eq!((played.game.as_str(), played.minutes, played.achievements, played.problem.as_str()), ("own:1", 30, None, ""));
        let game = pc.library.scan_again().games[1].clone();
        assert_eq!((game.minutes_played, game.minutes_timed), (Some(30), 30));
        let recaps = RecapBook::new(pc.db.clone(), Arc::clone(&pc.library), Arc::new(|| NOW + 40 * MINUTE));
        assert_eq!((recaps.week().minutes, recaps.play_days("own:1").minutes), (30, 30));

        pc.library.after_own(pc.own.set_removed(1, true));
        assert!(shelves.get().favourites.is_empty());
        let again = pc.add("itch/moth/Moth.exe", &choice("Moth again"));
        assert_eq!((again.game.as_deref(), again.library.games[1].minutes_played), (Some("own:1"), Some(30)));
        assert_eq!((shelves.get().favourites, &shelves.get().collections[0].games), (vec!["own:1".to_owned()], &vec!["own:1".to_owned()]));
    }

    #[test]
    fn refuses_what_isnt_a_program_or_is_there_already() {
        let pc = Pc::new();
        let problem = |name: &str| pc.own.pick(&pc.file(name)).unwrap_err();
        assert!(problem("notes.txt").contains("isn’t an .exe"));
        assert!(problem("Moth.lnk").contains("is a shortcut"));
        write(pc.folder.path(), "page.exe", "<html>");
        assert!(pc.own.pick(&pc.folder.path().join("page.exe")).unwrap_err().contains("finished downloading"));
        assert!(pc.own.pick(&pc.folder.path().join("gone.exe")).is_err());
        assert!(pc.own.pick(Path::new("//server/games/moth.exe")).unwrap_err().contains("isn’t on this PC"));

        let first = pc.pick("a/One.exe");
        let second = pc.pick("a/Two.exe");
        assert!(!pc.library.after_own(pc.own.add(first.pick, &choice("One"))).ok, "another file was picked since");
        for bad in [choice(" "), choice(&"a".repeat(LONGEST_NAME + 1)), OwnChoice { options: "a\nb".into(), ..choice("Two") }, OwnChoice { cover: OwnCover::New { picture: "aGVsbG8=".into() }, ..choice("Two") }] {
            assert!(pc.own.add(second.pick, &bad).is_err());
        }
        assert_eq!(pc.own.add(second.pick, &choice("Two")), Ok(1));
        assert!(pc.own.add(second.pick, &choice("Two")).is_err(), "it can only be added once");
        pc.library.scan_again();
        assert_eq!(pc.pick("a/Two.exe").already.as_deref(), Some("own:1"));
        assert!(!pc.add("a/Two.exe", &choice("Two")).ok);
        assert_eq!(pc.pick("steam/Moth/mod.exe").inside.as_deref(), Some("Moth Lantern"));
        assert!(pc.own.change(9, None, &choice("Two")).is_err() && pc.own.set_removed(9, true).is_err());
    }

    #[test]
    fn finds_a_moved_file_again() {
        let pc = Pc::new();
        pc.add("a/Moth.exe", &choice("Moth"));
        fs::rename(pc.folder.path().join("a/Moth.exe"), pc.folder.path().join("b.exe")).unwrap();
        let library = pc.library.scan_again();
        assert!(library.games[1].own.as_ref().unwrap().missing && library.games[1].installed);
        assert!(pc.library.play("own:1", None).message.contains("can’t find Moth’s file"));
        let picked = pc.pick("b.exe");
        assert_eq!(pc.own.change(1, Some(picked.pick), &choice("Moth")), Ok(1));
        assert!(!pc.library.scan_again().games[1].own.as_ref().unwrap().missing);
        assert!(pc.library.play("own:1", None).ok);
    }

    #[test]
    fn knows_which_programs_are_the_game() {
        let pc = Pc::new();
        pc.add("Downloads/Kite.exe", &choice("Kite"));
        pc.add("itch/moth/Moth.exe", &choice("Moth"));
        pc.add("steam/Moth/loader.exe", &choice("Loader"));
        assert_eq!(pc.open("Downloads/Kite.exe"), ["own:1"]);
        assert!(pc.open("Downloads/other/Other.exe").is_empty(), "Downloads isn't part of the game");
        assert_eq!(pc.open("itch/moth/Moth/Binaries/Win64/Moth-Win64-Shipping.exe"), ["own:2"]);
        assert_eq!(pc.open("steam/Moth/loader.exe"), ["own:3"]);
        assert_eq!(pc.open("steam/Moth/Moth.exe"), ["steam:1"], "a mod's program doesn't take the store's game");
        for shared in ["C/Users/Marlowe/a.exe", "C/Windows/System32/a.exe", "C/Program Files/a.exe"] {
            let path = Path::new("/").join(shared.strip_prefix("C/").unwrap());
            assert_eq!(folder_of_its_own(&path), None, "{shared}");
        }
        assert_eq!(folder_of_its_own(Path::new("/a.exe")), None);
        assert!(folder_of_its_own(Path::new("/Program Files/Paint/a.exe")).is_some());
    }

    #[test]
    fn keeps_a_cover_and_forgets_old_ones() {
        let pc = Pc::new();
        let covers = pc.folder.path().join("aether/own-covers");
        let cover_of = |change: LibraryChange| change.library.games[1].cover.clone();
        let first = cover_of(pc.add("a/Moth.exe", &OwnChoice { cover: webp(b"one"), ..choice("Moth") })).unwrap();
        assert!(fs::read(pc.library.art_file(&first).unwrap()).unwrap().ends_with(b"one"));
        let kept = cover_of(pc.library.after_own(pc.own.change(1, None, &choice("Moth"))));
        assert_eq!(kept.as_ref(), Some(&first));
        let second = cover_of(pc.library.after_own(pc.own.change(1, None, &OwnChoice { cover: webp(b"two"), ..choice("Moth") }))).unwrap();
        assert_ne!(first, second);
        assert!(fs::read(pc.library.art_file(&second).unwrap()).unwrap().ends_with(b"two"));
        assert_eq!(fs::read_dir(&covers).unwrap().count(), 1);
        assert_eq!(cover_of(pc.library.after_own(pc.own.change(1, None, &OwnChoice { cover: OwnCover::Plain, ..choice("Moth") }))), None);
        assert_eq!(fs::read_dir(&covers).unwrap().count(), 0);
    }

    #[test]
    fn suggests_a_name_and_notices_installers() {
        let name = |file: &str| suggested_name(Path::new(file));
        assert_eq!(name("/itch/moth/MothLantern.exe"), "Moth Lantern");
        assert_eq!(name("/itch/x/tide_pool-win64.exe"), "Tide pool");
        assert_eq!(name("/itch/x/RPGMaker2-Win64-Shipping.exe"), "RPG Maker2");
        assert_eq!(name("/itch/moth-lantern/Game.exe"), "Moth lantern");
        assert_eq!(name("/Downloads/game.exe"), "Game");
        assert_eq!(name("/itch/x/x64.exe"), "X64");
        for installer in ["setup_tidepool.exe", "MothSetup.exe", "Moth-Installer-1.2.exe", "install.exe", "Moth Lantern Setup"] {
            assert!(is_installer(installer), "{installer}");
        }
        for game in ["MothLantern.exe", "Upset.exe", "Setting Sun.exe", ""] {
            assert!(!is_installer(game), "{game}");
        }
    }

    #[cfg(windows)]
    #[test]
    fn reads_what_a_program_says_it_is() {
        assert!(!described(Path::new("C:\\Windows\\System32\\notepad.exe")).is_empty());
        assert_eq!(described(&std::env::current_exe().unwrap()), "");
    }
}
