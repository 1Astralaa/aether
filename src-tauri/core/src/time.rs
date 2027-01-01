//! Dates as the interface and the database write them, such as 2026-12-24T12:00:00.000Z.

use std::sync::Arc;
use std::time::SystemTime;

use chrono::{DateTime, Days, Local, NaiveDate, NaiveTime, SecondsFormat, TimeZone, Timelike, Utc};

/// Milliseconds since 1970.
pub type Clock = Arc<dyn Fn() -> i64 + Send + Sync>;

pub const MINUTE: i64 = 60_000;
pub const HOUR: i64 = 60 * MINUTE;
pub const DAY: i64 = 24 * HOUR;

pub fn now() -> i64 {
    Utc::now().timestamp_millis()
}

pub fn real_clock() -> Clock {
    Arc::new(now)
}

/// None for a time too far away to be real.
pub fn iso(milliseconds: i64) -> Option<String> {
    DateTime::<Utc>::from_timestamp_millis(milliseconds).map(|at| at.to_rfc3339_opts(SecondsFormat::Millis, true))
}

/// The time now, for writing down.
pub fn stamp(clock: &Clock) -> String {
    iso(clock()).unwrap_or_default()
}

/// Reads a date, or a date and time. A date on its own starts at midnight UTC.
pub fn parse(date: &str) -> Option<i64> {
    DateTime::parse_from_rfc3339(date)
        .map(|at| at.timestamp_millis())
        .ok()
        .or_else(|| Some(NaiveDate::parse_from_str(date, "%Y-%m-%d").ok()?.and_hms_opt(0, 0, 0)?.and_utc().timestamp_millis()))
}

pub fn from_system(at: SystemTime) -> i64 {
    DateTime::<Utc>::from(at).timestamp_millis()
}

/// The day it is where the owner is.
pub fn local_day(milliseconds: i64) -> NaiveDate {
    DateTime::<Utc>::from_timestamp_millis(milliseconds).unwrap_or_default().with_timezone(&Local).date_naive()
}

/// The hour it is where the owner is, from 0 to 23.
pub fn local_hour(milliseconds: i64) -> usize {
    DateTime::<Utc>::from_timestamp_millis(milliseconds).unwrap_or_default().with_timezone(&Local).hour() as usize
}

/// Such as "Thu 31 Dec, 16:00", where the owner is.
pub fn day_and_time(milliseconds: i64) -> String {
    DateTime::<Utc>::from_timestamp_millis(milliseconds).unwrap_or_default().with_timezone(&Local).format("%a %-d %b, %H:%M").to_string()
}

/// When a day starts where the owner is. In a few places the clocks change at midnight, so it can start at 01:00.
pub fn day_start(day: NaiveDate) -> i64 {
    let midnight = day.and_time(NaiveTime::MIN);
    let start = Local.from_local_datetime(&midnight).earliest().or_else(|| Local.from_local_datetime(&(midnight + chrono::Duration::hours(1))).earliest());
    start.map_or_else(|| midnight.and_utc().timestamp_millis(), |at| at.timestamp_millis())
}

/// The time between two moments, split by the owner's own days.
pub fn by_day(from: i64, to: i64) -> Vec<(NaiveDate, i64)> {
    let (mut parts, mut at) = (Vec::new(), from);
    while at < to {
        let day = local_day(at);
        let next = day.checked_add_days(Days::new(1)).map_or(to, day_start).clamp(at + 1, to);
        parts.push((day, next - at));
        at = next;
    }
    parts
}

/// How long ago something was, or None if that isn't known or is in the future. A date in the future means
/// the clock has changed, so it can't be trusted.
pub fn age(clock: &Clock, at: Option<&str>) -> Option<i64> {
    let age = clock() - parse(at?)?;
    (age >= 0).then_some(age)
}
