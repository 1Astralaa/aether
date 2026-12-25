#![allow(dead_code)]

use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::{Arc, Mutex};

use aether_core::database::Database;
use aether_core::net::{ActivityLog, Answer, NetworkGate, Outgoing, Send};
use aether_core::shop::OpenAddress;
use aether_core::time::{Clock, parse};
use aether_core::{Error, Result};
use serde_json::Value;
use url::Url;

pub fn json(value: Value) -> Result<Answer> {
    Ok(Answer { status: 200, body: value.to_string().into_bytes(), location: None, wait_until: None })
}

pub fn status(status: u16) -> Result<Answer> {
    Ok(Answer { status, body: Vec::new(), location: None, wait_until: None })
}

pub fn bytes(body: impl Into<Vec<u8>>) -> Result<Answer> {
    Ok(Answer { status: 200, body: body.into(), location: None, wait_until: None })
}

/// The site was asked too often.
pub fn too_often(wait_until: Option<i64>) -> Result<Answer> {
    Ok(Answer { status: 403, body: Vec::new(), location: None, wait_until })
}

/// The answer is at another address.
pub fn moved(address: &str) -> Result<Answer> {
    Ok(Answer { status: 302, body: Vec::new(), location: Some(address.to_owned()), wait_until: None })
}

pub const PICTURE: [u8; 4] = [0xff, 0xd8, 0xff, 0xe0];
pub const LOST: Error = Error::Other("The connection failed.");

type Sent = Vec<(Url, Vec<(&'static str, String)>)>;
type Reply = Box<dyn FnMut(&Url) -> Result<Answer> + std::marker::Send>;

/// Stands in for the internet. It answers with whatever `reply` says, and remembers what it was asked.
#[derive(Clone)]
pub struct Internet {
    pub sent: Arc<Mutex<Sent>>,
    reply: Arc<Mutex<Reply>>,
}

impl Internet {
    pub fn new(reply: impl FnMut(&Url) -> Result<Answer> + std::marker::Send + 'static) -> Self {
        Self { sent: Arc::default(), reply: Arc::new(Mutex::new(Box::new(reply))) }
    }

    pub fn reply(&self, reply: impl FnMut(&Url) -> Result<Answer> + std::marker::Send + 'static) {
        *self.reply.lock().unwrap() = Box::new(reply);
    }

    pub fn send(&self) -> Send {
        let internet = self.clone();
        Arc::new(move |Outgoing { url, headers, progress, .. }| {
            let internet = internet.clone();
            Box::pin(async move {
                internet.sent.lock().unwrap().push((url.clone(), headers));
                let answer = (internet.reply.lock().unwrap())(&url);
                if let (Ok(answer), Some(progress)) = (&answer, progress) {
                    progress(answer.body.len());
                }
                answer
            })
        })
    }

    pub fn count(&self) -> usize {
        self.sent.lock().unwrap().len()
    }

    pub fn forget(&self) {
        self.sent.lock().unwrap().clear();
    }

    /// Every address asked for, written out plainly.
    pub fn asked(&self) -> Vec<String> {
        self.sent.lock().unwrap().iter().map(|(url, _)| percent_encoding::percent_decode_str(url.as_str()).decode_utf8_lossy().into_owned()).collect()
    }

    /// A gate that is Online and leads here.
    pub fn gate(&self, db: &Database) -> (Arc<ActivityLog>, Arc<NetworkGate>) {
        let activity = Arc::new(ActivityLog::new(db.clone()));
        let gate = NetworkGate::sending(Arc::clone(&activity), self.send()).unwrap();
        gate.set_online(true);
        (activity, Arc::new(gate))
    }
}

/// A clock that only moves when told to.
#[derive(Clone)]
pub struct TestClock(Arc<AtomicI64>);

impl TestClock {
    pub fn at(date: &str) -> Self {
        Self(Arc::new(AtomicI64::new(parse(date).unwrap())))
    }

    pub fn set(&self, date: &str) {
        self.0.store(parse(date).unwrap(), Ordering::SeqCst);
    }

    pub fn forward(&self, milliseconds: i64) {
        self.0.fetch_add(milliseconds, Ordering::SeqCst);
    }

    pub fn clock(&self) -> Clock {
        let time = Arc::clone(&self.0);
        Arc::new(move || time.load(Ordering::SeqCst))
    }
}

/// Remembers each address instead of opening it.
#[derive(Clone, Default)]
pub struct Opened(Arc<Mutex<Vec<String>>>);

impl Opened {
    pub fn open(&self) -> OpenAddress {
        let opened = Arc::clone(&self.0);
        Arc::new(move |address| {
            opened.lock().unwrap().push(address.to_owned());
            Ok(())
        })
    }

    pub fn list(&self) -> Vec<String> {
        self.0.lock().unwrap().clone()
    }
}
