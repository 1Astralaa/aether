use std::future::Future;
use std::pin::Pin;
use std::sync::{Arc, Mutex, mpsc};
use std::time::Duration;

use tokio::runtime::{Builder, Runtime};
use tokio::sync::watch;
use url::Url;

use super::ActivityLog;
use crate::turns::lock;
use crate::{Error, Result, time};

/// More than any store's real answer.
const LARGEST_ANSWER: usize = 32 * 1024 * 1024;
const WENT_OFFLINE: Error = Error::Other("Aether went Offline, so this was stopped.");
const NOT_SET_UP: Error = Error::Other("Secure connections couldn’t be set up.");

/// Told how many bytes have arrived so far.
pub type Progress = Arc<dyn Fn(usize) + std::marker::Send + Sync>;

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
    /// Accept being told the answer is somewhere else. The gate never goes there by itself.
    pub may_move: bool,
    pub progress: Option<Progress>,
}

impl<'a> Request<'a> {
    pub fn new(address: &'a str, reason: &'a str, wait: Duration) -> Self {
        Self { address, reason, headers: Vec::new(), wait, largest: LARGEST_ANSWER, may_move: false, progress: None }
    }
}

/// A request that has been allowed and written down.
pub struct Outgoing {
    pub url: Url,
    pub headers: Vec<(&'static str, String)>,
    pub largest: usize,
    pub progress: Option<Progress>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Answer {
    pub status: u16,
    pub body: Vec<u8>,
    /// Where the answer really is, if it is somewhere else.
    pub location: Option<String>,
    /// When the site says it can be asked again, if it was asked too often. Milliseconds since 1970.
    pub wait_until: Option<i64>,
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

/// Sets up a fresh `Send`, with no connections open.
type Connect = Box<dyn Fn() -> Result<Send> + std::marker::Send + Sync>;

/// What there is only while Online.
struct Connection {
    /// Every request made since going Online stops when this is dropped.
    running: watch::Sender<()>,
    /// A connection stays open for a while after its answer, in case the same site is asked again. Dropping this closes them all.
    send: Send,
}

/// The only way out of Aether. Nothing else may make a request.
/// It is Offline until told otherwise. Going Offline stops anything still running and closes every connection.
pub struct NetworkGate {
    activity: Arc<ActivityLog>,
    connect: Connect,
    connection: Mutex<Option<Connection>>,
    runtime: Runtime,
}

impl NetworkGate {
    pub fn new(activity: Arc<ActivityLog>) -> Result<Self> {
        Self::connecting(activity, over_the_internet()?)
    }

    pub fn sending(activity: Arc<ActivityLog>, send: Send) -> Result<Self> {
        Self::connecting(activity, Box::new(move || Ok(Arc::clone(&send))))
    }

    fn connecting(activity: Arc<ActivityLog>, connect: Connect) -> Result<Self> {
        let runtime = Builder::new_multi_thread().worker_threads(2).enable_all().thread_name("network-gate").build()?;
        Ok(Self { activity, connect, connection: Mutex::new(None), runtime })
    }

    pub fn online(&self) -> bool {
        lock(&self.connection).is_some()
    }

    pub fn set_online(&self, online: bool) {
        let mut connection = lock(&self.connection);
        if online != connection.is_some() {
            // If it can't be set up, Aether stays Offline.
            *connection = online.then(|| (self.connect)().ok()).flatten().map(|send| Connection { running: watch::channel(()).0, send });
        }
    }

    /// Allows a store's own window to open, and writes it down. The window is a small browser that connects by itself,
    /// so what it loads afterwards can't come through here. The owner allowed this for buying games. Close it when going Offline.
    pub fn allow_window(&self, address: &str, reason: &str) -> Result<Url> {
        if !self.online() {
            return Err(Error::Other("Aether is Offline, so it didn’t open the window."));
        }
        let url = Url::parse(address).map_err(|_| Error::Other("That isn’t an address."))?;
        if url.scheme() != "https" {
            return Err(Error::Other("Aether only makes secure connections."));
        }
        let entry = self.activity.start(reason, url.host_str().unwrap_or_default())?;
        self.activity.finish(entry, true);
        Ok(url)
    }

    /// Waits for the whole answer, so never call it from the thread that draws the window.
    pub fn request(&self, Request { address, reason, headers, wait, largest, may_move, progress }: Request) -> Result<Answer> {
        let now = lock(&self.connection).as_ref().map(|connection| (connection.running.subscribe(), Arc::clone(&connection.send)));
        let Some((mut stopped, send)) = now else {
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
        let (done, answer) = mpsc::sync_channel(1);
        self.runtime.spawn(async move {
            let result = tokio::select! {
                biased;
                _ = stopped.changed() => Err(WENT_OFFLINE),
                // The connection isn't even started if Aether is already Offline again.
                result = async { send(Outgoing { url, headers, largest, progress }).await } => result,
                () = tokio::time::sleep(wait) => Err(Error::Other("The answer took too long.")),
            };
            let _ = done.send(result);
        });
        let result = answer.recv().unwrap_or(Err(Error::Other("The connection failed.")));
        let result = result.and_then(|answer| if answer.location.is_some() && !may_move { Err(Error::Other("The answer was at another address.")) } else { Ok(answer) });
        self.activity.finish(entry, result.as_ref().is_ok_and(|answer| answer.ok() || answer.location.is_some()));
        result
    }
}

fn over_the_internet() -> Result<Connect> {
    let secure = secure()?;
    let connect = move || secure().build().map(through).map_err(|_| NOT_SET_UP);
    // Tried once now, so that a problem shows as Aether opens.
    connect()?;
    Ok(Box::new(connect))
}

/// How every connection is made.
fn secure() -> Result<impl Fn() -> reqwest::ClientBuilder> {
    let roots = rustls::RootCertStore { roots: webpki_roots::TLS_SERVER_ROOTS.into() };
    // Rustls would rather everyone moved to its newer library, but that can't be built for Windows from Linux.
    #[allow(deprecated)]
    let provider = rustls::crypto::ring::default_provider();
    let tls = rustls::ClientConfig::builder_with_provider(Arc::new(provider))
        .with_safe_default_protocol_versions()
        .map_err(|_| NOT_SET_UP)?
        .with_root_certificates(roots)
        .with_no_client_auth();
    Ok(move || {
        reqwest::Client::builder()
            .tls_backend_preconfigured(tls.clone())
            .https_only(true)
            // Following a redirect would contact a site that isn't in the list, and so would a proxy.
            .redirect(reqwest::redirect::Policy::none())
            .no_proxy()
            .referer(false)
            .user_agent("Aether")
    })
}

fn through(client: reqwest::Client) -> Send {
    Arc::new(move |Outgoing { url, headers, largest, progress }| {
        let client = client.clone();
        Box::pin(async move {
            let lost = |_| Error::Other("The connection failed.");
            let mut request = client.get(url);
            for (name, value) in headers {
                request = request.header(name, value);
            }
            let mut response = request.send().await.map_err(lost)?;
            if response.status().is_redirection() {
                let location = response.headers().get("location").and_then(|location| location.to_str().ok()).unwrap_or_default().to_owned();
                return Ok(Answer { status: response.status().as_u16(), body: Vec::new(), location: Some(location), wait_until: None });
            }
            let status = response.status().as_u16();
            let header = |name| response.headers().get(name).and_then(|value| value.to_str().ok());
            let wait_until = wait_until(status, header, time::now());
            let mut body = Vec::new();
            while let Some(part) = response.chunk().await.map_err(lost)? {
                if body.len() + part.len() > largest {
                    return Err(Error::Other("The answer was too large."));
                }
                body.extend_from_slice(&part);
                if let Some(progress) = &progress {
                    progress(body.len());
                }
            }
            Ok(Answer { status, body, location: None, wait_until })
        })
    })
}

/// Reads when a site that was asked too often can be asked again. Sites give either a number of seconds or a time.
fn wait_until<'a>(status: u16, header: impl Fn(&'static str) -> Option<&'a str>, now: i64) -> Option<i64> {
    if !matches!(status, 403 | 429) {
        return None;
    }
    let number = |name| header(name)?.parse::<i64>().ok();
    let after = number("retry-after").map(|seconds| now.saturating_add(seconds.saturating_mul(1000)));
    after.or_else(|| number("x-ratelimit-reset").filter(|_| number("x-ratelimit-remaining") == Some(0)).map(|at| at.saturating_mul(1000)))
}

#[cfg(test)]
mod tests {
    use std::io::{Read, Write};
    use std::net::TcpListener;

    use super::*;
    use crate::database::Database;

    /// A real connection to a server on this PC, which keeps it open after answering as the stores do.
    #[test]
    fn going_offline_closes_connections_that_are_open_but_not_in_use() {
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = server.local_addr().unwrap().port();
        let (say, heard) = mpsc::channel();
        std::thread::spawn(move || {
            let (mut visitor, _) = server.accept().unwrap();
            let mut buffer = [0; 4096];
            while visitor.read(&mut buffer).is_ok_and(|read| read > 0) {
                visitor.write_all(b"HTTP/1.1 200 OK\r\ncontent-length: 2\r\n\r\nok").unwrap();
                say.send("asked").unwrap();
            }
            say.send("closed").unwrap();
        });
        let connect = move || {
            let send = through(secure()?().https_only(false).build().unwrap());
            // The gate only allows https, which would need a real certificate.
            let plain: Send = Arc::new(move |outgoing| send(Outgoing { url: Url::parse(&format!("http://127.0.0.1:{port}/")).unwrap(), ..outgoing }));
            Ok(plain)
        };
        let gate = NetworkGate::connecting(Arc::new(ActivityLog::new(Database::in_memory().unwrap())), Box::new(connect)).unwrap();
        gate.set_online(true);
        for _ in 0..2 {
            assert!(gate.request(Request::new("https://store.example/", "Checked prices", Duration::from_secs(5))).unwrap().ok());
            assert_eq!(heard.recv_timeout(Duration::from_secs(5)), Ok("asked"));
        }
        assert!(heard.recv_timeout(Duration::from_millis(300)).is_err(), "it stays open while Online");
        gate.set_online(false);
        assert_eq!(heard.recv_timeout(Duration::from_secs(5)), Ok("closed"));
    }

    #[test]
    fn reads_when_a_site_can_be_asked_again() {
        let read = |status, headers: &[(&str, &'static str)]| {
            let headers = headers.to_vec();
            wait_until(status, move |name| headers.iter().find(|(key, _)| *key == name).map(|(_, value)| *value), 5_000)
        };
        assert_eq!(read(403, &[("x-ratelimit-remaining", "0"), ("x-ratelimit-reset", "90")]), Some(90_000));
        assert_eq!(read(429, &[("retry-after", "30")]), Some(35_000));
        assert_eq!(read(403, &[("x-ratelimit-remaining", "7"), ("x-ratelimit-reset", "90")]), None);
        assert_eq!(read(403, &[("retry-after", "soon")]), None);
        assert_eq!(read(200, &[("x-ratelimit-remaining", "0"), ("x-ratelimit-reset", "90")]), None);
    }
}
