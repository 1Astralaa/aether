//! Everything Aether does behind its window. It knows nothing about how the window is drawn.

pub mod accounts;
pub mod carry_over;
pub mod database;
pub mod downloads;
pub mod json;
pub mod library;
pub mod net;
pub mod news;
pub mod programs;
pub mod same_name;
pub mod settings;
pub mod shared;
pub mod shop;
pub mod start;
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
            Self::Account(words) => f.write_str(words),
            Self::Other(words) => f.write_str(words),
        }
    }
}

impl std::error::Error for Error {}

impl From<std::io::Error> for Error {
    fn from(error: std::io::Error) -> Self {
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
