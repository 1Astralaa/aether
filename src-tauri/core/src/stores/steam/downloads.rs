//! Steam has no documented way for another app to follow a download, so this puts several things together:
//!
//!   appmanifest_<app>.acf                          the sizes. Steam doesn't keep the amount done up to date here while it downloads.
//!   logs/content_log.txt                           what Steam is doing, how many pieces each part has, and the speed once a minute.
//!   steamapps/downloading/state_<app>_<part>.patch one record for each finished piece.
//!   how much steam.exe has written                 Windows counts this for every program.
//!
//! The first two were checked against real files in December 2026. The third comes from someone else's measurements
//! (github.com/PatrykGolebiowski/elgato-superior-steam/pull/31), so anything unexpected in it means "not known".
//! On the owner's PC it wasn't enough by itself, which is why the last is there too. File sizes are no help, because Steam
//! makes every file full size before it starts.

use std::collections::{HashMap, HashSet, VecDeque};
use std::fs::File;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::LazyLock;

use chrono::{Local, TimeZone};
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::json;

use super::vdf::Group;
use crate::database::Database;
use crate::programs::Written;
use crate::settings;
use crate::shared::{DownloadStatus, Speed};
use crate::stores::files::LogTail;
use crate::time;

const STATE_MARK: &[u8; 4] = b"MO42";
const STATE_HEADER: u64 = 24;
const STATE_RECORD: u64 = 24;
/// Steam writes to its log at least once a minute while it downloads.
const QUIET_AFTER: i64 = 150_000;

const UPDATE_REQUIRED: i64 = 2;
const INSTALLED: i64 = 4;
const RUNNING: i64 = 256;
const PAUSED: i64 = 512;
const STARTED: i64 = 1024;
const UNINSTALLING: i64 = 2048;

type Words = HashSet<String>;

fn words(list: &str) -> Words {
    list.split(',').map(|word| word.trim().to_lowercase()).collect()
}

/// Where a download began or carried on from.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
struct Start {
    at: i64,
    /// How much of the finished files was already in place, and how large they are.
    staged: u64,
    full: u64,
}

/// What Steam's log has said so far.
#[derive(Default)]
pub struct SteamLog {
    log: LogTail,
    states: HashMap<String, Words>,
    doing: HashMap<String, Words>,
    /// How many pieces a part has, by part and version.
    pieces: HashMap<String, u64>,
    /// Only downloads where every file comes from the internet. The rest also copy from files that are already there.
    starts: HashMap<String, Start>,
    /// How much each download that is under way has to fetch, and whether the game was already installed.
    sizes: HashMap<String, (u64, bool)>,
    /// The folder each game was last put in, which has a name even once Steam's record of the game is gone.
    folders: HashMap<String, String>,
    /// Oldest first.
    finished: Vec<Finished>,
    speed: Option<(f64, i64)>,
    last_line: i64,
}

/// A download Steam's log says has finished.
#[derive(Debug, Clone, PartialEq)]
pub struct Finished {
    pub app: String,
    pub at: i64,
    pub update: bool,
    pub bytes: u64,
    pub folder: Option<String>,
}

impl SteamLog {
    pub fn new(file: PathBuf) -> Self {
        Self { log: LogTail::new(file), ..Self::default() }
    }

    pub fn finished(&self, since: i64) -> impl Iterator<Item = &Finished> {
        self.finished.iter().filter(move |one| one.at >= since)
    }

    /// Keeps what it knew if the log is missing or can't be read. Without it, the sizes still show.
    pub fn update(&mut self) {
        for line in self.log.new_lines() {
            self.read(&line);
        }
    }

    fn read(&mut self, line: &str) {
        static LINE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^\[(\d+)-(\d+)-(\d+) (\d+):(\d+):(\d+)\] (.*?)\s*$").unwrap());
        static STATE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^AppID (\d+) state changed : ([^(]*)").unwrap());
        static DOING: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^AppID (\d+) (?:App )?update changed : (.*)$").unwrap());
        static PIECES: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^Downloading (\d+) chunks for depot (\d+) \((\d+)\)").unwrap());
        static SPEED: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^Current download rate: (\d+)[.,](\d+) Mbps").unwrap());
        // Written a few seconds in, long before the first of the lines above.
        static EARLY_SPEED: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^\w+ target number of download connections to \d+ \(rate was [\d.,]+, now (\d+)[.,](\d+)\)").unwrap());
        static START: LazyLock<Regex> =
            LazyLock::new(|| Regex::new(r"^AppID (\d+) update started : download \d+/(\d+), store \d+/\d+, reuse \d+/(\d+), delta \d+/(\d+), stage (\d+)/(\d+)").unwrap());

        static FOLDER: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"^AppID (\d+) starting commit from ".*" to ".*[\\/]common[\\/]([^"\\/]+)""#).unwrap());
        static FINISHED: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^AppID (\d+) finished update, ").unwrap());
        static ENDED: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^AppID (\d+) scheduler finished : ").unwrap());

        let Some(parts) = LINE.captures(line) else { return };
        let number = |i: usize| parts[i].parse::<u32>().unwrap_or(u32::MAX);
        let year = i32::try_from(number(1)).unwrap_or(0);
        let Some(at) = Local.with_ymd_and_hms(year, number(2), number(3), number(4), number(5), number(6)).earliest().map(|at| at.timestamp_millis()) else { return };
        let said = &parts[7];
        self.last_line = at;
        if let Some(found) = STATE.captures(said) {
            self.states.insert(found[1].into(), words(&found[2]));
        } else if let Some(found) = DOING.captures(said) {
            self.doing.insert(found[1].into(), words(&found[2]));
        } else if let Some(found) = PIECES.captures(said) {
            // After a pause Steam may count only what is left, so the largest count is the whole part.
            let known = self.pieces.entry(format!("{}:{}", &found[2], &found[3])).or_default();
            *known = found[1].parse().unwrap_or(0).max(*known);
        } else if let Some(found) = START.captures(said) {
            let number = |i: usize| found[i].parse::<u64>().ok();
            let installed = self.states.get(&found[1]).is_some_and(|state| state.contains("fully installed"));
            self.sizes.insert(found[1].into(), (number(2).unwrap_or(0), installed));
            match (number(3), number(4), number(5), number(6)) {
                (Some(0), Some(0), Some(staged), Some(full)) if full > 0 => self.starts.insert(found[1].into(), Start { at, staged, full }),
                _ => self.starts.remove(&found[1]),
            };
        } else if let Some(found) = FOLDER.captures(said) {
            self.folders.insert(found[1].into(), found[2].into());
        } else if let Some(found) = FINISHED.captures(said) {
            // Steam also says this after only tidying up files, when it had nothing to download.
            if let Some((bytes, update)) = self.sizes.remove(&found[1]).filter(|(bytes, _)| *bytes > 0) {
                self.finished.push(Finished { app: found[1].into(), at, update, bytes, folder: self.folders.get(&found[1]).cloned() });
            }
        } else if let Some(found) = ENDED.captures(said) {
            // Paused, cancelled, or something from the Workshop. Carrying on writes the size again.
            self.sizes.remove(&found[1]);
        } else if let Some(found) = SPEED.captures(said).or_else(|| EARLY_SPEED.captures(said)) {
            self.speed = format!("{}.{}", &found[1], &found[2]).parse().ok().map(|mbps| (mbps, at));
        }
    }
}

/// How close to the start of a download the first count has to be.
const COUNT_WITHIN: i64 = 10_000;
/// The name these counts are saved under.
const SAVED: &str = "steam_writes";

/// How much Steam has written, compared with when each download started.
#[derive(Default)]
pub struct Writes {
    /// The last few counts, because a download is only noticed after it has started.
    counts: VecDeque<(i64, Written)>,
    /// The count when each download started, or None if Aether wasn't watching then.
    before: HashMap<String, (Start, Option<Written>)>,
}

impl Writes {
    /// Carries on from before Aether last closed. A download that started again since then doesn't match, so it isn't used.
    pub fn saved(db: &Database) -> Self {
        Self { before: serde_json::from_value(settings::read(db, SAVED)).unwrap_or_default(), ..Self::default() }
    }

    /// Only what is still of use: the downloads Steam's log mentions, if Aether saw them start.
    pub fn save(&self, db: &Database, log: &SteamLog) {
        let known: HashMap<_, _> = self.before.iter().filter(|(app, (_, count))| count.is_some() && log.starts.contains_key(*app)).collect();
        settings::save(db, SAVED, &json!(known));
    }

    /// Call this after the log's `update`, so that a new download is compared with a count from before it.
    /// True if there is a new one to save.
    pub fn update(&mut self, count: Option<Written>, log: &SteamLog, now: i64) -> bool {
        match count {
            Some(count) => self.counts.push_back((now, count)),
            None => self.counts.clear(),
        }
        while self.counts.front().is_some_and(|(at, _)| now - at > 2 * COUNT_WITHIN) {
            self.counts.pop_front();
        }
        let mut is_new = false;
        for (app, start) in &log.starts {
            if self.before.get(app).is_some_and(|(known, _)| known == start) {
                continue;
            }
            let near = |at: i64| (at - start.at).abs() <= COUNT_WITHIN;
            let earlier = self.counts.iter().rev().find(|(at, _)| *at <= start.at && near(*at));
            let count = earlier.or_else(|| self.counts.iter().find(|(at, _)| *at > start.at && near(*at))).map(|(_, count)| *count);
            is_new |= count.is_some();
            self.before.insert(app.clone(), (*start, count));
        }
        is_new
    }

    /// How much of a download is in place, from 0 to 1. Steam writes little else while it downloads.
    fn share(&self, app: &str, log: &SteamLog) -> Option<f64> {
        // An older count says nothing about a download that has started again since.
        let (start, before) = self.before.get(app).filter(|(start, _)| log.starts.get(app) == Some(start))?;
        let (before, (_, latest)) = ((*before)?, self.counts.back()?);
        let more = latest.bytes.checked_sub(before.bytes).filter(|_| (latest.process, latest.started) == (before.process, before.started))?;
        Some(((start.staged as f64 + more as f64) / start.full as f64).min(1.0))
    }
}

fn bytes_in(app: &Group, name: &str) -> Option<u64> {
    app.whole(name).filter(|size| *size > 0).map(|size| size as u64)
}

/// How much of a download is finished, from 0 to 1, or None if Steam's files don't say. Then when a piece last finished.
fn share_done(app: &Group, store_id: &str, steamapps: &Path, log: &SteamLog) -> (Option<f64>, i64) {
    let (mut total, mut done, mut changed, mut known) = (0.0, 0.0, 0, false);
    for (part, about) in app.group("stageddepots").into_iter().flat_map(Group::groups) {
        if !part.bytes().all(|c| c.is_ascii_digit()) {
            continue;
        }
        let Some(size) = bytes_in(about, "size") else { continue };
        total += size as f64;
        let Some((count, at)) = finished_pieces(&steamapps.join("downloading").join(format!("state_{store_id}_{part}.patch"))) else { continue };
        known = true;
        changed = changed.max(at);
        if count == 0 {
            continue;
        }
        match log.pieces.get(&format!("{part}:{}", about.text("manifest").unwrap_or_default())) {
            Some(pieces) if count <= *pieces => done += size as f64 * (count as f64 / *pieces as f64),
            _ => return (None, changed),
        }
    }
    (known.then(|| done / total), changed)
}

fn finished_pieces(file: &Path) -> Option<(u64, i64)> {
    let mut file = File::open(file).ok()?;
    let about = file.metadata().ok()?;
    let mut mark = [0; 4];
    file.read_exact(&mut mark).ok()?;
    let records = about.len().checked_sub(STATE_HEADER)?;
    (&mark == STATE_MARK).then_some((records / STATE_RECORD, time::from_system(about.modified().ok()?)))
}

#[derive(Debug, Clone, PartialEq)]
pub struct Download {
    pub status: DownloadStatus,
    pub update: bool,
    pub total_bytes: Option<u64>,
    pub done_bytes: Option<u64>,
    pub estimated: bool,
    pub speed: Option<Speed>,
}

/// Whether an installed app has an update that Steam hasn't finished, or hasn't started. Steam can leave one until the game is
/// next played.
pub fn needs_update(app: &Group, store_id: &str, log: &SteamLog) -> bool {
    let flags = app.whole("stateflags").unwrap_or(0);
    let said = log.states.get(store_id);
    let is = |word: &str, flag: i64| said.map_or(flags & flag != 0, |said| said.contains(word));
    is("update required", UPDATE_REQUIRED) && is("fully installed", INSTALLED) && !is("uninstalling", UNINSTALLING)
}

/// None when Steam isn't downloading or updating this app, or has only noticed that an update exists.
pub fn read_download(app: &Group, store_id: &str, steamapps: &Path, log: &SteamLog, writes: &Writes, now: i64) -> Option<Download> {
    let flags = app.whole("stateflags").unwrap_or(0);
    let said = log.states.get(store_id);
    let has = |word: &str| said.is_some_and(|said| said.contains(word));
    let is = |word: &str, flag: i64| if said.is_some() { has(word) } else { flags & flag != 0 };
    let installed = is("fully installed", INSTALLED);
    let running = is("update running", RUNNING);
    let paused = is("update paused", PAUSED);
    let queued = has("update queued");
    if is("uninstalling", UNINSTALLING) || has("uninstalled") {
        return None;
    }
    if installed && !running && !is("update started", STARTED) && !paused && !(queued && has("update required")) {
        return None;
    }

    let (share, changed) = share_done(app, store_id, steamapps, log);
    // Both only ever go up, and either can be behind.
    let share = [share, writes.share(store_id, log)].into_iter().flatten().reduce(f64::max);
    let moving = now - log.last_line.max(changed) < QUIET_AFTER;
    let status = if running && moving {
        let doing = |word: &str| log.doing.get(store_id).is_some_and(|doing| doing.contains(word));
        if doing("downloading") {
            DownloadStatus::Downloading
        } else if doing("committing") || doing("staging") {
            DownloadStatus::Installing
        } else {
            DownloadStatus::Preparing
        }
    } else if paused {
        DownloadStatus::Paused
    } else if queued && moving {
        DownloadStatus::Waiting
    } else {
        DownloadStatus::Stopped
    };

    let total_bytes = bytes_in(app, "bytestodownload");
    let written = bytes_in(app, "bytesdownloaded");
    let worked = share.zip(total_bytes).map(|(share, total)| ((share * total as f64).round() as u64).min(total));
    // Steam's own number is only up to date once it has stopped.
    let estimated = worked.is_some() && (running || written.is_none());
    let done_bytes = if estimated { worked } else { written };
    let fresh = log.speed.filter(|(mbps, at)| status == DownloadStatus::Downloading && now - at < QUIET_AFTER && *mbps > 0.0);
    Some(Download {
        status,
        update: installed,
        total_bytes,
        done_bytes: done_bytes.zip(total_bytes).map(|(done, total)| done.min(total)),
        estimated,
        speed: fresh.and_then(|(mbps, at)| Some(Speed { mbps, at: time::iso(at)? })),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn starts(log: &mut SteamLog, at: i64, staged: u64) {
        let at = Local.timestamp_opt(at, 0).unwrap().format("%Y-%m-%d %H:%M:%S");
        log.read(&format!("[{at}] AppID 61 update started : download 0/50, store 0/0, reuse 0/0, delta 0/0, stage {staged}/1000 "));
    }

    #[test]
    fn counts_from_just_before_a_download_starts_and_again_after_a_pause() {
        let (mut log, mut writes) = (SteamLog::default(), Writes::default());
        let mut look = |log: &SteamLog, second: i64, bytes: u64| {
            writes.update(Some(Written { process: 7, started: 1, bytes }), log, second * 1000);
            writes.share("61", log)
        };
        const START: i64 = 1_797_000_000;
        assert_eq!(look(&log, START - 3, 40), None);
        assert_eq!(look(&log, START - 1, 100), None);
        starts(&mut log, START, 0);
        assert_eq!(look(&log, START + 1, 150), Some(0.05));
        assert_eq!(look(&log, START + 300, 400), Some(0.3));
        // Steam wrote something else while it was paused.
        assert_eq!(look(&log, START + 599, 5000), Some(1.0));
        starts(&mut log, START + 600, 300);
        assert_eq!(look(&log, START + 601, 5100), Some(0.4));
    }

    #[test]
    fn doesnt_know_how_much_was_written_before_aether_opened() {
        let (mut log, mut writes) = (SteamLog::default(), Writes::default());
        starts(&mut log, 1_797_000_000, 0);
        for second in [60, 62] {
            writes.update(Some(Written { process: 7, started: 1, bytes: 900 }), &log, (1_797_000_000 + second) * 1000);
            assert_eq!(writes.share("61", &log), None);
        }
    }
}
