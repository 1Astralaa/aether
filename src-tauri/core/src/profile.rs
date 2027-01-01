//! The owner's profile: a name, a picture and a status they choose, and their achievements across every game.
//! It is only in Aether and never connects.
//!
//! The page turns the owner's picture into a small square one, so nothing here has to understand other formats.
//! Aether keeps its own copy, so the file can be moved or deleted afterwards.

use std::cmp::Reverse;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use rusqlite::params;

use crate::database::Database;
use crate::library::{ART, Library};
use crate::settings::Settings;
use crate::shared::{Achievement, ActionResult, GameKind, LibraryGame, Profile, ProfileAchievement, ProfileAchievements, ProfileChoice, Room, ShownAchievement, Trophy, TrophyStart};
use crate::time::{self, Clock};
use crate::turns::each;

pub const LONGEST_NAME: usize = 30;
pub const LONGEST_STATUS: usize = 150;
/// Far more than a picture of the size the page sends.
const LARGEST: usize = 1024 * 1024;
/// `LARGEST` as the page sends it.
const LARGEST_SENT: usize = LARGEST.div_ceil(3) * 4;
/// How many of the latest and the rarest achievements to list.
const TOP: usize = 6;
/// How many achievements fit on the wall of Nimbus's room. The page has the same number, in `src/renderer/lib/room.ts`.
pub const FRAMES: usize = 6;
/// How many games to read at once.
const AT_ONCE: usize = 4;
/// The start of the picture's address. No store is called this.
const ADDRESS: &str = "profile/";

/// The pictures that come with Aether. The page has the files, in `src/renderer/lib/profile.ts`.
pub const PICTURES: [&str; 21] = [
    "mascot", "grin", "sunglasses", "glasses", "buns", "beard", "freckles", "fringe", "mohawk", "wave", "van-gogh", "wheat-field", "mountain", "cat", "cat-and-frog", "tiger", "dragon", "unicorn", "hippo", "armour", "beauty",
];

pub struct Profiles {
    db: Database,
    settings: Arc<Settings>,
    library: Arc<Library>,
    clock: Clock,
    /// The copy of the owner's own picture.
    own: PathBuf,
}

impl Profiles {
    /// `folder` is where Aether keeps its own files.
    pub fn new(db: Database, settings: Arc<Settings>, library: Arc<Library>, folder: &Path, clock: Clock) -> Self {
        Self { db, settings, library, clock, own: folder.join("own-picture.webp") }
    }

    /// The picture is the mascot if the one that was chosen has gone.
    pub fn get(&self) -> Profile {
        let ProfileChoice { name, picture, own_added, status } = self.settings.profile();
        let own = own_added.filter(|_| self.own.is_file()).map(|at| format!("{ART}{ADDRESS}{at}"));
        let picture = picture.filter(|id| PICTURES.contains(&id.as_str()));
        Profile { name, picture: if own.is_some() { picture } else { Some(picture.unwrap_or_else(|| PICTURES[0].into())) }, own, status }
    }

    /// An empty name takes it away.
    pub fn rename(&self, name: &str) -> ActionResult {
        let name = one_line(name);
        if name.encode_utf16().count() > LONGEST_NAME {
            return ActionResult::failed(format!("That name is too long. Use up to {LONGEST_NAME} letters."));
        }
        self.settings.save_profile(ProfileChoice { name: Some(name).filter(|name| !name.is_empty()), ..self.settings.profile() })
    }

    /// An empty status takes it away.
    pub fn say(&self, status: &str) -> ActionResult {
        let status = one_line(status);
        if status.encode_utf16().count() > LONGEST_STATUS {
            return ActionResult::failed(format!("That status is too long. Use up to {LONGEST_STATUS} letters."));
        }
        self.settings.save_profile(ProfileChoice { status: Some(status).filter(|status| !status.is_empty()), ..self.settings.profile() })
    }

    /// One of Aether's, or the owner's own if `picture` is None.
    pub fn choose(&self, picture: Option<&str>) -> ActionResult {
        if picture.is_some_and(|id| !PICTURES.contains(&id)) {
            return ActionResult::failed("Aether doesn’t have that picture. Choose another.");
        }
        if picture.is_none() && self.get().own.is_none() {
            return ActionResult::failed("Aether can’t find its copy of your picture. Choose the file again.");
        }
        self.settings.save_profile(ProfileChoice { picture: picture.map(str::to_owned), ..self.settings.profile() })
    }

    /// Keeps the owner's own picture and chooses it. `picture` is base64 of a WebP file.
    pub fn add(&self, picture: &str) -> ActionResult {
        let picture = if picture.len() <= LARGEST_SENT { STANDARD.decode(picture).unwrap_or_default() } else { Vec::new() };
        if !is_webp(&picture) {
            return ActionResult::failed("Aether couldn’t use that picture. Try a different file.");
        }
        // Written beside the old one first, so that a full disk can't leave half a picture.
        let new = self.own.with_extension("new");
        if fs::write(&new, &picture).and_then(|()| fs::rename(&new, &self.own)).is_err() {
            return ActionResult::failed("Aether couldn’t save that picture. Check that your disk has space, then try again.");
        }
        // The time goes in its address, so that the page doesn't keep showing the one before.
        self.settings.save_profile(ProfileChoice { picture: None, own_added: Some((self.clock)()), ..self.settings.profile() })
    }

    /// The picture file behind an address from `get`, or None for anything else.
    pub fn art_file(&self, address: &str) -> Option<PathBuf> {
        let at: i64 = address.strip_prefix(ART)?.strip_prefix(ADDRESS)?.parse().ok()?;
        (self.settings.profile().own_added == Some(at)).then(|| self.own.clone())
    }

    /// Every game that has achievements and whose store has saved them on this PC, with every connected account's together.
    fn games(&self) -> Vec<(LibraryGame, Vec<Achievement>)> {
        let games: Vec<LibraryGame> = self.library.get().games.into_iter().filter(|game| game.kind == GameKind::Game).collect();
        let found = each(&games, AT_ONCE, |game| self.library.details(&game.id, None).achievements.unwrap_or_default());
        games.into_iter().zip(found).filter(|(_, achievements)| !achievements.is_empty()).collect()
    }

    /// Every achievement unlocked in any game.
    pub fn unlocked(&self) -> Vec<ProfileAchievement> {
        all_unlocked(&self.games())
    }

    pub fn achievements(&self) -> ProfileAchievements {
        let games = self.games();
        let mut unlocked = all_unlocked(&games);
        let mut all = ProfileAchievements { unlocked: unlocked.len(), total: games.iter().map(|(_, achievements)| achievements.len()).sum(), games: games.len(), ..ProfileAchievements::default() };
        let trophies = self.trophies(&games);
        all.finished = trophies.iter().filter(|one| one.added == 0 && games.iter().any(|(game, _)| game.id == one.game_id)).map(|one| one.game_id.clone()).collect();
        all.trophies = trophies.into_iter().map(|one| one.game_id).collect();

        let when = |one: &ProfileAchievement| one.unlocked_at.as_deref().and_then(time::parse);
        let mut dated: Vec<&ProfileAchievement> = unlocked.iter().filter(|one| when(one).is_some()).collect();
        dated.sort_by_key(|one| Reverse(when(one)));
        all.first = dated.last().and_then(|one| one.unlocked_at.clone());
        all.latest = dated.into_iter().take(TOP).cloned().collect();
        unlocked.retain(|one| one.rarity.is_some());
        unlocked.sort_by(|a, b| a.rarity.partial_cmp(&b.rarity).unwrap_or(std::cmp::Ordering::Equal));
        unlocked.truncate(TOP);
        all.rarest = unlocked;
        all
    }

    /// How many achievements are unlocked in each game that has any, to sort the Library by.
    pub fn progress(&self) -> Vec<TrophyStart> {
        self.games().iter().map(|(game, achievements)| TrophyStart { game_id: game.id.clone(), unlocked: done(achievements), total: achievements.len() }).collect()
    }

    /// Nimbus's room: his trophies, and what the owner has put on show there.
    pub fn room(&self) -> Room {
        let games = self.games();
        let trophies = self.trophies(&games);
        let mut started: Vec<TrophyStart> = games
            .iter()
            .filter(|(game, _)| !trophies.iter().any(|one| one.game_id == game.id))
            .map(|(game, achievements)| TrophyStart { game_id: game.id.clone(), unlocked: done(achievements), total: achievements.len() })
            .filter(|one| one.unlocked > 0)
            .collect();
        // The largest share first, and then the fewest left.
        started.sort_by(|a, b| (b.unlocked * a.total).cmp(&(a.unlocked * b.total)).then(a.total.cmp(&b.total)));
        let ids = self.library.ids_by_copy();
        // Which of a game's copies comes first can have changed since these were chosen.
        let shown = self.settings.on_show().map(|all| all.into_iter().filter_map(|one| Some(ShownAchievement { game_id: ids.get(&one.game_id)?.clone(), ..one })).collect());
        Room { trophies, started, unlocked: all_unlocked(&games), shown }
    }

    /// Puts these achievements up in Nimbus's room, or lets the page pick if it is None.
    pub fn show(&self, chosen: Option<Vec<ShownAchievement>>) -> ActionResult {
        if let Some(chosen) = &chosen {
            if chosen.len() > FRAMES {
                return ActionResult::failed(format!("There’s only room for {FRAMES}. Take one down first."));
            }
            // Scans if nothing has yet.
            self.library.get();
            let has = |one: &ShownAchievement| self.library.details(&one.game_id, None).achievements.unwrap_or_default().iter().any(|other| other.unlocked && other.id == one.id);
            if !chosen.iter().all(has) {
                return ActionResult::failed("Aether can’t find one of those achievements any more. Go back, then open the room again.");
            }
        }
        self.settings.save_on_show(chosen)
    }

    /// Remembers each game that is finished now, so that it keeps its trophy if it gets more achievements later. The last one finished first.
    fn trophies(&self, games: &[(LibraryGame, Vec<Achievement>)]) -> Vec<Trophy> {
        let finished: Vec<Trophy> = games
            .iter()
            .filter(|(_, achievements)| done(achievements) == achievements.len())
            .map(|(game, achievements)| {
                let last = achievements.iter().filter_map(|one| one.unlocked_at.as_deref()).max_by_key(|at| time::parse(at));
                Trophy { game_id: game.id.clone(), finished: last.map(str::to_owned), achievements: achievements.len(), added: 0 }
            })
            .collect();
        // If they can't be saved or read, the games that are finished now still have theirs.
        let _ = self.db.in_one_go(|db| {
            for one in &finished {
                db.execute("INSERT OR REPLACE INTO trophy (copy, finished, achievements) VALUES (?, ?, ?)", params![one.game_id, one.finished, u32::try_from(one.achievements).unwrap_or(u32::MAX)])?;
            }
            Ok(())
        });
        let kept: Vec<(String, Option<String>, u32)> =
            self.db.with(|db| db.prepare("SELECT copy, finished, achievements FROM trophy")?.query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?.collect()).unwrap_or_default();
        let ids = self.library.ids_by_copy();
        let mut all = finished;
        for (copy, finished, achievements) in kept {
            let Some(game_id) = ids.get(&copy).filter(|id| !all.iter().any(|one| one.game_id == **id)) else { continue };
            let achievements = achievements as usize;
            // With nothing to read now, it is as it was. If no more were added, it's unfinished for another reason, such as an account that was disconnected.
            let added = games.iter().find(|(game, _)| game.id == *game_id).map(|(_, now)| now.len().saturating_sub(achievements));
            if added != Some(0) {
                all.push(Trophy { game_id: game_id.clone(), finished, achievements, added: added.unwrap_or(0) });
            }
        }
        // Any with no date go last.
        all.sort_by_key(|one| Reverse(one.finished.as_deref().and_then(time::parse)));
        all
    }
}

/// Without line breaks and other letters that can't be seen, or spaces round it.
fn one_line(text: &str) -> String {
    text.chars().filter(|letter| !letter.is_control()).collect::<String>().trim().to_owned()
}

fn done(achievements: &[Achievement]) -> usize {
    achievements.iter().filter(|one| one.unlocked).count()
}

fn all_unlocked(games: &[(LibraryGame, Vec<Achievement>)]) -> Vec<ProfileAchievement> {
    let of = |(game, achievements): &(LibraryGame, Vec<Achievement>)| {
        let (game_id, game) = (game.id.clone(), game.name.clone());
        let theirs = achievements.iter().filter(|one| one.unlocked).cloned();
        theirs.map(|one| ProfileAchievement { game_id: game_id.clone(), game: game.clone(), id: one.id, name: one.name, description: one.description, unlocked_at: one.unlocked_at, rarity: one.rarity, picture: one.picture }).collect::<Vec<_>>()
    };
    games.iter().flat_map(of).collect()
}

/// Only checks how the file starts and that all of it is there. The window's web engine is what reads it.
pub(crate) fn is_webp(file: &[u8]) -> bool {
    let size = u32::try_from(file.len().saturating_sub(8)).unwrap_or(0).to_le_bytes();
    (13..=LARGEST).contains(&file.len()) && file.starts_with(b"RIFF") && file[4..8] == size && &file[8..12] == b"WEBP"
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::{OwnedBy, OwnedGames};
    use crate::shared::{GameDetails, StoreId};
    use crate::stores::{FoundGame, StoreAdapter, StoreScan};
    use crate::{Error, Result};

    /// A made-up store. "Thaw" is finished, "Kite" isn't, "Bare" has no achievements, nothing is known about "Quiet" and "Tool" is an app.
    struct Store;

    fn one(id: &str, at: Option<&str>, rarity: Option<f64>) -> Achievement {
        Achievement { id: id.into(), name: id.into(), description: String::new(), hidden: false, unlocked: at.is_some(), unlocked_at: at.filter(|at| !at.is_empty()).map(str::to_owned), progress: None, rarity, picture: None }
    }

    impl StoreAdapter for Store {
        fn id(&self) -> StoreId {
            StoreId::Steam
        }

        fn scan(&self) -> Result<StoreScan> {
            let mut games: Vec<FoundGame> = ["Thaw", "Kite", "Bare", "Quiet"].map(|name| FoundGame::new(name, name, GameKind::Game)).into();
            games.push(FoundGame::new("Tool", "Tool", GameKind::App));
            Ok(StoreScan { found: true, games, problems: vec![], ..StoreScan::default() })
        }

        fn details(&self, store_id: &str, _: Option<&str>) -> Option<Result<GameDetails>> {
            let achievements = match store_id {
                "Thaw" | "Tool" => vec![one("Snow", Some("2026-05-01T10:00:00.000Z"), Some(40.0)), one("Ice", Some("2026-06-01T10:00:00.000Z"), None)],
                "Kite" => vec![one("String", Some("2026-07-01T10:00:00.000Z"), Some(2.5)), one("Undated", Some(""), Some(9.0)), one("Sky", None, Some(0.1))],
                "Bare" => vec![],
                _ => return Some(Err(Error::Missing)),
            };
            Some(Ok(GameDetails { achievements: Some(achievements), ..GameDetails::default() }))
        }
    }

    struct Nobody;

    impl OwnedGames for Nobody {
        fn owned(&self, _: StoreId) -> Vec<OwnedBy> {
            Vec::new()
        }

        fn is_hidden(&self, _: StoreId) -> bool {
            false
        }
    }

    fn profiles(folder: &Path, now: i64) -> Profiles {
        let db = Database::open(&folder.join("test.db")).unwrap();
        let library = Library::new(Arc::new(vec![Arc::new(Store)]), Arc::new(Nobody), Arc::new(|_| Ok(())), Box::new(|_| Err(Error::Missing)));
        Profiles::new(db.clone(), Arc::new(Settings::new(db)), Arc::new(library), folder, Arc::new(move || now))
    }

    fn picture(inside: &[u8]) -> Vec<u8> {
        [b"RIFF", &u32::try_from(inside.len() + 4).unwrap().to_le_bytes()[..], b"WEBP", inside].concat()
    }

    #[test]
    fn starts_with_the_mascot_and_remembers_a_name_and_picture() {
        let folder = tempfile::tempdir().unwrap();
        assert_eq!(profiles(folder.path(), 1).get(), Profile { name: None, picture: Some("mascot".into()), own: None, status: None });
        let first = profiles(folder.path(), 1);
        assert!(first.rename("  Marlowe\n").ok && first.choose(Some("wave")).ok);
        assert_eq!(profiles(folder.path(), 1).get(), Profile { name: Some("Marlowe".into()), picture: Some("wave".into()), own: None, status: None });
        assert!(first.rename("é".repeat(LONGEST_NAME).as_str()).ok);
        assert!(!first.rename(&"a".repeat(LONGEST_NAME + 1)).ok);
        assert!(first.rename(" ").ok);
        assert_eq!(first.get().name, None);
        assert!(!first.choose(Some("../secret")).ok);
        assert!(!first.choose(None).ok, "there is no picture of the owner's own yet");
        assert_eq!(first.get().picture.as_deref(), Some("wave"));
    }

    #[test]
    fn remembers_a_status_beside_the_name_and_picture() {
        let folder = tempfile::tempdir().unwrap();
        let first = profiles(folder.path(), 1);
        assert_eq!(first.get().status, None);
        assert!(first.rename("Marlowe").ok && first.say("  Only here for the\u{7} side quests 🗺️\n").ok && first.choose(Some("wave")).ok);
        let all = Profile { name: Some("Marlowe".into()), picture: Some("wave".into()), own: None, status: Some("Only here for the side quests 🗺️".into()) };
        assert_eq!(profiles(folder.path(), 1).get(), all);
        assert!(!first.say(&"a".repeat(LONGEST_STATUS + 1)).ok);
        assert_eq!(first.get(), all, "one that is too long leaves the last one");
        assert!(first.say(&"é".repeat(LONGEST_STATUS)).ok && first.say(" ").ok);
        assert_eq!(first.get(), Profile { status: None, ..all });
    }

    #[test]
    fn keeps_the_owners_own_picture() {
        let folder = tempfile::tempdir().unwrap();
        let first = profiles(folder.path(), 500);
        assert!(first.choose(Some("wave")).ok && first.add(&STANDARD.encode(picture(b"one"))).ok);
        let again = profiles(folder.path(), 900);
        let Profile { picture: chosen, own, .. } = again.get();
        let own = own.unwrap();
        assert_eq!((chosen, own.as_str()), (None, format!("{ART}profile/500").as_str()));
        assert_eq!(fs::read(again.art_file(&own).unwrap()).unwrap(), picture(b"one"));
        // It is still there after trying one of Aether's.
        assert!(again.choose(Some("cat")).ok);
        assert_eq!(again.get().own, Some(own.clone()));
        assert!(again.choose(None).ok && again.get().picture.is_none());
        // A new one has a new address, and the old one stops working.
        assert!(again.add(&STANDARD.encode(picture(b"two"))).ok);
        assert_eq!((again.get().own, again.art_file(&own)), (Some(format!("{ART}profile/900")), None));
        for other in ["steam/500", "profile/", "profile/../aether.db", "profile/900/x"] {
            assert_eq!(again.art_file(&format!("{ART}{other}")), None, "{other}");
        }
        fs::remove_file(folder.path().join("own-picture.webp")).unwrap();
        assert_eq!(again.get(), Profile { name: None, picture: Some("mascot".into()), own: None, status: None });
    }

    #[test]
    fn turns_down_what_is_not_a_picture() {
        let folder = tempfile::tempdir().unwrap();
        let profiles = profiles(folder.path(), 1);
        let mut cut_short = picture(b"a picture");
        cut_short.pop();
        for bad in [&b""[..], b"RIFF", b"<svg></svg> and more", &cut_short, &picture(&vec![0; LARGEST])] {
            assert!(!profiles.add(&STANDARD.encode(bad)).ok);
        }
        assert!(!profiles.add("not base64!").ok);
        assert_eq!(profiles.get().own, None);
    }

    #[test]
    fn adds_up_achievements_from_games_that_have_them() {
        let folder = tempfile::tempdir().unwrap();
        let all = profiles(folder.path(), 1).achievements();
        assert_eq!((all.unlocked, all.total, all.games), (4, 5, 2));
        assert_eq!(all.finished, ["steam:Thaw"]);
        let ids = |list: &[ProfileAchievement]| list.iter().map(|one| one.id.clone()).collect::<Vec<_>>();
        assert_eq!(ids(&all.latest), ["String", "Ice", "Snow"], "one with no date can't be placed");
        assert_eq!(ids(&all.rarest), ["String", "Undated", "Snow"], "a locked one doesn't count");
        assert_eq!(all.first.as_deref(), Some("2026-05-01T10:00:00.000Z"));
        assert_eq!((all.latest[0].game.as_str(), all.latest[0].game_id.as_str()), ("Kite", "steam:Kite"));
    }

    #[test]
    fn says_how_far_through_each_game_with_achievements_is() {
        let folder = tempfile::tempdir().unwrap();
        let mut all: Vec<_> = profiles(folder.path(), 1).progress().into_iter().map(|one| (one.game_id, one.unlocked, one.total)).collect();
        all.sort();
        assert_eq!(all, [("steam:Kite".into(), 2, 3), ("steam:Thaw".into(), 2, 2)]);
    }

    fn shown(game: &str, id: &str) -> ShownAchievement {
        ShownAchievement { game_id: format!("steam:{game}"), id: id.into() }
    }

    #[test]
    fn gives_a_trophy_for_each_finished_game() {
        let folder = tempfile::tempdir().unwrap();
        let room = profiles(folder.path(), 1).room();
        assert_eq!(room.trophies, [Trophy { game_id: "steam:Thaw".into(), finished: Some("2026-06-01T10:00:00.000Z".into()), achievements: 2, added: 0 }]);
        assert_eq!(room.started, [TrophyStart { game_id: "steam:Kite".into(), unlocked: 2, total: 3 }]);
        assert_eq!((room.unlocked.len(), room.shown), (4, None));
    }

    #[test]
    fn keeps_a_trophy_when_a_game_gets_more_achievements() {
        let folder = tempfile::tempdir().unwrap();
        let profiles = profiles(folder.path(), 1);
        // As if Kite had been finished when it had two, Quiet can't be read any more, and Gone has left the library.
        let keep = |copy: &str, achievements: u32| profiles.db.with(|db| db.execute("INSERT INTO trophy VALUES (?, '2026-07-02T10:00:00.000Z', ?)", params![copy, achievements])).unwrap();
        keep("steam:Kite", 2);
        keep("steam:Quiet", 5);
        keep("steam:Gone", 5);
        let room = profiles.room();
        let found: Vec<(&str, usize, usize)> = room.trophies.iter().map(|one| (one.game_id.as_str(), one.achievements, one.added)).collect();
        assert_eq!(found, [("steam:Kite", 2, 1), ("steam:Quiet", 5, 0), ("steam:Thaw", 2, 0)]);
        assert_eq!(room.started, []);
        let all = profiles.achievements();
        assert_eq!((all.finished, all.trophies.len()), (vec!["steam:Thaw".to_owned()], 3), "only Thaw has everything unlocked now");
        // Not finished, and nothing was added.
        profiles.db.with(|db| db.execute("UPDATE trophy SET achievements = 3 WHERE copy = 'steam:Kite'", [])).unwrap();
        assert!(!profiles.room().trophies.iter().any(|one| one.game_id == "steam:Kite"));
    }

    #[test]
    fn remembers_what_is_on_show() {
        let folder = tempfile::tempdir().unwrap();
        let first = profiles(folder.path(), 1);
        let chosen = vec![shown("Kite", "String"), shown("Thaw", "Ice")];
        assert!(first.show(Some(chosen.clone())).ok);
        assert_eq!(profiles(folder.path(), 1).room().shown, Some(chosen.clone()));
        for bad in [shown("Kite", "Sky"), shown("Kite", "None"), shown("Gone", "Ice"), shown("Quiet", "Ice")] {
            assert!(!first.show(Some(vec![bad])).ok, "locked, or not there");
        }
        assert!(!first.show(Some(vec![shown("Thaw", "Ice"); FRAMES + 1])).ok);
        assert_eq!(first.room().shown, Some(chosen));
        assert!(first.show(Some(vec![])).ok && first.room().shown == Some(vec![]), "an empty wall is a choice too");
        assert!(first.show(None).ok && first.room().shown.is_none());
    }
}
