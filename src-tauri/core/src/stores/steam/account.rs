use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

use super::owned::{folder_name, steam_id};
use super::vdf::{Group, read_vdf};
use crate::stores::Person;
use crate::stores::files::names_in;
use crate::{Error, Result};

/// What Steam has recorded about one game for the person signed in.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SteamPlaytime {
    pub minutes: Option<u64>,
    pub minutes_two_weeks: Option<u64>,
    /// Seconds since 1970, as Steam writes it.
    pub last_played: i64,
}

const LONGEST_NAME: usize = 100;
const TWO_WEEKS: i64 = 14 * 24 * 60 * 60;

/// Whoever is using Steam now, or used it last. Each person has a folder, and this is its name. Steam marks who signed in
/// last. If it hasn't, the folder it changed last is theirs.
pub fn find_account(steam_folder: &Path) -> Option<String> {
    marked_account(steam_folder).or_else(|| last_changed(steam_folder))
}

/// None unless Steam's list marks exactly one person, who has used Steam here.
fn marked_account(steam_folder: &Path) -> Option<String> {
    let list = read_vdf(&steam_folder.join("config").join("loginusers.vdf")).ok()?;
    let mut marked = list.group("users")?.groups().filter(|(_, about)| about.text("mostrecent") == Some("1"));
    let (id, _) = marked.next().filter(|_| marked.next().is_none())?;
    folder_name(id).filter(|account| config_file(steam_folder, account).is_file())
}

fn last_changed(steam_folder: &Path) -> Option<String> {
    let people = names_in(&steam_folder.join("userdata")).ok()?;
    let is_person = |id: &&String| (1..=10).contains(&id.len()) && !id.starts_with('0') && id.bytes().all(|c| c.is_ascii_digit());
    let changed = |id: String| Some((fs::metadata(config_file(steam_folder, &id)).ok()?.modified().ok()?, id));
    people.iter().filter(is_person).cloned().filter_map(changed).max().map(|(_, id)| id)
}

/// Everyone who has signed in to Steam on this PC. Steam's list also has the names they sign in with, which Aether never takes.
pub fn find_people(steam_folder: &Path) -> Vec<Person> {
    let config = steam_folder.join("config");
    let person = |account_id: String, name: Option<&str>| {
        let picture = config.join("avatarcache").join(format!("{account_id}.png"));
        let name = name.map(|name| name.trim().chars().take(LONGEST_NAME).collect::<String>()).filter(|name| !name.is_empty());
        Person { account_id, name, picture_file: picture.is_file().then_some(picture) }
    };
    let list = read_vdf(&config.join("loginusers.vdf")).ok();
    let known = list.iter().filter_map(|list| list.group("users")).flat_map(Group::groups);
    let mut people: Vec<Person> = known.filter(|(id, _)| folder_name(id).is_some()).map(|(id, about)| person(id.clone(), about.text("personaname"))).collect();
    // The list may be missing or damaged, but whoever is using Steam can still connect.
    if let Some(id) = find_account(steam_folder).and_then(|account| steam_id(&account)).filter(|id| people.iter().all(|person| person.account_id != *id)) {
        people.push(person(id, None));
    }
    people
}

fn config_file(steam_folder: &Path, account: &str) -> PathBuf {
    steam_folder.join("userdata").join(account).join("config").join("localconfig.vdf")
}

/// Anything too large to be a real time or date is damage.
fn whole(app: &Group, name: &str) -> Option<i64> {
    app.whole(name).filter(|number| (0..100_000_000_000).contains(number))
}

/// Steam's own playtime for every game, by app id. The file holds other settings too, and Aether only
/// takes the times. `now` is in milliseconds. Fails if the file is missing or damaged.
pub fn read_playtimes(steam_folder: &Path, account: &str, now: i64) -> Result<HashMap<String, SteamPlaytime>> {
    let file = read_vdf(&config_file(steam_folder, account))?;
    let apps =
        ["userlocalconfigstore", "software", "valve", "steam", "apps"].iter().try_fold(&file, |group, name| group.group(name)).ok_or(Error::Other("Something is missing."))?;
    let times = apps.groups().map(|(id, app)| {
        let minutes = whole(app, "playtime").map(|minutes| minutes as u64);
        let last_played = whole(app, "lastplayed").unwrap_or(0);
        // Steam doesn't clear this number until it next opens, so an old one can be left behind.
        let recent = last_played > now / 1000 - TWO_WEEKS;
        let two_weeks = if recent { whole(app, "playtime2wks").unwrap_or(0) as u64 } else { 0 };
        (id.clone(), SteamPlaytime { minutes, minutes_two_weeks: minutes.map(|_| two_weeks), last_played })
    });
    Ok(times.collect())
}
