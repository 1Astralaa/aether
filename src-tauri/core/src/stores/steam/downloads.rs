//! Steam has no documented way for another app to follow a download, so this puts three of its own files together:
//!
//!   appmanifest_<app>.acf                          the sizes. Steam doesn't keep the amount done up to date here while it downloads.
//!   logs/content_log.txt                           what Steam is doing, how many pieces each part has, and the speed once a minute.
//!   steamapps/downloading/state_<app>_<part>.patch one record for each finished piece.
//!
//! The first two were checked against real files in December 2026. The third comes from someone else's measurements
//! (github.com/PatrykGolebiowski/elgato-superior-steam/pull/31), so anything unexpected in it means "not known".

use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::LazyLock;

use chrono::{Local, TimeZone};
use regex::Regex;

use super::vdf::Group;
use crate::shared::{DownloadStatus, Speed};
use crate::time;

const LONGEST_READ: u64 = 8 * 1024 * 1024;
const STATE_MARK: &[u8; 4] = b"MO42";
const STATE_HEADER: u64 = 24;
const STATE_RECORD: u64 = 24;
/// Steam writes to its log at least once a minute while it downloads.
const QUIET_AFTER: i64 = 150_000;

const INSTALLED: i64 = 4;
const RUNNING: i64 = 256;
const PAUSED: i64 = 512;
const STARTED: i64 = 1024;
const UNINSTALLING: i64 = 2048;

type Words = HashSet<String>;

fn words(list: &str) -> Words {
    list.split(',').map(|word| word.trim().to_lowercase()).collect()
}

/// Follows the end of Steam's log, reading only what was added since last time.
#[derive(Default)]
pub struct SteamLog {
    file: PathBuf,
    states: HashMap<String, Words>,
    doing: HashMap<String, Words>,
    /// How many pieces a part has, by part and version.
    pieces: HashMap<String, u64>,
    speed: Option<(f64, i64)>,
    last_line: i64,
    position: u64,
    started: bool,
    unfinished: String,
}

impl SteamLog {
    pub fn new(file: PathBuf) -> Self {
        Self { file, ..Self::default() }
    }

    /// Keeps what it knew if the log is missing or can't be read. Without it, the sizes still show.
    pub fn update(&mut self) {
        let _ = self.read_more();
    }

    fn read_more(&mut self) -> std::io::Result<()> {
        let mut file = File::open(&self.file)?;
        let size = file.metadata()?.len();
        // Steam starts a new log when the old one is full.
        if !self.started || size < self.position {
            self.position = size.saturating_sub(LONGEST_READ);
            self.unfinished.clear();
            self.started = true;
        }
        file.seek(SeekFrom::Start(self.position))?;
        let mut bytes = Vec::new();
        self.position += file.take(LONGEST_READ).read_to_end(&mut bytes)? as u64;
        let text = std::mem::take(&mut self.unfinished) + &String::from_utf8_lossy(&bytes);
        let (lines, rest) = text.rsplit_once('\n').unwrap_or(("", &text));
        for line in lines.lines() {
            self.read(line);
        }
        self.unfinished = rest.to_owned();
        Ok(())
    }

    fn read(&mut self, line: &str) {
        static LINE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^\[(\d+)-(\d+)-(\d+) (\d+):(\d+):(\d+)\] (.*?)\s*$").unwrap());
        static STATE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^AppID (\d+) state changed : ([^(]*)").unwrap());
        static DOING: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^AppID (\d+) (?:App )?update changed : (.*)$").unwrap());
        static PIECES: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^Downloading (\d+) chunks for depot (\d+) \((\d+)\)").unwrap());
        static SPEED: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^Current download rate: (\d+)[.,](\d+) Mbps").unwrap());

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
        } else if let Some(found) = SPEED.captures(said) {
            self.speed = format!("{}.{}", &found[1], &found[2]).parse().ok().map(|mbps| (mbps, at));
        }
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

/// None when Steam isn't downloading or updating this app, or has only noticed that an update exists.
pub fn read_download(app: &Group, store_id: &str, steamapps: &Path, log: &SteamLog, now: i64) -> Option<Download> {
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
