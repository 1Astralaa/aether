use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Condvar, Mutex};
use std::time::Duration;

use crate::library::{ART, art_parts};
use crate::net::{NetworkGate, Request};
use crate::stores::files::names_in;
use crate::stores::steam::sha1_hex;
use crate::turns::{lock, wait};
use crate::{Error, Result};

const LARGEST: usize = 5 * 1024 * 1024;
const WAIT: Duration = Duration::from_secs(15);
const AT_ONCE: usize = 6;

fn is_picture(bytes: &[u8]) -> bool {
    bytes.starts_with(&[0xff, 0xd8, 0xff]) || bytes.starts_with(&[0x89, 0x50, 0x4e, 0x47]) || bytes.starts_with(b"GIF8") || (bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP"))
}

fn is_saved_name(name: &str) -> bool {
    name.len() == 40 && name.bytes().all(|c| c.is_ascii_hexdigit())
}

/// Store pictures the interface may show. Each is downloaded the first time it is shown, then kept in Aether's own
/// folder, so that looking at the Store never needs the internet.
pub struct Pictures {
    /// The part of the art address that is just for these, such as "shop".
    host: &'static str,
    folder: PathBuf,
    gate: Arc<NetworkGate>,
    /// Every picture that may be shown, by the name it is saved under.
    known: Mutex<HashMap<String, String>>,
    /// The names being downloaded now.
    downloading: Mutex<HashSet<String>>,
    changed: Condvar,
}

impl Pictures {
    pub fn new(host: &'static str, folder: PathBuf, gate: Arc<NetworkGate>) -> Self {
        Self { host, folder, gate, known: Mutex::default(), downloading: Mutex::default(), changed: Condvar::new() }
    }

    /// The address the interface uses for a picture on a store's site.
    pub fn show(&self, address: &str) -> String {
        let name = sha1_hex(address);
        let shown = format!("{ART}{}/{name}", self.host);
        lock(&self.known).insert(name, address.to_owned());
        shown
    }

    /// The file behind an address from `show`. None for anything else.
    pub fn file(&self, address: &str) -> Option<PathBuf> {
        let parts = art_parts(address)?;
        let [host, name] = parts[..] else { return None };
        let picture = lock(&self.known).get(name).filter(|_| host == self.host)?.clone();
        let file = self.folder.join(name);
        if !file.exists() && self.gate.online() {
            self.download_once(name, &picture);
        }
        file.exists().then_some(file)
    }

    /// Waits instead if someone else is already downloading it, or if there are already several going.
    fn download_once(&self, name: &str, address: &str) {
        let mut downloading = lock(&self.downloading);
        let shared = downloading.contains(name);
        while downloading.contains(name) || (!shared && downloading.len() >= AT_ONCE) {
            downloading = wait(&self.changed, downloading);
        }
        if shared || self.folder.join(name).exists() {
            return;
        }
        downloading.insert(name.to_owned());
        drop(downloading);
        // If this fails, the game shows a plain cover instead.
        let _ = self.download(name, address);
        lock(&self.downloading).remove(name);
        self.changed.notify_all();
    }

    fn download(&self, name: &str, address: &str) -> Result<()> {
        let answer = self.gate.request(Request { largest: LARGEST, ..Request::new(address, "Downloaded game pictures", WAIT) })?;
        if !answer.ok() || !is_picture(&answer.body) {
            return Err(Error::Other("That isn’t a picture."));
        }
        fs::create_dir_all(&self.folder)?;
        // Moved into place once it is all there, so half a picture is never shown.
        let part = self.folder.join(format!("{name}.part"));
        fs::write(&part, &answer.body)?;
        Ok(fs::rename(part, self.folder.join(name))?)
    }

    /// Deletes saved pictures that no game uses any more.
    pub fn keep_only<'a>(&self, addresses: impl IntoIterator<Item = &'a String>) {
        let keep: HashSet<String> = addresses.into_iter().map(|address| sha1_hex(address)).collect();
        for name in names_in(&self.folder).unwrap_or_default() {
            if is_saved_name(&name) && !keep.contains(&name) {
                let _ = fs::remove_file(self.folder.join(name));
            }
        }
    }
}
