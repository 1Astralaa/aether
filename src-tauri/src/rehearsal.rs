//! Stands in for GitHub, so that a whole update can be tried without publishing one. It is never in a released Aether.
//! The new setup is the file named by AETHER_REHEARSAL. It also opens a store's window, on the page named by AETHER_REHEARSAL_STORE.

use std::sync::Arc;
use std::time::Duration;

use aether_core::Error;
use aether_core::net::{Answer, Outgoing, Send};
use ring::digest::{SHA256, digest};
use serde_json::json;

const FILE: &str = "https://rehearsal.githubusercontent.com/setup";

/// Shows that a store's window opens on a real Windows PC. Steam's page loads there, but nothing is bought or signed in to.
pub fn open_store(app: &tauri::AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    match std::env::var("AETHER_REHEARSAL_STORE") {
        Ok(page) => crate::store_window::open(app, aether_core::shared::StoreId::Steam, &page.parse()?),
        Err(_) => Ok(()),
    }
}

pub fn github() -> Send {
    let setup = Arc::new(std::env::var_os("AETHER_REHEARSAL").and_then(|file| std::fs::read(file).ok()).unwrap_or_default());
    Arc::new(move |Outgoing { url, progress, .. }| {
        let setup = Arc::clone(&setup);
        Box::pin(async move {
            let answer = |status, body, location| Ok(Answer { status, body, location, wait_until: None });
            match url.host_str() {
                Some("api.github.com") => {
                    let hash: String = digest(&SHA256, &setup).as_ref().iter().map(|byte| format!("{byte:02x}")).collect();
                    let release = json!({
                        "tag_name": "v9.9-build.999999999",
                        "assets": [{
                            "name": "Aether-Setup.exe",
                            "browser_download_url": "https://github.com/1Astralaa/aether/releases/download/rehearsal/Aether-Setup.exe",
                            "size": setup.len(),
                            "digest": format!("sha256:{hash}"),
                        }],
                    });
                    answer(200, release.to_string().into_bytes(), None)
                }
                Some("github.com") => answer(302, Vec::new(), Some(FILE.to_owned())),
                Some("rehearsal.githubusercontent.com") => {
                    for part in 1..=20 {
                        std::thread::sleep(Duration::from_millis(100));
                        if let Some(progress) = &progress {
                            progress(setup.len() * part / 20);
                        }
                    }
                    answer(200, setup.to_vec(), None)
                }
                _ => Err(Error::Other("A rehearsal has no internet.")),
            }
        })
    })
}
