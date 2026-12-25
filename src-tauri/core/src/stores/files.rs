//! Careful ways to read other programs' files.

use std::fs;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Component, MAIN_SEPARATOR_STR, Path, PathBuf};

use crate::{Error, Result};

const LARGEST_TEXT: u64 = 16 * 1024 * 1024;
const LONGEST_READ: u64 = 8 * 1024 * 1024;

/// Network folders are left out, because reading one is a connection.
pub fn is_on_this_pc(folder: &str) -> bool {
    let shared = folder.len() > 1 && folder.chars().take(2).all(|c| matches!(c, '/' | '\\'));
    !shared && Path::new(folder).is_absolute()
}

/// Works out any "." and ".." without looking at the disk.
fn tidy(path: &Path) -> PathBuf {
    let mut tidied = PathBuf::new();
    for part in path.components() {
        match part {
            Component::CurDir => {}
            Component::ParentDir => {
                tidied.pop();
            }
            part => tidied.push(part),
        }
    }
    tidied
}

/// Windows treats capitals in names as the same letters.
fn compared(path: &Path) -> PathBuf {
    if cfg!(windows) { PathBuf::from(path.to_string_lossy().to_lowercase()) } else { path.to_owned() }
}

/// A file a store's record names inside a game's folder, or None if it points anywhere else.
pub fn inside(folder: &Path, name: &str) -> Option<PathBuf> {
    let folder = tidy(folder);
    let file = tidy(&folder.join(name.replace(['/', '\\'], MAIN_SEPARATOR_STR)));
    let (from, to) = (compared(&folder), compared(&file));
    (from != to && to.starts_with(from)).then_some(file)
}

/// The same folder written in the same way, for finding repeats.
pub fn folder_key(folder: &str) -> String {
    tidy(Path::new(&folder.replace(['/', '\\'], MAIN_SEPARATOR_STR))).to_string_lossy().to_lowercase()
}

/// Fails if it's missing or too large to be a real record.
pub fn read_bytes(file: &Path, largest: u64) -> Result<Vec<u8>> {
    let mut bytes = Vec::new();
    fs::File::open(file)?.take(largest + 1).read_to_end(&mut bytes)?;
    if bytes.len() as u64 > largest {
        return Err(Error::Other("The file is too large."));
    }
    Ok(bytes)
}

pub fn read_text(file: &Path) -> Result<String> {
    let text = String::from_utf8_lossy(&read_bytes(file, LARGEST_TEXT)?).into_owned();
    Ok(text.strip_prefix('\u{feff}').map(str::to_owned).unwrap_or(text))
}

/// Follows the end of a program's log, reading only what was added since last time.
#[derive(Default)]
pub struct LogTail {
    file: PathBuf,
    position: u64,
    started: bool,
    unfinished: String,
}

impl LogTail {
    pub fn new(file: PathBuf) -> Self {
        Self { file, ..Self::default() }
    }

    pub fn file(&self) -> &Path {
        &self.file
    }

    /// The finished lines that are new, or none if the log is missing or can't be read.
    pub fn new_lines(&mut self) -> Vec<String> {
        self.read_more().unwrap_or_default()
    }

    fn read_more(&mut self) -> Result<Vec<String>> {
        let mut file = fs::File::open(&self.file)?;
        let size = file.metadata()?.len();
        // A smaller file is a new log in the old one's place.
        if !self.started || size < self.position {
            self.position = size.saturating_sub(LONGEST_READ);
            self.unfinished.clear();
            self.started = true;
        }
        file.seek(SeekFrom::Start(self.position))?;
        let mut bytes = Vec::new();
        self.position += file.take(LONGEST_READ).read_to_end(&mut bytes)? as u64;
        let text = std::mem::take(&mut self.unfinished) + &String::from_utf8_lossy(&bytes);
        let (lines, rest) = text.rsplit_once('\n').unwrap_or(("", &text));
        self.unfinished = rest.to_owned();
        Ok(lines.lines().map(str::to_owned).collect())
    }
}

/// The names of what is in a folder, in order.
pub fn names_in(folder: &Path) -> Result<Vec<String>> {
    let mut names: Vec<String> = fs::read_dir(folder)?.filter_map(|entry| entry.ok()?.file_name().into_string().ok()).collect();
    names.sort();
    Ok(names)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_follows_a_record_to_files_inside_the_games_own_folder() {
        let folder = Path::new(if cfg!(windows) { "C:\\games\\one" } else { "/games/one" });
        assert_eq!(inside(folder, "bin\\a.exe"), Some(folder.join("bin").join("a.exe")));
        for bad in ["", ".", "..", "../two/a.exe", "../one-more/a.exe", "/etc/passwd", "bin/../../two/a.exe"] {
            assert_eq!(inside(folder, bad), None, "{bad}");
        }
    }

    #[test]
    #[cfg(windows)]
    fn treats_capitals_as_the_same_but_not_other_drives() {
        let folder = Path::new("C:\\Games\\One");
        assert!(inside(folder, "c:\\games\\one\\Game.exe").is_some());
        assert_eq!(inside(folder, "D:\\Games\\One\\Game.exe"), None);
        assert_eq!(inside(folder, "\\\\server\\share\\Game.exe"), None);
    }

    #[test]
    fn never_reads_network_folders_because_that_would_be_a_connection() {
        for bad in ["\\\\server\\games", "//server/games", "\\/server/games", "games", ""] {
            assert!(!is_on_this_pc(bad), "{bad}");
        }
        assert!(is_on_this_pc(std::env::current_dir().unwrap().to_str().unwrap()));
    }
}
