//! Steam keeps two files per game in appcache/stats. One lists every achievement, the same for everybody.
//! The other holds what this person has done. Neither format is documented: this was worked out from real
//! files in December 2026.
//!
//!   list         <app id> > stats > <number> > bits > <bit> > name, display and progress
//!                Other entries in stats are counters, such as enemies defeated, that progress can point to.
//!   this person  cache > <number> > data: one bit for each achievement, or the value of a counter
//!                cache > <number> > achievementtimes > <bit>: when it was unlocked

use std::collections::HashMap;
use std::fs::{self, DirEntry};
use std::path::{Path, PathBuf};

use sha1::{Digest, Sha1};

use super::binary::parse_binary;
use super::vdf::{Entry, Group};
use crate::shared::{Achievement, Progress};
use crate::stores::AchievementRecord;
use crate::stores::files::read_bytes;
use crate::{Error, Result, time};

const MAX_FILE_SIZE: u64 = 16 * 1024 * 1024;

fn is_picture(name: &str) -> bool {
    let Some((hash, kind)) = name.split_once('.') else { return false };
    hash.len() == 40 && hash.bytes().all(|c| matches!(c, b'0'..=b'9' | b'a'..=b'f')) && matches!(kind, "jpg" | "png")
}

pub fn sha1_hex(text: &str) -> String {
    Sha1::digest(text).iter().map(|byte| format!("{byte:02x}")).collect()
}

/// None if Steam hasn't saved a list for this game. Fails if a file is damaged.
pub fn read_achievements(steam_folder: &Path, account: Option<&str>, app_id: &str, rarity: &HashMap<String, f64>) -> Result<Option<Vec<Achievement>>> {
    let folder = steam_folder.join("appcache").join("stats");
    // Steam makes each file once there is something to put in it.
    let read = |name: String| match read_bytes(&folder.join(name), MAX_FILE_SIZE) {
        Err(Error::Missing) => Ok(None),
        file => parse_binary(&file?).map(Some),
    };
    let Some(list) = read(format!("UserGameStatsSchema_{app_id}.bin"))? else { return Ok(None) };
    let done = match account {
        Some(account) => read(format!("UserGameStats_{account}_{app_id}.bin"))?,
        None => None,
    };
    list_achievements(&list, &done.unwrap_or_default(), app_id, rarity).map(Some)
}

/// Every file of what someone has unlocked, for any account and game.
pub fn find_records(steam_folder: &Path) -> Vec<AchievementRecord> {
    let is_number = |id: &str| (1..=10).contains(&id.len()) && id.bytes().all(|c| c.is_ascii_digit());
    let record = |entry: DirEntry| {
        let name = entry.file_name().into_string().ok()?;
        let (account, app_id) = name.strip_prefix("UserGameStats_")?.strip_suffix(".bin")?.split_once('_')?;
        if !is_number(account) || !is_number(app_id) {
            return None;
        }
        Some(AchievementRecord { file: entry.path(), store_id: app_id.to_owned(), changed: time::from_system(entry.metadata().ok()?.modified().ok()?) })
    };
    let entries = fs::read_dir(steam_folder.join("appcache").join("stats"));
    entries.into_iter().flatten().filter_map(|entry| record(entry.ok()?)).collect()
}

/// Text can be the same for everyone, or have a version for each language.
fn words(display: &Group, name: &str) -> String {
    match display.0.get(name) {
        Some(Entry::Text(text)) => text.clone(),
        Some(Entry::Group(languages)) => languages.text("english").unwrap_or_default().to_owned(),
        None => String::new(),
    }
}

/// Some counters hold a decimal number, which Steam stores as the whole number with the same four bytes.
fn counter_value(counter: &Group, entry: Option<&Group>) -> Option<f64> {
    let Some(saved) = entry.filter(|entry| entry.text("data").is_some()) else {
        return counter.number("default").or(Some(0.0));
    };
    let decimal = counter.text("type").is_some_and(|kind| matches!(kind.to_lowercase().as_str(), "float" | "avgrate" | "2" | "3"));
    if decimal { Some(f64::from(f32::from_bits(saved.whole("data")? as u32))) } else { saved.number("data") }
}

fn list_achievements(list: &Group, saved: &Group, app_id: &str, rarity: &HashMap<String, f64>) -> Result<Vec<Achievement>> {
    let app = list.group(app_id).ok_or(Error::Other("Something is missing."))?;
    let nothing = Group::default();
    let stats = app.group("stats").unwrap_or(&nothing);
    let cache = saved.group("cache").unwrap_or(&nothing);

    let counters: HashMap<String, f64> = stats
        .groups()
        .filter(|(_, stat)| !stat.0.contains_key("bits"))
        .filter_map(|(number, stat)| Some((stat.text("name")?.to_lowercase(), counter_value(stat, cache.group(number))?)))
        .collect();

    let mut found = Vec::new();
    for (number, stat) in stats.groups() {
        let Some(bits) = stat.group("bits") else { continue };
        let entry = cache.group(number).unwrap_or(&nothing);
        let unlocked_bits = entry.whole("data").unwrap_or(0) as u32;
        let times = entry.group("achievementtimes").unwrap_or(&nothing);
        for (bit, details) in bits.groups() {
            let (Some(id), Some(display)) = (details.text("name").filter(|id| !id.is_empty()), details.group("display")) else { continue };
            let Some(place) = bit.parse::<u32>().ok().filter(|place| *place < 32) else { continue };
            let unlocked = (unlocked_bits >> place) & 1 == 1;
            let picture = display.text(if unlocked { "icon" } else { "icon_gray" }).filter(|name| is_picture(name));
            found.push(Achievement {
                id: id.to_owned(),
                name: Some(words(display, "name")).filter(|name| !name.is_empty()).unwrap_or_else(|| id.to_owned()),
                description: words(display, "desc"),
                hidden: display.text("hidden") == Some("1"),
                unlocked,
                unlocked_at: times.whole(bit).filter(|seconds| unlocked && *seconds > 0).and_then(|seconds| time::iso(seconds * 1000)),
                progress: if unlocked { None } else { progress_of(details, &counters) },
                rarity: rarity.get(id).copied(),
                picture: picture.map(str::to_owned),
            });
        }
    }
    Ok(found)
}

fn progress_of(details: &Group, counters: &HashMap<String, f64>) -> Option<Progress> {
    let progress = details.group("progress")?;
    let value = progress.group("value").filter(|value| value.text("operation") == Some("statvalue"))?;
    // "0 of 1" says no more than "locked".
    let total = progress.number("max_val").filter(|total| *total > 1.0)?;
    let done = counters.get(&value.text("operand1")?.to_lowercase()).filter(|done| done.is_finite())?;
    Some(Progress { done: done.clamp(0.0, total), total })
}

/// Steam names each saved picture after a hash of the name in the list.
pub fn picture_file(steam_folder: &Path, app_id: &str, picture: &str) -> Option<PathBuf> {
    is_picture(picture).then(|| steam_folder.join("appcache").join("achievementscache").join(app_id).join(sha1_hex(picture)))
}
