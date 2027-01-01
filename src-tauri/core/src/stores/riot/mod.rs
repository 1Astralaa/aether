use std::collections::HashMap;
use std::env;
use std::path::{MAIN_SEPARATOR_STR, Path, PathBuf};
use std::sync::Mutex;

use serde_json::Value;

use crate::json::{at, text};
use crate::makers::Makers;
use crate::shared::{GameKind, StoreId};
use crate::stores::files::{folder_key, is_on_this_pc, names_in, read_text};
use crate::stores::{FoundGame, Program, StoreAdapter, StoreScan, Uninstaller};
use crate::turns::lock;
use crate::{Error, Result};

/// Riot's own name for each of its games, and the one it goes by. Its records only have the first.
const GAMES: [(&str, &str); 4] = [("valorant", "Valorant"), ("league_of_legends", "League of Legends"), ("bacon", "Legends of Runeterra"), ("lion", "2XKO")];
/// The released version of a game, rather than one for testing.
const RELEASED: &str = "live";
const CLIENT: &str = "RiotClientServices.exe";

/// The Riot Client writes down where it put each game. It has never documented the files, which were checked against real ones
/// for Valorant on 1 January 2027. Only the Riot Client can start its games, and it asks the owner to press Play there.
pub struct RiotAdapter {
    /// %PROGRAMDATA%\Riot Games
    folder: Option<PathBuf>,
    programs: Mutex<HashMap<String, Program>>,
}

impl RiotAdapter {
    pub fn new(folder: Option<PathBuf>) -> Self {
        Self { folder, programs: Mutex::default() }
    }

    pub fn on_this_pc() -> Self {
        Self::new(env::var_os("PROGRAMDATA").map(|data| PathBuf::from(data).join("Riot Games")))
    }
}

/// Riot writes its folders with forward slashes.
fn local(path: &str) -> Option<PathBuf> {
    is_on_this_pc(path).then(|| PathBuf::from(path.replace(['/', '\\'], MAIN_SEPARATOR_STR)))
}

/// Where a game's settings say it is. They are YAML, but this is the only line that matters, and it is never inside another.
fn install_folder(settings: &str) -> Result<PathBuf> {
    let written = settings.lines().find_map(|line| line.strip_prefix("product_install_full_path:")).ok_or(Error::Other("It doesn’t say where the game is."))?.trim();
    let path = if written.starts_with('"') { serde_json::from_str(written)? } else { written.trim_matches('\'').to_owned() };
    local(&path).ok_or(Error::Other("That isn’t a folder on this PC."))
}

/// The Riot Client for the game in this folder, or whichever one is usual.
fn client_for(installs: &Value, folder: &Path) -> Option<PathBuf> {
    let wanted = folder_key(folder.to_str()?);
    let own = at(installs, "/associated_client").as_object().and_then(|all| all.iter().find(|(game, _)| folder_key(game) == wanted)?.1.as_str().map(str::to_owned));
    let is_client = |file: &PathBuf| file.file_name().is_some_and(|name| name.eq_ignore_ascii_case(CLIENT)) && file.is_file();
    [own, text(installs, "/rc_live"), text(installs, "/rc_default")].into_iter().flatten().filter_map(|path| local(&path)).find(is_client)
}

impl StoreAdapter for RiotAdapter {
    fn id(&self) -> StoreId {
        StoreId::Riot
    }

    fn scan(&self) -> Result<StoreScan> {
        let mut scan = StoreScan::default();
        let mut programs = HashMap::new();
        if let Some(records) = self.folder.as_deref().filter(|folder| folder.is_dir()) {
            scan.found = true;
            let installs = read_text(&records.join("RiotClientInstalls.json")).ok().and_then(|text| serde_json::from_str(&text).ok()).unwrap_or(Value::Null);
            for (id, name) in GAMES {
                let product = format!("{id}.{RELEASED}");
                let settings = read_text(&records.join("Metadata").join(&product).join(format!("{product}.product_settings.yaml")));
                let folder = match settings.and_then(|settings| install_folder(&settings)) {
                    Ok(folder) => folder,
                    Err(Error::Missing) => continue,
                    Err(_) => {
                        scan.problems.push(format!("Skipped {name} from Riot, because its record couldn’t be read. Open the Riot Client once, then scan again."));
                        continue;
                    }
                };
                // The record can stay after a game is removed.
                if names_in(&folder).unwrap_or_default().is_empty() {
                    continue;
                }
                let Some(client) = client_for(&installs, &folder) else {
                    scan.problems.push(format!("Skipped {name}, because the Riot Client that starts it couldn’t be found. Open the Riot Client once, then scan again."));
                    continue;
                };
                let options = vec![format!("--launch-product={id}"), format!("--launch-patchline={RELEASED}")];
                programs.insert(id.to_owned(), Program { folder: client.parent().map(Path::to_owned), options, file: client });
                let riot = || vec!["Riot Games".to_owned()];
                scan.games.push(FoundGame { folder: Some(folder), makers: Makers { developers: riot(), publishers: riot() }, ..FoundGame::new(id, name, GameKind::Game) });
            }
        }
        *lock(&self.programs) = programs;
        Ok(scan)
    }

    fn program(&self, store_id: &str) -> Option<Result<Program>> {
        Some(lock(&self.programs).get(store_id).cloned().ok_or(Error::Other("Not a game Riot has here.")))
    }

    /// The same options that the Riot Client gives Windows, for its own list of installed apps.
    fn uninstaller(&self, store_id: &str) -> Option<Uninstaller> {
        let client = lock(&self.programs).get(store_id).cloned()?;
        Some(Uninstaller::Program(Program { options: vec![format!("--uninstall-product={store_id}"), format!("--uninstall-patchline={RELEASED}")], ..client }))
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use serde_json::json;

    use super::*;
    use crate::library::{Library, OwnedBy, OwnedGames};
    use crate::programs::Running;
    use crate::testing::write;

    struct Nobody;

    impl OwnedGames for Nobody {
        fn owned(&self, _: StoreId) -> Vec<OwnedBy> {
            Vec::new()
        }

        fn is_hidden(&self, _: StoreId) -> bool {
            false
        }
    }

    /// Epic's list has Valorant, in capitals and not installed, as it does when it came from the Riot Client.
    struct Epic;

    impl StoreAdapter for Epic {
        fn id(&self) -> StoreId {
            StoreId::Epic
        }

        fn scan(&self) -> Result<StoreScan> {
            Ok(StoreScan { found: true, owned: vec![FoundGame::new("abc", "VALORANT", GameKind::Game)], whole: true, ..StoreScan::default() })
        }
    }

    struct Pc(tempfile::TempDir);

    impl Pc {
        /// With the Riot Client, and nothing else yet.
        fn new() -> Self {
            let pc = Self(tempfile::tempdir().unwrap());
            write(pc.0.path(), "Riot Games/Riot Client/RiotClientServices.exe", "MZ");
            pc.installs(&json!({ "rc_live": pc.path("Riot Games/Riot Client/RiotClientServices.exe") }));
            pc
        }

        /// The way Riot writes it.
        fn path(&self, inside: &str) -> String {
            format!("{}/{inside}", self.0.path().to_str().unwrap().replace('\\', "/"))
        }

        fn installs(&self, installs: &Value) {
            write(self.0.path(), "data/RiotClientInstalls.json", installs.to_string());
        }

        fn settings(&self, product: &str, settings: &str) {
            write(self.0.path(), &format!("data/Metadata/{product}/{product}.product_settings.yaml"), settings);
        }

        fn add(&self, product: &str, folder: &str) {
            write(self.0.path(), &format!("{folder}/Game.exe"), "MZ");
            let root = self.path("Riot Games");
            self.settings(product, &format!("dependencies:\n    vanguard: true\nlocale_data:\n    available_locales:\n    - \"en_US\"\nproduct_install_full_path: \"{}\"\nproduct_install_root: \"{root}\"\n", self.path(folder)));
        }

        fn adapter(&self) -> RiotAdapter {
            RiotAdapter::new(Some(self.0.path().join("data")))
        }

        fn names(&self) -> Vec<String> {
            self.adapter().scan().unwrap().games.into_iter().map(|game| game.name).collect()
        }
    }

    #[test]
    fn finds_games_and_starts_them_through_the_riot_client() {
        let pc = Pc::new();
        pc.add("valorant.live", "Riot Games/VALORANT/live");
        pc.add("league_of_legends.live", "Riot Games/League of Legends");
        // One for testing, and one Aether doesn't know.
        pc.add("valorant.pbe", "Riot Games/VALORANT/pbe");
        pc.add("something.live", "Riot Games/Something");
        let adapter = pc.adapter();
        let scan = adapter.scan().unwrap();
        assert!(scan.found && scan.problems.is_empty(), "{:?}", scan.problems);
        assert_eq!(scan.games.iter().map(|game| (game.store_id.as_str(), game.name.as_str())).collect::<Vec<_>>(), [("valorant", "Valorant"), ("league_of_legends", "League of Legends")]);
        assert_eq!(scan.games[0].folder, Some(pc.0.path().join("Riot Games").join("VALORANT").join("live")));
        let client = pc.0.path().join("Riot Games").join("Riot Client");
        let expected = Program { file: client.join(CLIENT), options: vec!["--launch-product=valorant".into(), "--launch-patchline=live".into()], folder: Some(client) };
        assert_eq!(adapter.program("valorant").unwrap().unwrap(), expected);
        let removes = Program { options: vec!["--uninstall-product=valorant".into(), "--uninstall-patchline=live".into()], ..expected };
        assert_eq!((adapter.uninstaller("valorant"), adapter.uninstaller("something")), (Some(Uninstaller::Program(removes)), None));
        assert!(adapter.program("something").unwrap().is_err());
    }

    #[test]
    fn uses_the_client_that_belongs_to_the_game() {
        let pc = Pc::new();
        pc.add("valorant.live", "Riot Games/VALORANT/live");
        write(pc.0.path(), "Other/RiotClientServices.exe", "MZ");
        let usual = pc.path("Riot Games/Riot Client/RiotClientServices.exe");
        let file = |own: &str| {
            pc.installs(&json!({ "associated_client": { pc.path("Riot Games/VALORANT/live/"): own }, "rc_live": usual }));
            let adapter = pc.adapter();
            adapter.scan().unwrap();
            adapter.program("valorant").unwrap().unwrap().file
        };
        assert_eq!(file(&pc.path("Other/RiotClientServices.exe")), pc.0.path().join("Other").join(CLIENT));
        // Anything that isn't the Riot Client is never started.
        for bad in [pc.path("Riot Games/VALORANT/live/Game.exe"), pc.path("gone/RiotClientServices.exe"), "//server/RiotClientServices.exe".into()] {
            assert_eq!(file(&bad), pc.0.path().join("Riot Games").join("Riot Client").join(CLIENT), "{bad}");
        }
    }

    #[test]
    fn skips_what_is_missing_or_damaged_and_says_why() {
        assert_eq!(RiotAdapter::new(None).scan().unwrap(), StoreScan::default());
        let pc = Pc::new();
        assert!(pc.names().is_empty());
        pc.add("valorant.live", "Riot Games/VALORANT/live");
        // Removed since.
        pc.settings("bacon.live", &format!("product_install_full_path: \"{}\"\n", pc.path("Riot Games/LoR")));
        for bad in ["nothing: here\n", "product_install_full_path: \"unfinished\n", "product_install_full_path: \"//server/lion\"\n", "  product_install_full_path: \"/inside/another\"\n"] {
            pc.settings("lion.live", bad);
            let scan = pc.adapter().scan().unwrap();
            assert_eq!((scan.games.len(), scan.problems.len()), (1, 1), "{bad}");
            assert!(scan.problems[0].contains("2XKO"));
        }
        pc.installs(&json!([]));
        let scan = pc.adapter().scan().unwrap();
        assert!(scan.games.is_empty() && scan.problems[0].contains("Riot Client"));
    }

    #[test]
    fn shares_a_card_with_epics_copy_and_plays_the_one_that_is_installed() {
        let pc = Pc::new();
        pc.add("valorant.live", "Riot Games/VALORANT/live");
        let started = Arc::new(Mutex::new(Vec::new()));
        let starts = Arc::clone(&started);
        let start = move |program: &Program| {
            lock(&starts).push(program.clone());
            Ok(())
        };
        let adapters: Vec<Arc<dyn StoreAdapter>> = vec![Arc::new(Epic), Arc::new(pc.adapter())];
        let library = Library::new(Arc::new(adapters), Arc::new(Nobody), Arc::new(|_| panic!("Epic wasn't asked")), Box::new(start));
        let games = library.scan().games;
        assert_eq!(games.len(), 1);
        assert_eq!((&games[0].stores[..], &games[0].installed_from[..], games[0].installed), (&[StoreId::Epic, StoreId::Riot][..], &[StoreId::Riot][..], true));
        let played = library.play(&games[0].id, None);
        assert_eq!((played.ok, played.message.as_str()), (true, "Opening Valorant in the Riot Client. Press Play there to start it."));
        assert_eq!(lock(&started)[0].options[0], "--launch-product=valorant");

        let open = |file: &str| [Running { file: pc.0.path().join(file), started: None }];
        let game = open("Riot Games/VALORANT/live/ShooterGame/Binaries/Win64/VALORANT-Win64-Shipping.exe");
        assert_eq!(library.running(&game).len(), 1);
        assert!(library.keeps_overlay_away(&game));
        // The Riot Client by itself isn't a game.
        let client = open("Riot Games/Riot Client/RiotClientServices.exe");
        assert!(library.running(&client).is_empty() && !library.keeps_overlay_away(&client));
    }
}
