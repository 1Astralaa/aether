use std::collections::HashMap;
use std::path::{Path, PathBuf};

use crate::stores::files::names_in;

#[derive(Debug, Default)]
pub struct Art {
    pub cover_file: Option<PathBuf>,
    pub hero_file: Option<PathBuf>,
}

/// Finds pictures Steam has already saved for a game. Each is either in the game's own
/// folder or one folder further in, depending on when Steam saved it.
pub fn find_art(steam_folder: &Path, app_id: &str) -> Art {
    let folder = steam_folder.join("appcache").join("librarycache").join(app_id);
    let entries: Vec<PathBuf> = names_in(&folder).unwrap_or_default().iter().map(|name| folder.join(name)).collect();
    let (inner, mut files): (Vec<PathBuf>, Vec<PathBuf>) = entries.into_iter().partition(|entry| entry.is_dir());
    for folder in inner {
        files.extend(names_in(&folder).unwrap_or_default().iter().map(|name| folder.join(name)));
    }
    let mut found: HashMap<String, PathBuf> = HashMap::new();
    for file in files {
        if let Some(name) = file.file_name().and_then(|name| name.to_str()) {
            found.entry(name.to_owned()).or_insert(file);
        }
    }
    Art { cover_file: ["library_header.jpg", "header.jpg"].iter().find_map(|name| found.get(*name)).cloned(), hero_file: found.remove("library_hero.jpg") }
}
