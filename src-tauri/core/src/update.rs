//! Aether's own updates. GitHub builds a new setup each time the owner merges a change. This finds the newest one,
//! downloads it through the network gate, checks it arrived whole, and starts it.

use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use regex::Regex;
use ring::digest::{SHA256, digest};
use serde_json::Value;
use url::Url;

use crate::net::{NetworkGate, Request};
use crate::settings::Settings;
use crate::shared::{UpdateState, UpdateStep};
use crate::stores::Program;
use crate::time::{Clock, HOUR, MINUTE, iso, stamp};
use crate::turns::lock;
use crate::{Error, Result};

const LATEST: &str = "https://api.github.com/repos/1Astralaa/aether/releases/latest";
/// Only setups from Aether's own page on GitHub.
const DOWNLOADS: &str = "https://github.com/1Astralaa/aether/releases/download/";
/// Where GitHub keeps the files themselves.
const FILES: &str = ".githubusercontent.com";
const SETUP: &str = "Aether-Setup.exe";
/// The setup is about 5 MB.
const LARGEST_SETUP: usize = 64 * 1024 * 1024;
/// GitHub allows 60 requests an hour from one address, so this leaves plenty for anything else on it.
const CHECK_EVERY: i64 = 10 * MINUTE;
/// Pressing "Check for updates" again and again would use up what GitHub allows, so an answer counts as new for this long.
const STILL_NEW: i64 = 2 * MINUTE;

/// Starts the downloaded setup.
pub type Start = Box<dyn Fn(&Program) -> Result<()> + Send + Sync>;

#[derive(Debug, Clone, PartialEq, Eq)]
struct Release {
    build: u64,
    version: String,
    address: String,
    size: usize,
    sha256: String,
}

enum Newest {
    Is(Option<Release>),
    AskedTooOften(Option<i64>),
}

#[derive(Default)]
struct Now {
    checked: Option<i64>,
    /// GitHub was asked too often, and has to be left alone until then.
    retry_at: Option<i64>,
    checked_at: Option<String>,
    newer: Option<Release>,
    step: UpdateStep,
    percent: u8,
    problem: Option<String>,
}

pub struct Updates {
    /// Which build this is. 0 if GitHub didn't make it.
    build: u64,
    gate: Arc<NetworkGate>,
    settings: Arc<Settings>,
    /// Where the setup is kept until it has run.
    folder: PathBuf,
    start: Start,
    clock: Clock,
    now: Arc<Mutex<Now>>,
    /// Held while asking GitHub, so two checks at once only ask it once.
    asking: Mutex<()>,
}

impl Updates {
    pub fn new(build: u64, gate: Arc<NetworkGate>, settings: Arc<Settings>, folder: PathBuf, start: Start, clock: Clock) -> Self {
        // The setup that made this version. If it is still closing, it goes next time.
        let _ = std::fs::remove_file(folder.join(SETUP));
        Self { build, gate, settings, folder, start, clock, now: Arc::default(), asking: Mutex::new(()) }
    }

    pub fn state(&self) -> UpdateState {
        let now = lock(&self.now);
        UpdateState {
            possible: self.build > 0,
            build: self.build,
            on_opening: self.settings.update_on_opening(),
            checked_at: now.checked_at.clone(),
            retry_at: now.retry_at.and_then(iso),
            available: now.newer.as_ref().map(|release| release.version.clone()),
            step: now.step,
            percent: now.percent,
            problem: now.problem.clone(),
        }
    }

    /// Asks GitHub for the newest build. By itself, Aether only does this while Online, and at most every 10 minutes.
    pub fn check(&self, force: bool) -> UpdateState {
        let _one_at_a_time = lock(&self.asking);
        let time = (self.clock)();
        let wanted = {
            let now = lock(&self.now);
            let within = |length| now.checked.is_some_and(|at| (0..length).contains(&(time - at)));
            let must_wait = now.retry_at.is_some_and(|at| (0..=HOUR).contains(&(at - time)));
            // After a problem, such as a lost connection, the owner can try again straight away.
            !must_wait && if force { now.problem.is_some() || !within(STILL_NEW) } else { self.gate.online() && (now.retry_at.is_some() || !within(CHECK_EVERY)) }
        };
        if self.build == 0 || !wanted || self.is_busy() {
            return self.state();
        }
        let answer = self.newest();
        {
            let mut now = lock(&self.now);
            // Counts even if it failed, so Aether doesn't keep asking.
            now.checked = Some(time);
            now.retry_at = None;
            match answer {
                Ok(Newest::AskedTooOften(until)) => {
                    // GitHub's limit starts again every hour, so it is never longer than that.
                    now.retry_at = Some(until.unwrap_or(time + CHECK_EVERY).clamp(time + MINUTE, time + HOUR));
                    now.problem = Some("GitHub only answers so many times an hour, and that limit has been reached.".to_owned());
                }
                Ok(Newest::Is(newest)) => {
                    now.newer = newest.filter(|release| release.build > self.build);
                    now.checked_at = Some(stamp(&self.clock));
                    let unfinished = now.newer.as_ref().is_some_and(|release| self.settings.tried_update() == Some(release.build));
                    now.problem = unfinished.then(|| "The last update didn’t finish.".to_owned());
                }
                Err(_) if !self.gate.online() => now.problem = Some("Aether is Offline, so it can’t check for updates.".to_owned()),
                Err(_) => now.problem = Some("GitHub didn’t answer. Try again later.".to_owned()),
            }
        }
        self.state()
    }

    /// Whether to update before opening. Never tries the same build twice, so an update that fails can't keep Aether shut.
    pub fn should_start_now(&self) -> bool {
        let newer = lock(&self.now).newer.as_ref().map(|release| release.build);
        self.settings.update_on_opening() && newer.is_some() && newer != self.settings.tried_update()
    }

    /// Downloads the update and starts its setup. Aether has to close straight after this gives true.
    pub fn install(&self) -> bool {
        let release = {
            let mut now = lock(&self.now);
            if matches!(now.step, UpdateStep::Downloading | UpdateStep::Installing) {
                return false;
            }
            let Some(release) = now.newer.clone() else { return false };
            (now.step, now.percent, now.problem) = (UpdateStep::Downloading, 0, None);
            release
        };
        let result = self.download(&release).and_then(|setup| {
            lock(&self.now).step = UpdateStep::Installing;
            self.run(&release, setup)
        });
        if let Err(why) = &result {
            let mut now = lock(&self.now);
            now.step = UpdateStep::Failed;
            now.problem = Some(match why {
                Error::Account(words) => words.clone(),
                _ if !self.gate.online() => "Aether went Offline, so the update stopped.".to_owned(),
                _ => "The update couldn’t be downloaded. Check your internet connection, then try again.".to_owned(),
            });
        }
        result.is_ok()
    }

    fn is_busy(&self) -> bool {
        matches!(lock(&self.now).step, UpdateStep::Downloading | UpdateStep::Installing)
    }

    fn newest(&self) -> Result<Newest> {
        let mut request = Request::new(LATEST, "Checked for an update to Aether", Duration::from_secs(10));
        request.headers = vec![("Accept", "application/vnd.github+json".to_owned())];
        let answer = self.gate.request(request)?;
        match answer.status {
            // Nothing has been released yet.
            404 => Ok(Newest::Is(None)),
            403 | 429 => Ok(Newest::AskedTooOften(answer.wait_until)),
            _ if answer.ok() => read_release(&answer.json()?).map(|release| Newest::Is(Some(release))).ok_or(Error::Other("That isn’t one of Aether’s releases.")),
            _ => Err(Error::Other("GitHub refused to answer.")),
        }
    }

    fn download(&self, release: &Release) -> Result<Vec<u8>> {
        const WHY: &str = "Downloaded an update to Aether";
        let mut request = Request::new(&release.address, WHY, Duration::from_secs(30));
        request.may_move = true;
        let place = self.gate.request(request)?.location.ok_or(Error::Other("GitHub didn’t say where the file is."))?;
        let is_githubs = Url::parse(&place).is_ok_and(|url| url.scheme() == "https" && url.host_str().is_some_and(|host| host.ends_with(FILES)));
        if !is_githubs {
            return Err(Error::Other("The file isn’t on GitHub."));
        }
        let mut request = Request::new(&place, WHY, Duration::from_secs(15 * 60));
        request.largest = release.size;
        let (now, size) = (Arc::clone(&self.now), release.size);
        request.progress = Some(Arc::new(move |bytes| lock(&now).percent = u8::try_from(bytes * 100 / size).unwrap_or(100).min(100)));
        let answer = self.gate.request(request)?;
        if !answer.ok() {
            return Err(Error::Other("GitHub refused to give the file."));
        }
        if answer.body.len() != release.size || hex(digest(&SHA256, &answer.body).as_ref()) != release.sha256 {
            return Err(Error::Account("The update didn’t match what GitHub published, so Aether didn’t install it. Try again.".to_owned()));
        }
        Ok(answer.body)
    }

    fn run(&self, release: &Release, setup: Vec<u8>) -> Result<()> {
        // Never suggests allowing the file, because Aether can't tell whether the antivirus is right.
        let cant = |why| {
            let words = match why {
                Error::Blocked => "Windows Security or another antivirus blocked the update, so Aether wasn’t changed. Don’t allow the file unless you’re sure it’s safe.",
                _ => "The update was downloaded, but its setup couldn’t start. Try again.",
            };
            Error::Account(words.to_owned())
        };
        let file = self.folder.join(SETUP);
        std::fs::create_dir_all(&self.folder).and_then(|()| std::fs::write(&file, setup)).map_err(|error| cant(error.into()))?;
        // Without this note, an update that keeps failing would be tried each time Aether opens.
        if !self.settings.save_tried_update(release.build) {
            return Err(cant(Error::Missing));
        }
        // Quietly, over the version that is there, then open Aether again.
        (self.start)(&Program { file, options: ["/S", "/UPDATE", "/R"].map(Into::into).to_vec(), folder: None }).map_err(cant)
    }
}

/// None if anything about it isn't as Aether's own releases are.
fn read_release(release: &Value) -> Option<Release> {
    let tag = Regex::new(r"^(v\d{1,4}\.\d{1,4}(?:\.\d{1,4})?)-build\.(\d{1,9})$").ok()?.captures(release["tag_name"].as_str()?)?;
    let setup = release["assets"].as_array()?.iter().find(|file| file["name"] == SETUP)?;
    let address = setup["browser_download_url"].as_str().filter(|address| address.starts_with(DOWNLOADS))?;
    let size = usize::try_from(setup["size"].as_u64()?).ok().filter(|size| (1..=LARGEST_SETUP).contains(size))?;
    let sha256 = setup["digest"].as_str()?.strip_prefix("sha256:").filter(|hash| hash.len() == 64)?;
    Some(Release { build: tag[2].parse().ok()?, version: tag[1].to_owned(), address: address.to_owned(), size, sha256: sha256.to_lowercase() })
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}
