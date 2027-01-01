pub mod news;
pub mod shop;

pub use self::news::NEWS;
pub use self::shop::FEED;

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{LazyLock, Mutex};

use regex::Regex;
use serde_json::Value;

use crate::json::{at, list, text};
use crate::shared::{GameKind, StoreId};
use crate::stores::files::{inside, is_on_this_pc, read_text};
use crate::stores::registry::{RegistryKey, Root, keys_in};
use crate::stores::{FoundGame, Program, StoreAdapter, StoreScan, Uninstaller};
use crate::turns::lock;
use crate::{Error, Result};

type Registry = Box<dyn Fn() -> Option<Vec<RegistryKey>> + Send + Sync>;

/// Splits a line of options the way Windows does, without a shell.
pub fn split_options(line: &str) -> Vec<String> {
    static OPTION: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"(?:[^\s"]|"[^"]*")+"#).unwrap());
    OPTION.find_iter(line).map(|option| option.as_str().replace('"', "")).collect()
}

/// GOG's installers add each game to the registry, with or without GOG Galaxy, and leave a file in the game's
/// folder that says how to start it.
pub struct GogAdapter {
    registry: Registry,
    programs: Mutex<HashMap<String, Program>>,
    uninstallers: Mutex<HashMap<String, Program>>,
}

impl GogAdapter {
    pub fn new(registry: Registry) -> Self {
        Self { registry, programs: Mutex::default(), uninstallers: Mutex::default() }
    }

    pub fn on_this_pc() -> Self {
        Self::new(Box::new(|| keys_in(Root::ThisPc, "SOFTWARE\\WOW6432Node\\GOG.com\\Games")))
    }
}

fn is_id(id: &str) -> bool {
    (1..=20).contains(&id.len()) && !id.starts_with('0') && id.bytes().all(|c| c.is_ascii_digit())
}

fn read_folder(folder: &Path, store_id: &str, registered: Option<&str>) -> (Option<String>, Option<Program>) {
    // Without this file, the registry says enough to start most games.
    let info: Value = read_text(&folder.join(format!("goggame-{store_id}.info"))).ok().and_then(|text| serde_json::from_str(&text).ok()).unwrap_or(Value::Null);
    let files: Vec<&Value> = list(&info, "/playTasks").iter().filter(|task| text(task, "/type").as_deref() == Some("FileTask")).collect();
    let task = files.iter().find(|task| at(task, "/isPrimary") == &Value::Bool(true)).or(files.first()).copied();
    let part = |path: &str| task.and_then(|task| text(task, path));
    let program = || {
        let file = inside(folder, part("/path").as_deref().or(registered)?)?;
        if !file.extension()?.eq_ignore_ascii_case("exe") || !file.is_file() {
            return None;
        }
        let start = part("/workingDir");
        let start = match (&start, task) {
            (Some(start), _) => inside(folder, start),
            (None, Some(_)) => Some(folder.to_owned()),
            (None, None) => None,
        };
        let start = start.or_else(|| file.parent().map(Path::to_owned));
        Some(Program { options: split_options(&part("/arguments").unwrap_or_default()), folder: start, file })
    };
    (text(&info, "/name"), program())
}

/// The uninstaller that GOG put in the game's folder, which asks the owner first. None if the registry points anywhere else.
fn uninstaller_in(folder: &Path, registered: &str) -> Option<Program> {
    let file = inside(folder, registered.trim_matches('"'))?;
    let named = file.file_name()?.to_str()?.to_lowercase();
    (named.starts_with("unins") && named.ends_with(".exe") && file.is_file()).then(|| Program { file, options: Vec::new(), folder: Some(folder.to_owned()) })
}

impl StoreAdapter for GogAdapter {
    fn id(&self) -> StoreId {
        StoreId::Gog
    }

    fn scan(&self) -> Result<StoreScan> {
        let keys = (self.registry)();
        let mut scan = StoreScan { found: keys.is_some(), ..StoreScan::default() };
        let (mut programs, mut uninstallers) = (HashMap::new(), HashMap::new());
        for key in keys.unwrap_or_default() {
            let store_id = key.text("gameid").unwrap_or(&key.name);
            // Add-ons depend on their game.
            let Some(folder) = key.text("path").filter(|folder| is_on_this_pc(folder)) else { continue };
            if !is_id(store_id) || key.text("dependson").is_some() || programs.contains_key(store_id) {
                continue;
            }
            let known = key.text("gamename");
            let path = PathBuf::from(folder);
            let (name, program) = read_folder(&path, store_id, key.text("exe"));
            let Some(program) = program else {
                scan.problems.push(format!(
                    "Skipped {} from GOG, because its program couldn’t be found. If it’s on another drive, connect the drive and scan again.",
                    known.unwrap_or(folder)
                ));
                continue;
            };
            programs.insert(store_id.to_owned(), program);
            uninstallers.extend(key.text("uninstallcommand").and_then(|file| uninstaller_in(&path, file)).map(|program| (store_id.to_owned(), program)));
            let name = name.or_else(|| known.map(str::to_owned)).or_else(|| Some(path.file_name()?.to_string_lossy().into_owned())).unwrap_or_else(|| folder.to_owned());
            scan.games.push(FoundGame { folder: Some(path), ..FoundGame::new(store_id, name, GameKind::Game) });
        }
        *lock(&self.programs) = programs;
        *lock(&self.uninstallers) = uninstallers;
        Ok(scan)
    }

    fn program(&self, store_id: &str) -> Option<Result<Program>> {
        Some(lock(&self.programs).get(store_id).cloned().ok_or(Error::Other("Not a game GOG has here.")))
    }

    fn uninstaller(&self, store_id: &str) -> Option<Uninstaller> {
        lock(&self.uninstallers).get(store_id).cloned().map(Uninstaller::Program)
    }
}
