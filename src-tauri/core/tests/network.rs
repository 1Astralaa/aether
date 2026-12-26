mod common;

use std::io::{Read, Write};
use std::net::TcpListener;
use std::path::Path;
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{Duration, Instant};

use aether_core::database::Database;
use aether_core::net::{ActivityLog, NetworkGate, Request, Send};
use common::{Internet, bytes, status};

const ADDRESS: &str = "https://store.example/prices?key=secret";

fn ask(address: &str) -> Request<'_> {
    Request::new(address, "Checked prices", Duration::from_secs(5))
}

fn ok() -> Internet {
    Internet::new(|_| bytes("ok"))
}

#[test]
fn starts_offline_and_refuses_every_request() {
    let internet = ok();
    let activity = Arc::new(ActivityLog::new(Database::in_memory().unwrap()));
    let gate = NetworkGate::sending(Arc::clone(&activity), internet.send()).unwrap();
    assert!(!gate.online());
    assert!(gate.request(ask(ADDRESS)).unwrap_err().to_string().contains("Offline"));
    gate.set_online(true);
    gate.set_online(false);
    assert!(gate.request(ask(ADDRESS)).is_err());
    assert_eq!((internet.count(), activity.list().len()), (0, 0));
}

/// The real connection, to a server on this PC. Its certificate isn't real, so it can only show whether it was reached.
#[test]
fn never_reaches_a_real_server_while_offline_but_does_once_online() {
    let server = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = format!("https://127.0.0.1:{}/", server.local_addr().unwrap().port());
    let visits = Arc::new(AtomicUsize::new(0));
    let seen = Arc::clone(&visits);
    std::thread::spawn(move || {
        for visitor in server.incoming() {
            seen.fetch_add(1, Ordering::SeqCst);
            let _ = visitor.unwrap().read(&mut [0; 16]);
        }
    });
    let gate = NetworkGate::new(Arc::new(ActivityLog::new(Database::in_memory().unwrap()))).unwrap();
    assert!(gate.request(ask(&address)).is_err());
    std::thread::sleep(Duration::from_millis(50));
    assert_eq!(visits.load(Ordering::SeqCst), 0);
    gate.set_online(true);
    assert!(gate.request(ask(&address)).is_err());
    assert!(visits.load(Ordering::SeqCst) > 0);
}

#[test]
fn going_offline_stops_a_request_that_is_waiting_and_closes_it() {
    let server = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = format!("https://127.0.0.1:{}/", server.local_addr().unwrap().port());
    // Takes the start of a connection, then never answers. Gives true once the other end closes.
    let closed = std::thread::spawn(move || {
        let (mut visitor, _) = server.accept().unwrap();
        visitor.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        let _ = visitor.flush();
        let mut buffer = [0; 4096];
        loop {
            match visitor.read(&mut buffer) {
                Ok(0) => return true,
                Ok(_) => {}
                Err(error) => return error.kind() == std::io::ErrorKind::ConnectionReset,
            }
        }
    });
    let activity = Arc::new(ActivityLog::new(Database::in_memory().unwrap()));
    let gate = Arc::new(NetworkGate::new(Arc::clone(&activity)).unwrap());
    gate.set_online(true);
    let waiting = {
        let gate = Arc::clone(&gate);
        std::thread::spawn(move || gate.request(ask(&address)))
    };
    std::thread::sleep(Duration::from_millis(200));
    let start = Instant::now();
    gate.set_online(false);
    assert!(waiting.join().unwrap().unwrap_err().to_string().contains("went Offline"));
    assert!(start.elapsed() < Duration::from_secs(1));
    assert!(closed.join().unwrap());
    assert!(activity.list()[0].failed);
}

#[test]
fn stops_waiting_after_a_while() {
    let never: Send = Arc::new(|_| Box::pin(std::future::pending()));
    let gate = NetworkGate::sending(Arc::new(ActivityLog::new(Database::in_memory().unwrap())), never).unwrap();
    gate.set_online(true);
    assert!(gate.request(Request::new(ADDRESS, "Checked prices", Duration::from_millis(50))).unwrap_err().to_string().contains("too long"));
}

#[test]
fn lists_each_connection_newest_first_without_anything_private_from_the_address() {
    let internet = Internet::new(|url| if url.path() == "/no" { status(500) } else { bytes("ok") });
    let (activity, gate) = internet.gate(&Database::in_memory().unwrap());
    gate.request(ask(ADDRESS)).unwrap();
    gate.request(Request::new("https://api.example/games", "Synced your library", Duration::from_secs(5))).unwrap();
    gate.request(ask("https://api.example:8443/no")).unwrap();
    let list: Vec<_> = activity.list().into_iter().map(|entry| (entry.reason, entry.address, entry.failed)).collect();
    let expected = [("Checked prices", "api.example:8443", true), ("Synced your library", "api.example", false), ("Checked prices", "store.example", false)];
    assert_eq!(list, expected.map(|(reason, address, failed)| (reason.to_owned(), address.to_owned(), failed)));
}

#[test]
fn refuses_addresses_that_arent_secure_and_doesnt_connect_if_it_cant_be_listed() {
    let internet = ok();
    let (activity, gate) = internet.gate(&Database::in_memory().unwrap());
    for bad in ["http://store.example/", "file:///etc/passwd", "nonsense"] {
        assert!(gate.request(ask(bad)).is_err());
    }
    assert!(activity.list().is_empty());
    let (_, gate) = internet.gate(&Database::unavailable());
    assert!(gate.request(ask(ADDRESS)).unwrap_err().to_string().contains("activity list"));
    assert_eq!(internet.count(), 0);
}

#[test]
fn has_no_other_way_out() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let using = |words: &str| -> Vec<_> {
        let words = regex::Regex::new(words).unwrap();
        let folders = [root.join("src"), root.join("../src")];
        let all = folders.iter().filter(|folder| folder.exists()).flat_map(|folder| files(folder));
        all.filter(|file| words.is_match(&std::fs::read_to_string(file).unwrap())).collect()
    };
    let connects = r"\breqwest\b|\bhyper\b|\bureq\b|\bTcpStream\b|\bUdpSocket\b|\bTcpListener\b|std::net\b|tokio::net\b|ToSocketAddrs|WinHttp|WinInet|URLDownload";
    assert_eq!(using(connects), [root.join("src/net/gate.rs")]);
    // The one window that shows a website, which is for buying games on a store's own page.
    assert_eq!(using(r"WebviewUrl::External|WebviewUrl::CustomProtocol|\.navigate\("), [root.join("../src/store_window.rs")]);
}

fn files(folder: &Path) -> Vec<std::path::PathBuf> {
    let entries = std::fs::read_dir(folder).unwrap().map(|entry| entry.unwrap().path());
    entries.flat_map(|path| if path.is_dir() { files(&path) } else { vec![path] }).collect()
}
