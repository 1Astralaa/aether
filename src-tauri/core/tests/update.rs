mod common;

use std::sync::{Arc, Mutex};

use aether_core::database::Database;
use aether_core::settings::Settings;
use aether_core::shared::UpdateStep;
use aether_core::stores::Program;
use aether_core::time::MINUTE;
use aether_core::update::Updates;
use aether_core::{Error, Result};
use common::{Internet, LOST, TestClock, bytes, json, moved, status, too_often};
use serde_json::{Value, json};
use tempfile::TempDir;

const SETUP: &[u8] = b"a made-up setup";
const SHA256: &str = "bb5d8df05c53df2c29494aff250f167a75ae1d6509e59e27c4a52769ec5e432d";
const DOWNLOAD: &str = "https://github.com/1Astralaa/aether/releases/download/v0.16-build.8/Aether-Setup.exe";
const FILE: &str = "https://release-assets.githubusercontent.com/setup?token=1";

fn release() -> Value {
    json!({
        "tag_name": "v0.16-build.8",
        "assets": [{ "name": "Aether-Setup.exe", "browser_download_url": DOWNLOAD, "size": SETUP.len(), "digest": format!("sha256:{SHA256}") }],
    })
}

fn github(release: Value) -> Internet {
    Internet::new(move |url| match url.host_str() {
        Some("api.github.com") => json(release.clone()),
        Some("github.com") => moved(FILE),
        _ => bytes(SETUP),
    })
}

type Started = Arc<Mutex<Vec<(Vec<u8>, Vec<String>)>>>;

struct Pc {
    db: Database,
    folder: TempDir,
    clock: TestClock,
    started: Started,
}

impl Pc {
    fn new() -> Self {
        Self { db: Database::in_memory().unwrap(), folder: tempfile::tempdir().unwrap(), clock: TestClock::at("2026-12-25T12:00:00Z"), started: Arc::default() }
    }

    fn settings(&self) -> Settings {
        Settings::new(self.db.clone())
    }

    /// Opens Aether, as this build.
    fn open(&self, build: u64, internet: &Internet) -> Updates {
        let started = Arc::clone(&self.started);
        let start = move |program: &Program| -> Result<()> {
            started.lock().unwrap().push((std::fs::read(&program.file)?, program.options.clone()));
            Ok(())
        };
        Updates::new(build, internet.gate(&self.db).1, Arc::new(self.settings()), self.folder.path().join("update"), Box::new(start), self.clock.clock())
    }
}

#[test]
fn finds_a_newer_build_downloads_it_and_starts_its_setup() {
    let (pc, internet) = (Pc::new(), github(release()));
    pc.settings().save_update_on_opening(true);
    let updates = pc.open(7, &internet);
    let state = updates.check(false);
    assert_eq!((state.available.as_deref(), state.problem), (Some("v0.16"), None));
    assert!(updates.should_start_now());
    assert!(updates.install());
    assert_eq!(internet.asked(), ["https://api.github.com/repos/1Astralaa/aether/releases/latest", DOWNLOAD, FILE]);
    assert_eq!(*pc.started.lock().unwrap(), [(SETUP.to_vec(), ["/S", "/UPDATE", "/R"].map(String::from).to_vec())]);
    assert_eq!((updates.state().step, updates.state().percent), (UpdateStep::Installing, 100));
    // The new version clears up the setup, and has nothing left to do.
    let updates = pc.open(8, &internet);
    assert!(!pc.folder.path().join("update/Aether-Setup.exe").exists());
    assert_eq!(updates.check(false).available, None);
    assert!(!updates.should_start_now());
}

#[test]
fn an_update_that_didnt_finish_waits_for_the_owner() {
    let (pc, internet) = (Pc::new(), github(release()));
    pc.settings().save_update_on_opening(true);
    let updates = pc.open(7, &internet);
    updates.check(false);
    assert!(updates.install());
    let updates = pc.open(7, &internet);
    let state = updates.check(false);
    assert!(state.problem.unwrap().contains("didn’t finish"));
    assert!(!updates.should_start_now());
    assert!(updates.install());
}

#[test]
fn asks_at_most_every_ten_minutes_and_only_updates_on_opening_if_allowed() {
    let (pc, internet) = (Pc::new(), github(release()));
    let updates = pc.open(7, &internet);
    updates.check(false);
    updates.check(false);
    assert_eq!(internet.count(), 1);
    pc.clock.forward(9 * MINUTE);
    updates.check(false);
    assert_eq!(internet.count(), 1);
    pc.clock.forward(MINUTE);
    updates.check(false);
    assert_eq!(internet.count(), 2);

    pc.clock.forward(2 * MINUTE);
    // Unless the owner says otherwise, it waits for them to press Update.
    assert!(updates.check(true).available.is_some());
    assert_eq!(internet.count(), 3);
    assert!(!updates.should_start_now());
    pc.settings().save_update_on_opening(true);
    let updates = pc.open(7, &internet);
    updates.check(false);
    assert!(updates.should_start_now());

    // A copy made by hand doesn't know what is newer than it.
    internet.forget();
    assert!(!pc.open(0, &internet).check(true).possible);
    assert_eq!(internet.count(), 0);
}

#[test]
fn never_asks_while_offline() {
    let (pc, internet) = (Pc::new(), github(release()));
    let (_, gate) = internet.gate(&pc.db);
    gate.set_online(false);
    let updates = Updates::new(7, gate, Arc::new(pc.settings()), pc.folder.path().into(), Box::new(|_| Ok(())), pc.clock.clock());
    assert_eq!(updates.check(false).problem, None);
    assert!(updates.check(true).problem.unwrap().contains("Offline"));
    assert_eq!(internet.count(), 0);
}

#[test]
fn refuses_a_file_that_is_wrong_or_from_somewhere_else() {
    let try_with = |file: &'static str, body: &'static [u8]| {
        let internet = github(release());
        internet.reply(move |url| match url.host_str() {
            Some("api.github.com") => json(release()),
            Some("github.com") => moved(file),
            _ => bytes(body),
        });
        let pc = Pc::new();
        let updates = pc.open(7, &internet);
        updates.check(false);
        assert!(!updates.install());
        assert!(pc.started.lock().unwrap().is_empty());
        assert_eq!(updates.state().step, UpdateStep::Failed);
        (updates.state().problem.unwrap(), internet.count())
    };
    assert!(try_with(FILE, b"another setup!!").0.contains("didn’t match"));
    assert!(try_with(FILE, b"short").0.contains("didn’t match"));
    for elsewhere in ["https://example.com/setup", "http://release-assets.githubusercontent.com/setup", "https://githubusercontent.com.example/", ""] {
        assert_eq!(try_with(elsewhere, SETUP).1, 2, "{elsewhere}");
    }
}

#[test]
fn says_when_an_antivirus_blocks_the_setup() {
    let problem = |why: Error| {
        let (pc, internet) = (Pc::new(), github(release()));
        let start = move |_: &Program| -> Result<()> { Err(why.clone()) };
        let updates = Updates::new(7, internet.gate(&pc.db).1, Arc::new(pc.settings()), pc.folder.path().join("update"), Box::new(start), pc.clock.clock());
        updates.check(false);
        assert!(!updates.install());
        assert_eq!(updates.state().step, UpdateStep::Failed);
        // Aether doesn't keep trying it by itself.
        pc.settings().save_update_on_opening(true);
        assert!(!pc.open(7, &internet).should_start_now());
        updates.state().problem.unwrap()
    };
    let blocked = problem(Error::Blocked);
    assert!(blocked.contains("blocked the update") && !blocked.contains("Try again"));
    assert!(problem(Error::Missing).contains("Try again"));
}

#[test]
fn ignores_a_release_that_isnt_like_aethers_own() {
    let changed = |change: fn(&mut Value)| {
        let mut release = release();
        change(&mut release);
        let state = Pc::new().open(7, &github(release)).check(true);
        (state.available, state.problem.is_some())
    };
    assert_eq!(changed(|_| {}), (Some("v0.16".to_owned()), false));
    let wrong: [fn(&mut Value); 6] = [
        |release| release["tag_name"] = json!("v0.16"),
        |release| release["assets"] = json!([]),
        |release| release["assets"][0]["name"] = json!("other.exe"),
        |release| release["assets"][0]["browser_download_url"] = json!("https://github.com/someone/else/releases/download/a/Aether-Setup.exe"),
        |release| release["assets"][0]["size"] = json!(1_000_000_000),
        |release| release["assets"][0]["digest"] = Value::Null,
    ];
    for change in wrong {
        assert_eq!(changed(change), (None, true));
    }
}

#[test]
fn says_when_github_doesnt_answer_and_copes_with_no_releases() {
    let pc = Pc::new();
    assert!(pc.open(7, &Internet::new(|_| Err::<_, Error>(LOST))).check(true).problem.unwrap().contains("GitHub"));
    assert!(pc.open(7, &Internet::new(|_| status(500))).check(true).problem.is_some());
    let state = pc.open(7, &Internet::new(|_| status(404))).check(true);
    assert_eq!((state.available, state.problem), (None, None));
}

#[test]
fn pressing_check_again_and_again_asks_once() {
    let (pc, internet) = (Pc::new(), github(release()));
    let updates = pc.open(8, &internet);
    for _ in 0..100 {
        assert!(updates.check(true).checked_at.is_some());
    }
    assert_eq!(internet.count(), 1);
    pc.clock.forward(2 * MINUTE);
    updates.check(true);
    assert_eq!(internet.count(), 2);
    // A lost connection can be tried again straight away.
    internet.reply(|_| Err(LOST));
    pc.clock.forward(2 * MINUTE);
    updates.check(true);
    updates.check(true);
    assert_eq!(internet.count(), 4);
}

#[test]
fn leaves_github_alone_until_it_can_be_asked_again_then_checks_by_itself() {
    let pc = Pc::new();
    let now = pc.clock.clock()();
    let internet = Internet::new(move |_| too_often(Some(now + 25 * MINUTE)));
    let updates = pc.open(7, &internet);
    let state = updates.check(true);
    assert!(state.problem.unwrap().contains("limit"));
    assert_eq!(state.retry_at.as_deref(), Some("2026-12-25T12:25:00.000Z"));
    internet.reply(|_| json(release()));
    pc.clock.forward(24 * MINUTE);
    updates.check(true);
    updates.check(false);
    assert_eq!(internet.count(), 1);
    pc.clock.forward(2 * MINUTE);
    let state = updates.check(false);
    assert_eq!((state.available.as_deref(), state.problem, state.retry_at), (Some("v0.16"), None, None));

    // A wrong time, or none, can't stop it checking for more than an hour.
    for (until, minutes) in [(Some(i64::MAX), 60), (Some(0), 1), (None, 10)] {
        let pc = Pc::new();
        let state = pc.open(7, &Internet::new(move |_| too_often(until))).check(true);
        assert_eq!(aether_core::time::parse(&state.retry_at.unwrap()), Some(now + minutes * MINUTE));
    }
}
