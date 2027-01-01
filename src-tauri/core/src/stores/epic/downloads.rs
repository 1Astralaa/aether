//! Epic's launcher has no documented way for another app to follow a download, so this puts two things together:
//!
//!   logs/EpicGamesLauncher_<date>.log   what Epic is doing with each game, and how much it has to download.
//!   the game's own folder               how much of the game has been written there so far.
//!
//! The log also says what came of each look for updates, every 20 to 50 minutes while Epic is open.
//!
//! Both were checked against real files in December 2026. When Epic noted that 39.6% of one game had been downloaded,
//! 40.3% of it was in its folder. An update replaces files that are already there, so its amount isn't known.

use std::collections::{HashMap, VecDeque};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::LazyLock;

use indexmap::IndexMap;
use regex::Regex;

use super::is_id;
use crate::shared::{DownloadStatus, Speed};
use crate::stores::files::{LogTail, is_on_this_pc, names_in};
use crate::time;

/// Epic writes to its log every few seconds while it downloads.
const QUIET_AFTER: i64 = 150_000;
/// Looking through a game's folder takes a moment, so it isn't done every time.
const MEASURE_EVERY: i64 = 4_000;
/// The speed is worked out over this long, so that it doesn't jump about.
const SPEED_OVER: i64 = 30_000;
const SPEED_AFTER: i64 = 8_000;
/// Epic's own working files, inside the game's folder.
const WORKING_FILES: &str = ".egstore";
const DEEPEST: usize = 32;

#[derive(Debug, Clone, Copy, Default, PartialEq)]
enum Step {
    #[default]
    Starting,
    Downloading,
    Finishing,
}

#[derive(Debug, Default)]
struct Progress {
    item: String,
    /// Epic's word for what it is doing with the game, or empty if it hasn't said since it was opened.
    state: String,
    step: Step,
    folder: Option<PathBuf>,
    download_bytes: Option<u64>,
    /// The size of the finished game.
    full_bytes: Option<u64>,
    /// What Epic found in the folder when it carried on after a pause.
    found_bytes: u64,
    measured: Option<(i64, u64)>,
    amounts: VecDeque<(i64, u64)>,
}

#[derive(Debug, PartialEq)]
pub struct Download {
    pub app: String,
    pub item: String,
    pub status: DownloadStatus,
    pub update: bool,
    pub total_bytes: Option<u64>,
    pub done_bytes: Option<u64>,
    pub speed: Option<Speed>,
}

/// A download Epic's log says has finished.
#[derive(Debug, Clone, PartialEq)]
pub struct Finished {
    pub app: String,
    pub item: String,
    pub at: i64,
    pub update: bool,
    pub bytes: Option<u64>,
}

/// What Epic's logs have said so far. It starts a new one each time it opens.
pub struct EpicLog {
    folder: PathBuf,
    log: Option<LogTail>,
    games: IndexMap<String, Progress>,
    /// The game the last lines were about, for lines that don't say.
    latest: Option<String>,
    /// Oldest first.
    finished: Vec<Finished>,
    /// The version Epic last said each game should be updated to, or None if it only said there is one.
    offered: HashMap<String, Option<String>>,
    last_line: i64,
}

fn number(line: &str, name: &str) -> Option<u64> {
    let (_, rest) = line.rsplit_once(&format!(" {name}="))?;
    rest.split_whitespace().next()?.parse().ok()
}

/// A version, which goes on until the next name, because it can have spaces in it. Epic puts some in quotes or in `Some()`.
fn version(line: &str, name: &str) -> Option<String> {
    static NEXT: LazyLock<Regex> = LazyLock::new(|| Regex::new(r" \w+=").unwrap());
    let (_, rest) = line.split_once(&format!(" {name}="))?;
    let said = NEXT.find(rest).map_or(rest, |next| &rest[..next.start()]).trim();
    let said = said.strip_prefix("Some(").and_then(|said| said.strip_suffix(')')).unwrap_or(said).trim_matches('"');
    (!said.is_empty() && said != "None").then(|| said.to_owned())
}

impl EpicLog {
    pub fn new(folder: PathBuf) -> Self {
        Self { folder, log: None, games: IndexMap::new(), latest: None, finished: Vec::new(), offered: HashMap::new(), last_line: 0 }
    }

    fn update(&mut self, now: i64) {
        // Each name has its date in it, so the last is the newest.
        let mut names = names_in(&self.folder).unwrap_or_default();
        names.retain(|name| name.starts_with("EpicGamesLauncher_") && name.ends_with(".log"));
        let Some(newest) = names.pop().map(|name| self.folder.join(name)) else { return };
        if self.log.as_ref().is_none_or(|log| log.file() != newest) {
            let mut current = self.log.take();
            let read_to = current.as_ref().map(|log| log.file().to_owned());
            let today = time::day_start(time::local_day(now));
            let last = names.len().saturating_sub(1);
            for (place, file) in names.iter().map(|name| self.folder.join(name)).collect::<Vec<_>>().into_iter().enumerate() {
                let log = if read_to.as_ref() == Some(&file) {
                    current.take()
                } else {
                    // A download can carry on from the time before, and only that log has its size. Epic may also have
                    // opened several times today, and each of those can have finished something.
                    let is_new = read_to.as_ref().is_none_or(|read| file > *read);
                    let is_from_today = || fs::metadata(&file).and_then(|about| about.modified()).is_ok_and(|at| time::from_system(at) >= today);
                    (is_new && (place == last || is_from_today())).then(|| LogTail::new(file))
                };
                if log.is_some() {
                    self.read_all(log);
                    self.forget_states();
                }
            }
            self.log = Some(LogTail::new(newest));
        }
        let log = self.log.take();
        self.log = self.read_all(log);
    }

    /// Epic says again what each game is doing when it opens.
    fn forget_states(&mut self) {
        for game in self.games.values_mut() {
            game.state.clear();
        }
    }

    fn read_all(&mut self, mut log: Option<LogTail>) -> Option<LogTail> {
        for line in log.iter_mut().flat_map(LogTail::new_lines) {
            self.read(&line);
        }
        log
    }

    fn read(&mut self, line: &str) {
        static KIND: LazyLock<Regex> = LazyLock::new(|| Regex::new(r" category=([A-Za-z.]+)").unwrap());
        static GAME: LazyLock<Regex> = LazyLock::new(|| Regex::new(r" app_id=([^\s:]+):([^\s:]+):([^\s:]+)").unwrap());
        static STATE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r" new_state=(\w+)").unwrap());

        if let Some(at) = line.split_whitespace().next().and_then(time::parse) {
            self.last_line = at;
        }
        if line.contains("::update_check: ") {
            if let Some(found) = GAME.captures_iter(line).last() {
                self.read_check(line, &found[3]);
            }
            return;
        }
        let Some(kind) = KIND.captures(line).and_then(|found| found.get(1)) else { return };
        let kind = kind.as_str();
        if !matches!(
            kind,
            "Library.ProductStateChanged"
                | "Download.InstallPrepared"
                | "Download.UpdatePrepared"
                | "Download.ResumeScanCompleted"
                | "Download.DiskSpaceChecked"
                | "Download.AssemblyStarted"
                | "Download.AssemblyBacklogDraining"
                | "Download.UpdateAssemblyTailStarted"
        ) {
            return;
        }
        // Some lines start with the names of what they are part of, so the last match is the one that counts.
        if let Some(found) = GAME.captures_iter(line).last() {
            let (item, app) = (&found[2], &found[3]);
            if !is_id(item) || !is_id(app) {
                return;
            }
            self.latest = Some(app.to_owned());
            self.games.entry(app.to_owned()).or_default().item = item.to_owned();
        }
        let Some(game) = self.latest.as_ref().and_then(|app| self.games.get_mut(app)) else { return };
        match kind {
            "Library.ProductStateChanged" => {
                let before = std::mem::replace(&mut game.state, STATE.captures(line).map(|found| found[1].to_owned()).unwrap_or_default());
                let step = std::mem::replace(&mut game.step, Step::Starting);
                // It has the newest version now, whatever the last look for updates said.
                if game.state == "CanLaunch" && step == Step::Finishing {
                    self.offered.remove(self.latest.as_deref().unwrap_or_default());
                }
                // A download that was cancelled never gets as far as finishing.
                if game.state == "CanLaunch" && step == Step::Finishing && matches!(before.as_str(), "Installing" | "Updating") {
                    let app = self.latest.clone().unwrap_or_default();
                    self.finished.push(Finished { app, item: game.item.clone(), at: self.last_line, update: before == "Updating", bytes: game.download_bytes });
                }
                if game.state == "Queued" {
                    *game = Progress { item: std::mem::take(&mut game.item), state: std::mem::take(&mut game.state), ..Progress::default() };
                }
            }
            "Download.InstallPrepared" | "Download.UpdatePrepared" => {
                game.step = Step::Downloading;
                game.download_bytes = number(line, "bytes").filter(|size| *size > 0);
            }
            "Download.ResumeScanCompleted" => game.found_bytes = number(line, "bytes").unwrap_or(0),
            // This is how much is still to be written.
            "Download.DiskSpaceChecked" => {
                let found = std::mem::take(&mut game.found_bytes);
                game.full_bytes = number(line, "bytes").and_then(|left| left.checked_add(found)).filter(|size| *size > 0);
            }
            "Download.AssemblyStarted" => {
                game.folder = line.split_once(" install_path=").map(|(_, folder)| folder.trim()).filter(|folder| is_on_this_pc(folder)).map(PathBuf::from);
            }
            _ => game.step = Step::Finishing,
        }
    }

    /// What Epic found when it looked for an update to a game.
    fn read_check(&mut self, line: &str, app: &str) {
        let (installed, available) = (version(line, "installed_version"), version(line, "available_version"));
        if available.as_ref().is_some_and(|available| installed.as_ref().is_some_and(|installed| installed != available)) || line.contains(": Update available") {
            self.offered.insert(app.to_owned(), available);
        } else if line.contains("(no update)") || (available.is_some() && installed == available) {
            self.offered.remove(app);
        }
    }

    /// The games Epic last found an update for, with the version it goes to if Epic said.
    pub fn offered(&mut self, now: i64) -> &HashMap<String, Option<String>> {
        self.update(now);
        &self.offered
    }

    pub fn finished(&mut self, since: i64, now: i64) -> Vec<Finished> {
        self.update(now);
        self.finished.iter().filter(|one| one.at >= since).cloned().collect()
    }

    pub fn downloads(&mut self, now: i64) -> Vec<Download> {
        self.update(now);
        let moving = now - self.last_line < QUIET_AFTER;
        self.games.iter_mut().filter_map(|(app, game)| game.describe(app, moving, now)).collect()
    }
}

impl Progress {
    /// None if Epic isn't downloading or updating this game.
    fn describe(&mut self, app: &str, moving: bool, now: i64) -> Option<Download> {
        let status = match self.state.as_str() {
            "Paused" => DownloadStatus::Paused,
            "Queued" | "Installing" | "Updating" if !moving => DownloadStatus::Stopped,
            "Queued" => DownloadStatus::Waiting,
            "Installing" | "Updating" => match self.step {
                Step::Starting => DownloadStatus::Preparing,
                Step::Downloading => DownloadStatus::Downloading,
                Step::Finishing => DownloadStatus::Installing,
            },
            _ => return None,
        };
        // The files of an update were already there, so Epic's own word for it is the only sign.
        let update = self.state == "Updating";
        let done_bytes = if update { None } else { self.done(now) };
        Some(Download { app: app.to_owned(), item: self.item.clone(), status, update, total_bytes: self.download_bytes, done_bytes, speed: self.speed(status, done_bytes, now) })
    }

    /// The share of the game that is in its folder, as a share of the download.
    fn done(&mut self, now: i64) -> Option<u64> {
        let (folder, full, total) = (self.folder.as_deref()?, self.full_bytes?, self.download_bytes?);
        let recent = self.measured.filter(|(at, _)| (0..MEASURE_EVERY).contains(&(now - at)));
        let (_, written) = *self.measured.insert(recent.unwrap_or_else(|| (now, size_of(folder, DEEPEST))));
        let share = (written as f64 / full as f64).min(1.0);
        Some((share * total as f64).round() as u64)
    }

    fn speed(&mut self, status: DownloadStatus, done: Option<u64>, now: i64) -> Option<Speed> {
        let Some(done) = done.filter(|_| status == DownloadStatus::Downloading) else {
            self.amounts.clear();
            return None;
        };
        if self.amounts.back().is_none_or(|(_, before)| *before != done) {
            self.amounts.push_back((now, done));
        }
        while self.amounts.len() > 1 && now - self.amounts[0].0 > SPEED_OVER {
            self.amounts.pop_front();
        }
        let (from, before) = *self.amounts.front()?;
        let (took, more) = (now - from, done.checked_sub(before)?);
        if took < SPEED_AFTER || more == 0 {
            return None;
        }
        // Bits in each millisecond, then millions of bits in each second.
        Some(Speed { mbps: more as f64 * 8.0 / took as f64 / 1000.0, at: time::iso(now)? })
    }
}

/// How much is in a game's folder. Links are never followed. Anything that can't be read counts as nothing.
fn size_of(folder: &Path, deepest: usize) -> u64 {
    /// Epic writes files above this size bit by bit, and smaller ones all at once.
    const WRITTEN_AT_ONCE: u64 = 1024 * 1024;
    let Some(deeper) = deepest.checked_sub(1) else { return 0 };
    fs::read_dir(folder)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|entry| entry.file_name() != WORKING_FILES)
        .map(|entry| {
            let Ok(about) = entry.metadata() else { return 0 };
            if about.is_dir() {
                return size_of(&entry.path(), deeper);
            }
            if !about.is_file() {
                return 0;
            }
            // In a folder's list, Windows doesn't keep the size of a file that is still being written up to date.
            if (1..WRITTEN_AT_ONCE).contains(&about.len()) {
                return about.len();
            }
            fs::symlink_metadata(entry.path()).map_or(about.len(), |about| about.len())
        })
        .sum()
}

#[cfg(test)]
mod tests {
    use std::fs::OpenOptions;
    use std::io::Write;

    use tempfile::{TempDir, tempdir};

    use super::DownloadStatus::*;
    use super::*;
    use crate::testing::write;

    const LOG: &str = "logs/EpicGamesLauncher_2026-12-10_15-28-59.log";
    const APP: &str = "app_id=space:item1:TestApp";
    const NOW: i64 = 1_797_000_000_000;

    /// Lines as Epic writes them, with made-up names and sizes.
    fn state(old: &str, new: &str) -> String {
        format!("INFO product_state: ProductState transition old_state={old} new_state={new} category=Library.ProductStateChanged {APP}")
    }

    struct Epic {
        dir: TempDir,
        log: EpicLog,
    }

    impl Epic {
        fn new() -> Self {
            let dir = tempdir().unwrap();
            fs::create_dir_all(dir.path().join("logs")).unwrap();
            let log = EpicLog::new(dir.path().join("logs"));
            Self { dir, log }
        }

        fn says_in(&self, log: &str, at: i64, said: &[String]) {
            let lines: String = said.iter().map(|said| format!("{} {said}\r\n", time::iso(at).unwrap())).collect();
            OpenOptions::new().create(true).append(true).open(self.dir.path().join(log)).unwrap().write_all(lines.as_bytes()).unwrap();
        }

        fn says(&self, said: &[String]) {
            self.says_in(LOG, NOW, said);
        }

        /// Everything Epic writes between pressing Install and the first piece arriving.
        fn started() -> Self {
            let epic = Self::new();
            epic.says(&[state("None", "Queued"), state("Some(Queued)", "Installing")]);
            epic.says(&epic.prepared(4000, 0));
            epic
        }

        fn prepared(&self, left: u64, found: u64) -> Vec<String> {
            let mut lines = vec![
                format!("DEBUG disk_space: Needs {left} bytes op_id=1 category=Download.DiskSpaceChecked {APP} bytes={left} free_bytes=99999"),
                format!("INFO install_run: Install prepared category=Download.InstallPrepared {APP} duration_ms=5 chunk_count=9 bytes=2000"),
                format!("INFO assembler: Assembling category=Download.AssemblyStarted file_count=7 install_path={}", self.dir.path().join("My Game").display()),
            ];
            if found > 0 {
                lines.insert(0, format!("INFO check: Resume scan completed category=Download.ResumeScanCompleted {APP} operation_kind=install prefix_count=1 bytes={found} duration_ms=1"));
            }
            lines
        }

        fn writes(&self, name: &str, size: usize) {
            write(self.dir.path(), &format!("My Game/{name}"), vec![0; size]);
        }

        fn at(&mut self, now: i64) -> Option<Download> {
            self.log.downloads(now).pop()
        }

        fn status(&mut self) -> Option<DownloadStatus> {
            self.at(NOW).map(|download| download.status)
        }
    }

    #[test]
    fn works_out_progress_from_the_games_folder_and_leaves_out_epics_working_files() {
        let mut epic = Epic::started();
        epic.writes("a.bin", 600);
        epic.writes("deep/b.bin", 400);
        epic.writes(".egstore/pieces.bin", 900);
        let expected = Download { app: "TestApp".into(), item: "item1".into(), status: Downloading, update: false, total_bytes: Some(2000), done_bytes: Some(500), speed: None };
        assert_eq!(epic.at(NOW), Some(expected));
        // Measured again only after a few seconds, and never more than all of it.
        epic.writes("c.bin", 9000);
        assert_eq!(epic.at(NOW + 1000).unwrap().done_bytes, Some(500));
        assert_eq!(epic.at(NOW + 5000).unwrap().done_bytes, Some(2000));
    }

    #[test]
    fn works_out_a_speed_once_it_has_watched_for_long_enough() {
        let mut epic = Epic::started();
        epic.writes("a.bin", 1000);
        assert_eq!(epic.at(NOW).unwrap().speed, None);
        epic.writes("a.bin", 3000);
        let speed = epic.at(NOW + 10_000).unwrap().speed.unwrap();
        // 1,000 bytes of the download in ten seconds.
        assert!((speed.mbps - 0.0008).abs() < 1e-9, "{}", speed.mbps);
    }

    #[test]
    fn follows_a_download_from_the_queue_to_the_end() {
        let mut epic = Epic::new();
        let mut next = |said: &[String]| {
            epic.says(said);
            epic.status()
        };
        assert_eq!(next(&[state("None", "Queued")]), Some(Waiting));
        assert_eq!(next(&[state("Some(Queued)", "Installing")]), Some(Preparing));
        assert_eq!(next(&[format!("INFO install_run: Install prepared category=Download.InstallPrepared {APP} bytes=2000")]), Some(Downloading));
        assert_eq!(next(&[format!("INFO pause_download{{operation_id=\"1\"}}: {}", state("Some(Installing)", "Paused"))]), Some(Paused));
        assert_eq!(next(&[state("Some(Paused)", "Installing"), format!("INFO install_run: category=Download.InstallPrepared {APP} bytes=2000")]), Some(Downloading));
        assert_eq!(next(&["DEBUG assembler: Download complete category=Download.AssemblyBacklogDraining file_count=5".into()]), Some(Installing));
        assert_eq!(next(&[state("Some(Installing)", "CanLaunch")]), None);
    }

    #[test]
    fn still_knows_the_full_size_after_a_pause() {
        let mut epic = Epic::started();
        epic.writes("a.bin", 1000);
        epic.says(&[state("Some(Installing)", "Paused"), state("Some(Paused)", "Installing")]);
        epic.says(&epic.prepared(3000, 1000));
        assert_eq!(epic.at(NOW).unwrap().done_bytes, Some(500));
    }

    #[test]
    fn shows_an_update_without_guessing_how_much_is_done() {
        let mut epic = Epic::started();
        epic.writes("a.bin", 4000);
        epic.says(&[state("Some(CanLaunch)", "Queued"), state("Some(Queued)", "Updating"), format!("INFO update_run: category=Download.UpdatePrepared {APP} bytes=700")]);
        let download = epic.at(NOW).unwrap();
        assert_eq!((download.status, download.update, download.total_bytes, download.done_bytes), (Downloading, true, Some(700), None));
    }

    #[test]
    fn doesnt_call_it_downloading_once_epic_has_gone_quiet() {
        let mut epic = Epic::started();
        assert_eq!(epic.at(NOW + 200_000).unwrap().status, Stopped);
    }

    #[test]
    fn moves_to_the_new_log_when_epic_opens_again_and_keeps_the_sizes() {
        let mut epic = Epic::started();
        epic.writes("a.bin", 1000);
        assert_eq!(epic.status(), Some(Downloading));
        let newer = "logs/EpicGamesLauncher_2026-12-11_09-00-00.log";
        epic.says_in(newer, NOW, &["INFO lib: Opened category=App.Startup".into()]);
        assert_eq!(epic.status(), None);
        epic.says_in(newer, NOW, &[state("None", "Paused")]);
        let expected = (Some(Paused), Some(500));
        let paused = epic.at(NOW).unwrap();
        assert_eq!((Some(paused.status), paused.done_bytes), expected);
        // The same when Aether only opens now.
        let paused = EpicLog::new(epic.dir.path().join("logs")).downloads(NOW).pop().unwrap();
        assert_eq!((Some(paused.status), paused.done_bytes), expected);
    }

    #[test]
    fn skips_what_it_cant_use() {
        let mut epic = Epic::new();
        assert_eq!(epic.at(NOW), None);
        epic.says(&[
            "INFO: category=Library.ProductStateChanged new_state=Installing app_id=space:../item:TestApp".into(),
            "INFO assembler: category=Download.AssemblyStarted install_path=\\\\server\\games".into(),
            "category=".into(),
            String::new(),
        ]);
        assert_eq!(epic.at(NOW), None);
    }

    #[test]
    fn lists_what_finished_today_from_every_log_epic_wrote() {
        let now = time::now();
        let epic = Epic::new();
        let draining = || "DEBUG assembler: Download complete category=Download.AssemblyBacklogDraining file_count=5".to_owned();
        let prepared = |kind: &str, bytes: u64| format!("INFO run: category=Download.{kind}Prepared {APP} bytes={bytes}");
        let day = "logs/EpicGamesLauncher_2026-12-1";
        let install = [state("None", "Queued"), state("Some(Queued)", "Installing"), prepared("Install", 2000), draining(), state("Some(Installing)", "CanLaunch")];
        epic.says_in(&format!("{day}0.log"), now - 3000, &install);
        // Cancelled, so the old version can still be played.
        epic.says_in(&format!("{day}1.log"), now - 2000, &[state("None", "CanLaunch"), state("Some(CanLaunch)", "Updating"), prepared("Update", 900), state("Some(Updating)", "CanLaunch")]);
        epic.says_in(&format!("{day}2.log"), now - 1000, &[state("None", "CanLaunch")]);
        let finished = |log: &mut EpicLog, since: i64| -> Vec<_> { log.finished(since, now).into_iter().map(|one| (one.at, one.update, one.bytes)).collect() };
        let mut log = epic.log;
        assert_eq!(finished(&mut log, 0), [(now - 3000, false, Some(2000))]);
        assert_eq!(finished(&mut log, now - 2500), []);

        // Epic opened twice more since the last look.
        let epic = Epic { log, ..epic };
        let update = [state("None", "CanLaunch"), state("Some(CanLaunch)", "Updating"), prepared("Update", 700), draining(), state("Some(Updating)", "CanLaunch")];
        epic.says_in(&format!("{day}3.log"), now - 500, &update);
        epic.says_in(&format!("{day}4.log"), now - 100, &[state("None", "CanLaunch")]);
        let mut log = epic.log;
        assert_eq!(finished(&mut log, 0), [(now - 3000, false, Some(2000)), (now - 500, true, Some(700))]);
    }
}
