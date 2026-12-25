use std::future::Future;
use std::pin::Pin;
use std::sync::{Arc, Mutex, mpsc};
use std::time::Duration;

use tokio::runtime::{Builder, Runtime};
use tokio::sync::watch;
use url::Url;

use super::ActivityLog;
use crate::turns::lock;
use crate::{Error, Result};

/// More than any store's real answer.
const LARGEST_ANSWER: usize = 32 * 1024 * 1024;
const WENT_OFFLINE: Error = Error::Other("Aether went Offline, so this was stopped.");

/// What to ask for.
pub struct Request<'a> {
    pub address: &'a str,
    /// Shown to the owner in the activity list, such as "Checked prices".
    pub reason: &'a str,
    pub headers: Vec<(&'static str, String)>,
    /// How long to wait for the whole answer.
    pub wait: Duration,
    /// An answer with more bytes than this is refused.
    pub largest: usize,
}

impl<'a> Request<'a> {
    pub fn new(address: &'a str, reason: &'a str, wait: Duration) -> Self {
        Self { address, reason, headers: Vec::new(), wait, largest: LARGEST_ANSWER }
    }
}

/// A request that has been allowed and written down.
pub struct Outgoing {
    pub url: Url,
    pub headers: Vec<(&'static str, String)>,
    pub largest: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Answer {
    pub status: u16,
    pub body: Vec<u8>,
}

impl Answer {
    pub fn ok(&self) -> bool {
        (200..300).contains(&self.status)
    }

    pub fn json(&self) -> Result<serde_json::Value> {
        Ok(serde_json::from_slice(&self.body)?)
    }
}

/// What makes the connection. Tests swap in one that doesn't.
pub type Send = Arc<dyn Fn(Outgoing) -> Pin<Box<dyn Future<Output = Result<Answer>> + std::marker::Send>> + std::marker::Send + Sync>;

/// The only way out of Aether. Nothing else may make a request.
/// It is Offline until told otherwise. Going Offline stops anything still running.
pub struct NetworkGate {
    activity: Arc<ActivityLog>,
    send: Send,
    /// Exists only while Online. Every request made since going Online stops when it is dropped.
    connection: Mutex<Option<watch::Sender<()>>>,
    runtime: Runtime,
}

impl NetworkGate {
    pub fn new(activity: Arc<ActivityLog>) -> Result<Self> {
        Self::sending(activity, over_the_internet()?)
    }

    pub fn sending(activity: Arc<ActivityLog>, send: Send) -> Result<Self> {
        let runtime = Builder::new_multi_thread().worker_threads(2).enable_all().thread_name("network-gate").build()?;
        Ok(Self { activity, send, connection: Mutex::new(None), runtime })
    }

    pub fn online(&self) -> bool {
        lock(&self.connection).is_some()
    }

    pub fn set_online(&self, online: bool) {
        let mut connection = lock(&self.connection);
        if online != connection.is_some() {
            *connection = online.then(|| watch::channel(()).0);
        }
    }

    /// Waits for the whole answer, so never call it from the thread that draws the window.
    pub fn request(&self, Request { address, reason, headers, wait, largest }: Request) -> Result<Answer> {
        let Some(mut stopped) = lock(&self.connection).as_ref().map(watch::Sender::subscribe) else {
            return Err(Error::Other("Aether is Offline, so it didn’t connect."));
        };
        let url = Url::parse(address).map_err(|_| Error::Other("That isn’t an address."))?;
        if url.scheme() != "https" {
            return Err(Error::Other("Aether only makes secure connections."));
        }

        // Written down first, so a connection that can't be listed is never made.
        // Only the site is kept, because the rest of an address can hold a key.
        let site = url.port().map_or_else(|| url.host_str().unwrap_or_default().to_owned(), |port| format!("{}:{port}", url.host_str().unwrap_or_default()));
        let entry = self.activity.start(reason, &site)?;
        let send = Arc::clone(&self.send);
        let (done, answer) = mpsc::sync_channel(1);
        self.runtime.spawn(async move {
            let result = tokio::select! {
                biased;
                _ = stopped.changed() => Err(WENT_OFFLINE),
                // The connection isn't even started if Aether is already Offline again.
                result = async { send(Outgoing { url, headers, largest }).await } => result,
                () = tokio::time::sleep(wait) => Err(Error::Other("The answer took too long.")),
            };
            let _ = done.send(result);
        });
        let result = answer.recv().unwrap_or(Err(Error::Other("The connection failed.")));
        self.activity.finish(entry, result.as_ref().is_ok_and(Answer::ok));
        result
    }
}

fn over_the_internet() -> Result<Send> {
    let failed = Error::Other("Secure connections couldn’t be set up.");
    let roots = rustls::RootCertStore { roots: webpki_roots::TLS_SERVER_ROOTS.into() };
    // Rustls would rather everyone moved to its newer library, but that can't be built for Windows from Linux.
    #[allow(deprecated)]
    let provider = rustls::crypto::ring::default_provider();
    let tls = rustls::ClientConfig::builder_with_provider(Arc::new(provider))
        .with_safe_default_protocol_versions()
        .map_err(|_| failed.clone())?
        .with_root_certificates(roots)
        .with_no_client_auth();
    let client = reqwest::Client::builder()
        .tls_backend_preconfigured(tls)
        .https_only(true)
        // Following a redirect would contact a site that isn't in the list, and so would a proxy.
        .redirect(reqwest::redirect::Policy::none())
        .no_proxy()
        .referer(false)
        .user_agent("Aether")
        .build()
        .map_err(|_| failed)?;
    Ok(Arc::new(move |Outgoing { url, headers, largest }| {
        let client = client.clone();
        Box::pin(async move {
            let lost = |_| Error::Other("The connection failed.");
            let mut request = client.get(url);
            for (name, value) in headers {
                request = request.header(name, value);
            }
            let mut response = request.send().await.map_err(lost)?;
            if response.status().is_redirection() {
                return Err(Error::Other("The answer was at another address."));
            }
            let mut body = Vec::new();
            while let Some(part) = response.chunk().await.map_err(lost)? {
                if body.len() + part.len() > largest {
                    return Err(Error::Other("The answer was too large."));
                }
                body.extend_from_slice(&part);
            }
            Ok(Answer { status: response.status().as_u16(), body })
        })
    }))
}
