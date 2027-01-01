pub mod news;
pub mod shop;

pub use self::news::NEWS;
pub use self::shop::FEED;

use std::collections::HashMap;
use std::env;
use std::path::{Path, PathBuf};
use std::sync::{LazyLock, Mutex};

use regex::Regex;

use crate::makers::Makers;
use crate::shared::{GameKind, StoreId};
use crate::stores::files::{inside, is_on_this_pc, read_text};
use crate::stores::registry::{RegistryKey, Root, keys_in};
use crate::stores::{FoundGame, Program, StoreAdapter, StoreScan, Uninstaller};
use crate::turns::{each, lock};
use crate::{Error, Result};

const PACKAGES: &str = "Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\Repository\\Packages";
const AT_ONCE: usize = 8;

type Registry = Box<dyn Fn() -> Option<Vec<RegistryKey>> + Send + Sync>;

/// One value from the first element with this name. The files are small and always written by Microsoft's tools.
pub fn attribute(xml: &str, element: &str, name: &str) -> Option<String> {
    let tag = Regex::new(&format!(r"<{element}\s[^>]*>")).ok()?.find(xml)?.as_str();
    let found = Regex::new(&format!(r#"\s{name}\s*=\s*(?:"([^"]*)"|'([^']*)')"#)).ok()?.captures(tag)?;
    let value = found.get(1).or_else(|| found.get(2))?.as_str();
    // The ampersand is last, so "&amp;lt;" becomes "&lt;" and not "<".
    let value = value.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "’").replace("&amp;", "&");
    Some(value.trim().to_owned()).filter(|value| !value.is_empty())
}

/// Windows' short name for a package, from its full one: the first and last of five parts.
pub fn family_name(full_name: &str) -> Option<String> {
    static FULL: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)^([A-Za-z0-9_.-]{1,50})_[0-9.]+_[A-Za-z0-9_]*_[A-Za-z0-9_.~-]*_([a-z0-9]{13})$").unwrap());
    let parts = FULL.captures(full_name)?;
    Some(format!("{}_{}", &parts[1], &parts[2]))
}

/// "Studio.TestGameTwo" becomes "Test Game Two", for games whose name is only in Windows' own language files.
fn readable(family: &str) -> String {
    static JOIN: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"([a-z\d])([A-Z])").unwrap());
    let name = family.split('_').next().unwrap_or(family);
    JOIN.replace_all(name.rsplit('.').next().unwrap_or(name), "$1 $2").into_owned()
}

/// Windows' own parts of the Xbox app, which can carry a game's file without being one.
fn is_part_of_windows(family: &str) -> bool {
    let family = family.to_lowercase();
    ["microsoft.gamingservices", "microsoft.gamingapp", "microsoft.xbox"].iter().any(|start| family.starts_with(start))
}

/// Windows lists every app it has installed. The ones that are Xbox games have a MicrosoftGame.config file.
pub struct XboxAdapter {
    registry: Registry,
    programs: Mutex<HashMap<String, Program>>,
}

impl XboxAdapter {
    pub fn new(registry: Registry) -> Self {
        Self { registry, programs: Mutex::default() }
    }

    pub fn on_this_pc() -> Self {
        Self::new(Box::new(|| keys_in(Root::CurrentUser, PACKAGES)))
    }
}

fn read_game(family: &str, folder: &Path) -> Result<(FoundGame, Program)> {
    static APP: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^[A-Za-z0-9_.-]{1,64}$").unwrap());
    let config = read_text(&folder.join("MicrosoftGame.config"))?;
    let app = attribute(&read_text(&folder.join("AppxManifest.xml"))?, "Application", "Id").filter(|app| APP.is_match(app)).ok_or(Error::Other("Something is missing."))?;
    let names = [attribute(&config, "ShellVisuals", "DefaultDisplayName"), attribute(&config, "Executable", "OverrideDisplayName")];
    let name = names.into_iter().flatten().find(|name| !name.starts_with("ms-resource:")).unwrap_or_else(|| readable(family));
    let picture = |name: &str| {
        let value = attribute(&config, "ShellVisuals", name).filter(|value| value.to_lowercase().ends_with(".png"))?;
        inside(folder, &value).filter(|file| file.is_file())
    };
    let mut game = FoundGame::new(family, name, GameKind::Game);
    game.cover_file = picture("SplashScreenImage").or_else(|| picture("Square480x480Logo"));
    game.folder = Some(folder.to_owned());
    let publisher = attribute(&config, "ShellVisuals", "PublisherDisplayName").filter(|name| !name.starts_with("ms-resource:"));
    game.makers = Makers { developers: Vec::new(), publishers: publisher.into_iter().collect() };
    // Windows' own way to open an installed app by name.
    let windows = env::var_os("SystemRoot").map_or_else(|| PathBuf::from("C:\\Windows"), PathBuf::from);
    Ok((game, Program { file: windows.join("explorer.exe"), options: vec![format!("shell:AppsFolder\\{family}!{app}")], folder: None }))
}

impl StoreAdapter for XboxAdapter {
    fn id(&self) -> StoreId {
        StoreId::Xbox
    }

    fn scan(&self) -> Result<StoreScan> {
        let keys = (self.registry)();
        let mut scan = StoreScan { found: keys.is_some(), ..StoreScan::default() };
        let mut programs = HashMap::new();
        let read = each(&keys.unwrap_or_default(), AT_ONCE, |key| {
            let family = family_name(&key.name).filter(|family| !is_part_of_windows(family))?;
            let folder = key.text("packagerootfolder").filter(|folder| is_on_this_pc(folder))?;
            Some((read_game(&family, Path::new(folder)), family))
        });
        for (result, family) in read.into_iter().flatten() {
            match result {
                Ok((game, program)) => {
                    if programs.insert(game.store_id.clone(), program).is_none() {
                        scan.games.push(game);
                    }
                }
                Err(Error::Missing) => {}
                Err(_) => scan.problems.push(format!("Skipped {} from Xbox, because its files couldn’t be read. Try scanning again.", readable(&family))),
            }
        }
        *lock(&self.programs) = programs;
        Ok(scan)
    }

    fn program(&self, store_id: &str) -> Option<Result<Program>> {
        Some(lock(&self.programs).get(store_id).cloned().ok_or(Error::Other("Not a game Xbox has here.")))
    }

    /// The game's own page in Windows Settings, which has an Uninstall button. Microsoft documents this address.
    fn uninstaller(&self, store_id: &str) -> Option<Uninstaller> {
        lock(&self.programs).contains_key(store_id).then(|| Uninstaller::Address(format!("ms-settings:appsfeatures-app?{store_id}")))
    }
}
