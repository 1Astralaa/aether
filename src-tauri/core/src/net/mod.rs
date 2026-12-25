//! The only part of Aether that may connect to anything.

mod activity;
mod gate;

pub use activity::ActivityLog;
pub use gate::{Answer, NetworkGate, Outgoing, Progress, Request, Send};
