//! Everything Aether does behind its window. It knows nothing about how the window is drawn.

pub mod accounts;
pub mod added;
pub mod badges;
pub mod carry_over;
pub mod collections;
pub mod database;
pub mod downloads;
pub mod drives;
pub mod joins;
pub mod guides;
pub mod json;
pub mod library;
pub mod makers;
pub mod missed;
pub mod net;
pub mod news;
pub mod profile;
pub mod programs;
pub mod recaps;
pub mod reviews;
pub mod same_name;
pub mod sessions;
pub mod settings;
pub mod shared;
pub mod shop;
pub mod sounds;
pub mod start;
pub mod stardust;
pub mod stores;
#[doc(hidden)]
#[cfg(any(test, feature = "testing"))]
pub mod testing;
pub mod themes;
pub mod time;
pub mod turns;
pub mod unlocks;
pub mod update;
pub mod vault;

use std::fmt;

/// Why something didn't work. It never holds the words of another error, because those could hold a key.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Error {
    /// A file or folder isn't there.
    Missing,
    /// Windows Security, or another antivirus, wouldn't let a file be used.
    Blocked,
    /// Windows only starts this program with an administrator's permission.
    NeedsPermission,
    /// Something stopped an account working, in words to show the owner. It must never include a key.
    Account(String),
    /// Anything else, in words that are only for tests and other code.
    Other(&'static str),
}

pub type Result<T> = std::result::Result<T, Error>;

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Missing => f.write_str("It isn’t there."),
            Self::Blocked => f.write_str("An antivirus blocked it."),
            Self::NeedsPermission => f.write_str("It needs an administrator’s permission."),
            Self::Account(words) => f.write_str(words),
            Self::Other(words) => f.write_str(words),
        }
    }
}

impl std::error::Error for Error {}

impl From<std::io::Error> for Error {
    fn from(error: std::io::Error) -> Self {
        // ERROR_VIRUS_INFECTED and ERROR_VIRUS_DELETED. The numbers mean something else on other systems.
        if cfg!(windows) && matches!(error.raw_os_error(), Some(225 | 226)) {
            return Self::Blocked;
        }
        // ERROR_ELEVATION_REQUIRED
        if cfg!(windows) && error.raw_os_error() == Some(740) {
            return Self::NeedsPermission;
        }
        match error.kind() {
            std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory => Self::Missing,
            _ => Self::Other("A file couldn’t be read."),
        }
    }
}

impl From<serde_json::Error> for Error {
    fn from(_: serde_json::Error) -> Self {
        Self::Other("That isn’t JSON.")
    }
}

impl From<rusqlite::Error> for Error {
    fn from(_: rusqlite::Error) -> Self {
        Self::Other("The database didn’t answer.")
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    #[test]
    fn knows_when_an_antivirus_blocked_a_file() {
        for code in [225, 226] {
            assert_eq!(Error::from(std::io::Error::from_raw_os_error(code)), Error::Blocked);
        }
        assert_ne!(Error::from(std::io::Error::from_raw_os_error(5)), Error::Blocked);
        assert_eq!(Error::from(std::io::Error::from_raw_os_error(740)), Error::NeedsPermission);
    }
}
