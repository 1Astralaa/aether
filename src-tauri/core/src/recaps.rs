//! Sums up each month and year of play, and the last 7 days. It never connects.

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::ops::RangeInclusive;
use std::sync::Arc;

use chrono::{Datelike, Days, Months, NaiveDate};
use serde_json::json;

use crate::database::Database;
use crate::library::Library;
use crate::settings;
use crate::shared::{GameKind, LibraryGame, LongestSession, PastPlay, PastRecap, RarestAchievement, DayParts, PlayDays, Recap, RecapAchievements, RecapGame, RecapStore, Recaps, StoreId, Week, WeekDay, PlayYear, YearDay};
use crate::time::{self, Clock, HOUR, MINUTE};

/// How many games a recap lists.
const TOP: usize = 5;
/// How many times a game was played its own page can list.
const MOST_PLAYS: u32 = 50;
/// If a game was open for this much longer than it was played, the PC was asleep for part of it, and nobody knows which.
const ASLEEP: i64 = 30 * MINUTE;
/// Which recaps have already filled the window.
const SHOWN: &str = "recaps_shown";

/// A month or a year.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Period {
    Year(i32),
    Month(i32, u32),
}

impl Period {
    /// Reads "2027" or "2027-01".
    pub fn read(id: &str) -> Option<Self> {
        let number = |text: &str, length| (text.len() == length && text.bytes().all(|letter| letter.is_ascii_digit())).then(|| text.parse().ok()).flatten();
        match id.split_once('-') {
            None => Some(Self::Year(number(id, 4)?)),
            Some((year, month)) => Some(Self::Month(number(year, 4)?, u32::try_from(number(month, 2)?).ok().filter(|month| (1..=12).contains(month))?)),
        }
    }

    pub fn id(self) -> String {
        match self {
            Self::Year(year) => format!("{year:04}"),
            Self::Month(year, month) => format!("{year:04}-{month:02}"),
        }
    }

    fn first(self) -> NaiveDate {
        let (year, month) = match self {
            Self::Year(year) => (year, 1),
            Self::Month(year, month) => (year, month),
        };
        NaiveDate::from_ymd_opt(year, month, 1).unwrap_or_default()
    }

    /// The first day after it.
    fn next(self) -> NaiveDate {
        self.first() + Months::new(if matches!(self, Self::Year(_)) { 12 } else { 1 })
    }

    /// The days it can be opened from the top bar, which the owner chose: about three either side of the end of a month,
    /// and a week either side of the end of a year.
    fn window(self) -> RangeInclusive<NaiveDate> {
        let (before, after) = if matches!(self, Self::Year(_)) { (7, 6) } else { (3, 2) };
        self.next() - Days::new(before)..=self.next() + Days::new(after)
    }
}

/// One session's part of one day.
struct Played {
    game: String,
    copy: Option<String>,
    name: Option<String>,
    started: i64,
    seconds: i64,
    finished: bool,
    day: NaiveDate,
    on_day: i64,
}

/// Time a store counted while Aether was closed.
struct Missed {
    copy: String,
    name: String,
    since: i64,
    until: i64,
    minutes: u64,
}

#[derive(Default)]
struct Sum {
    name: String,
    game: Option<LibraryGame>,
    /// Seconds for each store.
    stores: HashMap<Option<StoreId>, i64>,
    sessions: HashSet<i64>,
}

impl Sum {
    fn minutes(&self) -> u64 {
        self.stores.values().map(|seconds| minutes(*seconds)).sum()
    }
}

fn minutes(seconds: i64) -> u64 {
    u64::try_from(seconds / 60).unwrap_or(0)
}

/// When a day is split into parts. The same hours are in `src/renderer/lib/times.ts`, to show.
fn part_of(hours: &[i64; 24]) -> DayParts {
    let between = |from: usize, to: usize| minutes(hours[from..to].iter().sum::<i64>() / 1000);
    DayParts { morning: between(5, 12), afternoon: between(12, 18), evening: between(18, 23), night: minutes((hours[23] + hours[..5].iter().sum::<i64>()) / 1000) }
}

/// What the owner's badges need to know about when they have played.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Habits {
    /// The most days in a row with any play.
    pub days_in_a_row: u64,
    /// Minutes played from midnight to 5, and from 5 to 8.
    pub after_midnight: u64,
    pub before_eight: u64,
}

/// Every recap there is.
pub struct RecapBook {
    db: Database,
    library: Arc<Library>,
    clock: Clock,
}

impl RecapBook {
    pub fn new(db: Database, library: Arc<Library>, clock: Clock) -> Self {
        Self { db, library, clock }
    }

    fn today(&self) -> NaiveDate {
        time::local_day((self.clock)())
    }

    pub fn list(&self) -> Recaps {
        let today = self.today();
        let shown = self.already_shown();
        let mut list = Recaps::default();
        for period in self.known() {
            let window = period.window();
            if window.contains(&today) {
                if self.get(period).is_some() {
                    list.open.push(period.id());
                }
            } else if *window.end() < today
                && let Some(recap) = self.get(period)
                && let Some(top) = recap.games.into_iter().next()
            {
                list.past.push(PastRecap { id: recap.id, minutes: recap.minutes, game: top.name, cover: top.cover });
            }
        }
        list.due = list.open.iter().find(|id| !shown.contains(id)).cloned();
        list.past.sort_by(|a, b| b.id.cmp(&a.id));
        list
    }

    /// None if there isn't one, or it hasn't opened yet.
    pub fn get(&self, period: Period) -> Option<Recap> {
        if !self.known().contains(&period) || self.today() < *period.window().start() {
            return None;
        }
        // Once it has closed, it is kept as it was, even if its games leave the library.
        let closed = self.today() > *period.window().end();
        if closed && let Some(mut saved) = self.saved(period) {
            // Up to v1.0.1, Aether took a share Steam hadn't given for 0, so the wrong achievement could be the rarest.
            if let Some(achievements) = &mut saved.achievements
                && achievements.rarest.as_ref().is_some_and(|rarest| rarest.rarity == 0.0)
            {
                achievements.rarest = self.sum_up(period).and_then(|now| now.achievements?.rarest);
                self.save(&saved);
            }
            return Some(saved);
        }
        let recap = self.sum_up(period)?;
        if closed {
            self.save(&recap);
        }
        Some(recap)
    }

    fn save(&self, recap: &Recap) {
        if let Ok(value) = serde_json::to_string(recap) {
            let _ = self.db.with(|db| db.execute("INSERT OR REPLACE INTO recap (id, value) VALUES (?, ?)", [recap.id.clone(), value]));
        }
    }

    /// Remembers that it has filled the window, so that it only does so once.
    pub fn shown(&self, period: Period) {
        let mut shown = self.already_shown();
        if !shown.contains(&period.id()) {
            shown.push(period.id());
            settings::save(&self.db, SHOWN, &json!(shown));
        }
    }

    fn already_shown(&self) -> Vec<String> {
        serde_json::from_value(settings::read(&self.db, SHOWN)).unwrap_or_default()
    }

    fn saved(&self, period: Period) -> Option<Recap> {
        let value: String = self.db.with(|db| db.query_row("SELECT value FROM recap WHERE id = ?", [period.id()], |row| row.get(0))).ok()?;
        serde_json::from_str(&value).ok()
    }

    /// Every month and year with some play in, years first. Leaves out any that had begun before Aether started timing
    /// games, because most of it would be missing.
    fn known(&self) -> BTreeSet<Period> {
        let days = self.db.with(|db| {
            let mut days = db.prepare("SELECT day FROM session_day UNION SELECT date(until / 1000, 'unixepoch', 'localtime') FROM missed")?;
            days.query_map([], |row| row.get::<_, String>(0))?.collect::<rusqlite::Result<Vec<_>>>()
        });
        let days: Vec<NaiveDate> = days.unwrap_or_default().iter().filter_map(|day| day.parse().ok()).collect();
        let Some(first) = days.iter().min().copied() else { return BTreeSet::new() };
        days.iter().flat_map(|day| [Period::Year(day.year()), Period::Month(day.year(), day.month())]).filter(|period| period.first() >= first).collect()
    }

    /// `next` is the first day after them.
    fn played(&self, first: NaiveDate, next: NaiveDate) -> Vec<Played> {
        const PLAYED: &str = "SELECT session.game, copy, name, session.started, session.seconds, finished, day, session_day.seconds
            FROM session_day JOIN session ON session.game = session_day.game AND session.started = session_day.started
            WHERE day >= ? AND day < ? ORDER BY session.started";
        let rows = self.db.with(|db| {
            db.prepare(PLAYED)?
                .query_map([first.to_string(), next.to_string()], |row| {
                    let day: String = row.get(6)?;
                    Ok(Played { game: row.get(0)?, copy: row.get(1)?, name: row.get(2)?, started: row.get(3)?, seconds: row.get(4)?, finished: row.get(5)?, day: day.parse().unwrap_or_default(), on_day: row.get(7)? })
                })?
                .collect()
        });
        rows.unwrap_or_default()
    }

    /// Only what is certain to be from these days.
    fn missed(&self, first: NaiveDate, next: NaiveDate) -> Vec<Missed> {
        let rows = self.db.with(|db| {
            db.prepare("SELECT copy, name, since, until, minutes FROM missed WHERE since >= ? AND until < ?")?
                .query_map([time::day_start(first), time::day_start(next)], |row| Ok(Missed { copy: row.get(0)?, name: row.get(1)?, since: row.get(2)?, until: row.get(3)?, minutes: u64::try_from(row.get::<_, i64>(4)?).unwrap_or(0) }))?
                .collect()
        });
        rows.unwrap_or_default()
    }

    /// Today and the 6 days before. Apps are left out, as they are everywhere time is added up on the profile.
    pub fn week(&self) -> Week {
        // Waits for the first scan, because the names come from it.
        self.library.get();
        let today = self.today();
        let (first, next) = (today - Days::new(6), today + Days::new(1));
        let mut games: BTreeMap<String, Sum> = BTreeMap::new();
        let mut days: BTreeMap<NaiveDate, i64> = first.iter_days().take(7).map(|day| (day, 0)).collect();
        let mut missed_minutes = 0;
        let is_app = |sum: &Sum| sum.game.as_ref().is_some_and(|game| game.kind == GameKind::App);
        for one in self.played(first, next) {
            let sum = self.game_in(&mut games, one.copy.as_deref().unwrap_or(&one.game), one.name.as_deref());
            if !is_app(sum) {
                *sum.stores.entry(None).or_default() += one.on_day;
                *days.entry(one.day).or_default() += one.on_day;
            }
        }
        for one in self.missed(first, next) {
            let sum = self.game_in(&mut games, &one.copy, Some(&one.name));
            if !is_app(sum) {
                *sum.stores.entry(None).or_default() += i64::try_from(one.minutes).unwrap_or(0) * 60;
                missed_minutes += one.minutes;
            }
        }
        games.retain(|_, sum| sum.minutes() > 0);
        let began = self.began();
        Week {
            minutes: minutes(days.values().sum()) + missed_minutes,
            missed_minutes,
            days: days.into_iter().map(|(day, seconds)| WeekDay { day: day.to_string(), minutes: minutes(seconds) }).collect(),
            game_count: games.len(),
            most: games.into_values().max_by_key(Sum::minutes).map(|sum| sum.name),
            since: began.filter(|began| *began > first).map(|began| began.to_string()),
        }
    }

    /// Every day of the last 53 weeks, this one included. Apps are left out, as they are from the week.
    pub fn year(&self) -> PlayYear {
        self.library.get();
        let today = self.today();
        let first = today - Days::new(52 * 7 + u64::from(today.weekday().num_days_from_monday()));
        let mut names: BTreeMap<String, Sum> = BTreeMap::new();
        let mut days: BTreeMap<NaiveDate, BTreeMap<String, i64>> = first.iter_days().take_while(|day| *day <= today).map(|day| (day, BTreeMap::new())).collect();
        for one in self.played(first, today + Days::new(1)) {
            let sum = self.game_in(&mut names, one.copy.as_deref().unwrap_or(&one.game), one.name.as_deref());
            if sum.game.as_ref().is_none_or(|game| game.kind != GameKind::App) {
                *days.entry(one.day).or_default().entry(sum.name.clone()).or_default() += one.on_day;
            }
        }
        PlayYear {
            days: days
                .into_iter()
                .map(|(day, games)| YearDay { day: day.to_string(), minutes: minutes(games.values().sum()), most: games.into_iter().max_by_key(|(_, seconds)| *seconds).map(|(name, _)| name) })
                .collect(),
            since: self.began().filter(|began| *began > first).map(|began| began.to_string()),
        }
    }

    /// The day Aether first timed a game.
    fn began(&self) -> Option<NaiveDate> {
        self.db.with(|db| db.query_row("SELECT MIN(day) FROM session_day", [], |row| row.get::<_, Option<String>>(0))).ok().flatten().and_then(|day| day.parse().ok())
    }

    /// One game's play today and in the 13 days before, whichever store's copy it was.
    pub fn play_days(&self, id: &str) -> PlayDays {
        let (copies, today) = (self.library.copy_ids(id), self.today());
        let (first, next) = (today - Days::new(13), today + Days::new(1));
        let mut days: BTreeMap<NaiveDate, i64> = first.iter_days().take(14).map(|day| (day, 0)).collect();
        for one in self.played(first, next).iter().filter(|one| copies.contains(one.copy.as_ref().unwrap_or(&one.game))) {
            *days.entry(one.day).or_default() += one.on_day;
        }
        PlayDays {
            minutes: minutes(days.values().sum()),
            missed_minutes: self.missed(first, next).iter().filter(|one| copies.contains(&one.copy)).map(|one| one.minutes).sum(),
            days: days.into_iter().map(|(day, seconds)| WeekDay { day: day.to_string(), minutes: minutes(seconds) }).collect(),
            since: self.began().map(|began| began.to_string()),
            minutes_timed: self.library.minutes_timed(id),
            history: self.history(&copies),
            times: part_of(&self.hours(|copy| copies.iter().any(|one| one == copy))),
        }
    }

    /// The milliseconds played in each hour of the day, where the owner is, for the copies that `counts` is true for.
    fn hours(&self, mut counts: impl FnMut(&str) -> bool) -> [i64; 24] {
        // Lines up with the hour in every time zone.
        const STEP: i64 = HOUR / 4;
        let rows: Vec<(String, i64, i64, i64)> = self
            .db
            .with(|db| db.prepare("SELECT coalesce(copy, game), started, seen, seconds FROM session WHERE seconds >= 60")?.query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)))?.collect())
            .unwrap_or_default();
        let mut hours = [0; 24];
        for (_, started, seen, seconds) in rows.into_iter().filter(|(copy, ..)| counts(copy)) {
            let (open, played) = (seen - started, seconds * 1000);
            if open <= 0 || open - played > ASLEEP {
                continue;
            }
            let mut at = started;
            while at < seen {
                let next = ((at.div_euclid(STEP) + 1) * STEP).min(seen);
                // A little less than the whole of it if Aether was closed for a moment.
                hours[time::local_hour(at)] += (next - at).min((next - at) * played / open);
                at = next;
            }
        }
        hours
    }

    /// Across every game, for as long as Aether has timed them. Apps are left out.
    pub fn habits(&self) -> Habits {
        self.library.get();
        let mut known: HashMap<String, bool> = HashMap::new();
        let mut is_game = |copy: &str| *known.entry(copy.to_owned()).or_insert_with(|| self.library.game_of(copy).is_none_or(|game| game.kind != GameKind::App));
        let mut days: BTreeMap<NaiveDate, i64> = BTreeMap::new();
        for one in self.played(NaiveDate::default(), self.today() + Days::new(1)) {
            if is_game(one.copy.as_deref().unwrap_or(&one.game)) {
                *days.entry(one.day).or_default() += one.on_day;
            }
        }
        let (mut longest, mut run, mut before) = (0, 0, None);
        for day in days.into_iter().filter(|(_, seconds)| *seconds >= 60).map(|(day, _)| day) {
            run = if before == day.pred_opt() { run + 1 } else { 1 };
            longest = longest.max(run);
            before = Some(day);
        }
        let hours = self.hours(is_game);
        let between = |from: usize, to: usize| minutes(hours[from..to].iter().sum::<i64>() / 1000);
        Habits { days_in_a_row: longest, after_midnight: between(0, 5), before_eight: between(5, 8) }
    }

    /// The last times any of these copies were played. One too short to matter, such as a game that couldn't start, is left out.
    fn history(&self, copies: &[String]) -> Vec<PastPlay> {
        let read = self.db.with(|db| {
            let mut ask = db.prepare("SELECT started, seconds, finished FROM session WHERE coalesce(copy, game) = ? AND seconds >= 60 ORDER BY started DESC LIMIT ?")?;
            let mut all: Vec<(i64, i64, bool)> = Vec::new();
            for copy in copies {
                all.extend(ask.query_map((copy, MOST_PLAYS), |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?.collect::<rusqlite::Result<Vec<_>>>()?);
            }
            Ok(all)
        });
        let mut all = read.unwrap_or_default();
        all.sort_unstable_by_key(|(started, ..)| std::cmp::Reverse(*started));
        all.into_iter().take(MOST_PLAYS as usize).filter_map(|(started, seconds, finished)| Some(PastPlay { started: time::iso(started)?, minutes: minutes(seconds), finished })).collect()
    }

    /// None if nothing was played for a whole minute.
    fn sum_up(&self, period: Period) -> Option<Recap> {
        // Waits for the first scan, because the names and pictures come from it.
        self.library.get();
        let (played, missed) = (self.played(period.first(), period.next()), self.missed(period.first(), period.next()));
        let mut games: BTreeMap<String, Sum> = BTreeMap::new();
        let mut days: BTreeMap<NaiveDate, i64> = BTreeMap::new();
        let mut months = [0; 12];
        for one in &played {
            let sum = self.game_in(&mut games, one.copy.as_deref().unwrap_or(&one.game), one.name.as_deref());
            let store = match (&one.copy, &sum.game) {
                (Some(copy), _) => store_of(copy),
                // Before Aether noted the copy, this is only certain if there is one.
                (None, Some(game)) if game.stores.len() > 1 => None,
                (None, _) => store_of(&one.game),
            };
            *sum.stores.entry(store).or_default() += one.on_day;
            sum.sessions.insert(one.started);
            *days.entry(one.day).or_default() += one.on_day;
            months[one.day.month0() as usize] += one.on_day;
        }
        for one in &missed {
            let seconds = i64::try_from(one.minutes).unwrap_or(0) * 60;
            *self.game_in(&mut games, &one.copy, Some(&one.name)).stores.entry(store_of(&one.copy)).or_default() += seconds;
            let (from, to) = (time::local_day(one.since), time::local_day(one.until));
            if from.month() == to.month() {
                months[to.month0() as usize] += seconds;
            }
        }
        let mut games: Vec<(String, Sum)> = games.into_iter().filter(|(_, sum)| sum.minutes() > 0).collect();
        games.sort_by_key(|(_, sum)| std::cmp::Reverse(sum.minutes()));
        if games.is_empty() {
            return None;
        }

        let mut stores: HashMap<Option<StoreId>, u64> = HashMap::new();
        for (store, seconds) in games.iter().flat_map(|(_, sum)| &sum.stores) {
            *stores.entry(*store).or_default() += minutes(*seconds);
        }
        let mut stores: Vec<RecapStore> = stores.into_iter().filter(|(_, minutes)| *minutes > 0).map(|(store, minutes)| RecapStore { store, minutes }).collect();
        stores.sort_by_key(|one| (std::cmp::Reverse(one.minutes), one.store.map(StoreId::id)));

        let mut weekdays = [0; 7];
        for (day, seconds) in &days {
            weekdays[day.weekday().num_days_from_monday() as usize] += seconds;
        }
        let busiest = (0u32..).zip(weekdays).filter(|(_, seconds)| *seconds >= 60).max_by_key(|(day, seconds)| (*seconds, std::cmp::Reverse(*day)));

        // Only ones Aether saw close, because nobody knows how long the others were.
        let whole = played.iter().filter(|one| one.finished && one.seconds >= 60 && time::local_day(one.started) >= period.first() && time::local_day(one.started) < period.next());
        let longest = whole.max_by_key(|one| one.seconds).map(|one| LongestSession {
            game: self.library.game_of(one.copy.as_deref().unwrap_or(&one.game)).map(|game| game.name).or_else(|| one.name.clone()).unwrap_or_default(),
            minutes: minutes(one.seconds),
            day: time::local_day(one.started).to_string(),
        });

        Some(Recap {
            id: period.id(),
            so_far: self.today() < period.next(),
            closes: period.window().end().to_string(),
            minutes: games.iter().map(|(_, sum)| sum.minutes()).sum(),
            missed_minutes: missed.iter().map(|one| one.minutes).sum(),
            days: u32::try_from(days.values().filter(|seconds| **seconds >= 60).count()).unwrap_or(0),
            game_count: games.len(),
            stores,
            longest: longest.filter(|one| !one.game.is_empty()),
            busiest_weekday: busiest.map(|(day, _)| day),
            achievements: self.achievements(period, &games),
            months: if matches!(period, Period::Year(_)) { months.map(minutes).to_vec() } else { Vec::new() },
            games: games
                .into_iter()
                .take(TOP)
                .map(|(id, sum)| {
                    let (minutes, sessions) = (sum.minutes(), sum.sessions.len());
                    let (cover, hero) = sum.game.map(|game| (game.cover, game.hero)).unwrap_or_default();
                    RecapGame { id, name: sum.name, cover, hero, minutes, sessions }
                })
                .collect(),
        })
    }

    /// The sum for the game with this copy. Copies from different stores are one game, as in the library.
    fn game_in<'a>(&self, games: &'a mut BTreeMap<String, Sum>, copy: &str, name: Option<&str>) -> &'a mut Sum {
        let game = self.library.game_of(copy);
        let id = game.as_ref().map_or_else(|| copy.to_owned(), |game| game.id.clone());
        let name = game.as_ref().map(|game| game.name.clone()).or_else(|| name.map(str::to_owned));
        games.entry(id).or_insert_with(|| Sum { name: name.unwrap_or_else(|| "A game no longer in your library".into()), game, ..Sum::default() })
    }

    /// None if none were unlocked, or no store has saved any.
    fn achievements(&self, period: Period, games: &[(String, Sum)]) -> Option<RecapAchievements> {
        let during = time::day_start(period.first())..time::day_start(period.next());
        let mut all = RecapAchievements { count: 0, games: 0, rarest: None };
        for (id, sum) in games.iter().filter(|(_, sum)| sum.game.is_some()) {
            let mut achievements = self.library.details(id, None).achievements.unwrap_or_default();
            achievements.retain(|one| one.unlocked && one.unlocked_at.as_deref().and_then(time::parse).is_some_and(|at| during.contains(&at)));
            all.count += achievements.len();
            all.games += usize::from(!achievements.is_empty());
            for one in achievements {
                let Some(rarity) = one.rarity else { continue };
                if all.rarest.as_ref().is_none_or(|rarest| rarity < rarest.rarity) {
                    all.rarest = Some(RarestAchievement { name: one.name, game: sum.name.clone(), rarity });
                }
            }
        }
        (all.count > 0).then_some(all)
    }
}

/// The store in a copy's id, such as "steam:620".
fn store_of(copy: &str) -> Option<StoreId> {
    StoreId::read(copy.split_once(':')?.0)
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;
    use std::sync::atomic::{AtomicI64, Ordering::SeqCst};

    use super::*;
    use crate::library::{OwnedBy, OwnedGames};
    use crate::shared::{Achievement, GameDetails};
    use crate::stores::{FoundGame, StoreAdapter, StoreScan};
    use crate::time::{HOUR, MINUTE};
    use crate::turns::lock;
    use crate::{Error, Result};

    /// A made-up store.
    struct Store {
        id: StoreId,
        games: Arc<Mutex<Vec<&'static str>>>,
        unlocked: Vec<(&'static str, i64, f64)>,
    }

    impl StoreAdapter for Store {
        fn id(&self) -> StoreId {
            self.id
        }

        fn scan(&self) -> Result<StoreScan> {
            let games = lock(&self.games).iter().map(|name| FoundGame::new(*name, *name, if name.ends_with("app") { GameKind::App } else { GameKind::Game })).collect();
            Ok(StoreScan { found: true, games, problems: vec![], ..StoreScan::default() })
        }

        fn details(&self, store_id: &str, _: Option<&str>) -> Option<Result<GameDetails>> {
            let one = |(_, at, rarity): &(&str, i64, f64)| Achievement {
                id: at.to_string(),
                name: format!("Unlocked by {rarity}"),
                description: String::new(),
                hidden: false,
                unlocked: true,
                unlocked_at: time::iso(*at),
                progress: None,
                rarity: Some(*rarity),
                picture: None,
            };
            Some(Ok(GameDetails { achievements: Some(self.unlocked.iter().filter(|(game, ..)| *game == store_id).map(one).collect()), ..GameDetails::default() }))
        }
    }

    struct Nobody;

    impl OwnedGames for Nobody {
        fn owned(&self, _: StoreId) -> Vec<OwnedBy> {
            Vec::new()
        }

        fn is_hidden(&self, _: StoreId) -> bool {
            false
        }
    }

    struct Pc {
        db: Database,
        now: Arc<AtomicI64>,
        on_steam: Arc<Mutex<Vec<&'static str>>>,
        library: Arc<Library>,
        book: RecapBook,
    }

    fn at(day: &str, hour: i64) -> i64 {
        time::day_start(day.parse().unwrap()) + hour * HOUR
    }

    impl Pc {
        /// Aether timed its first game on 29 December 2026.
        fn new() -> Self {
            let db = Database::in_memory().unwrap();
            let now = Arc::new(AtomicI64::new(0));
            let on_steam = Arc::new(Mutex::new(vec!["Thaw", "Both"]));
            let unlocked = vec![("Thaw", at("2027-01-05", 12), 40.0), ("Thaw", at("2027-01-06", 12), 4.0), ("Both", at("2027-01-06", 12), 30.0), ("Thaw", at("2027-02-01", 0), 1.0)];
            let steam = Store { id: StoreId::Steam, games: Arc::clone(&on_steam), unlocked };
            let epic = Store { id: StoreId::Epic, games: Arc::new(Mutex::new(vec!["Both", "Diner"])), unlocked: vec![] };
            let library = Arc::new(Library::new(Arc::new(vec![Arc::new(steam), Arc::new(epic)]), Arc::new(Nobody), Arc::new(|_| Ok(())), Box::new(|_| Err(Error::Missing))));
            let clock = Arc::clone(&now);
            let book = RecapBook::new(db.clone(), Arc::clone(&library), Arc::new(move || clock.load(SeqCst)));
            let pc = Self { db, now, on_steam, library, book };
            pc.play("2026-12-29", "steam:Thaw", 60);
            pc
        }

        fn go_to(&self, day: &str) {
            self.now.store(at(day, 12), SeqCst);
        }

        fn play(&self, day: &str, copy: &str, minutes: i64) {
            let game = if copy == "epic:Both" { "steam:Both" } else { copy };
            let started = at(day, 18);
            self.db
                .in_one_go(|db| {
                    db.execute("INSERT INTO session (game, started, seen, seconds, finished, copy, name) VALUES (?, ?, ?, ?, 1, ?, ?)", (game, started, started + minutes * MINUTE, minutes * 60, copy, &copy[copy.find(':').unwrap() + 1..]))?;
                    db.execute("INSERT INTO session_day VALUES (?, ?, ?, ?)", (game, started, day, minutes * 60)).map(drop)
                })
                .unwrap();
        }

        fn miss(&self, copy: &str, since: i64, until: i64, minutes: i64) {
            self.db.with(|db| db.execute("INSERT INTO missed VALUES (?, ?, ?, ?, ?)", (copy, "Missed", since, until, minutes))).unwrap();
        }

        fn january(&self) -> Recap {
            self.book.get(Period::Month(2027, 1)).unwrap()
        }
    }

    #[test]
    fn reads_only_months_and_years() {
        assert_eq!(Period::read("2027"), Some(Period::Year(2027)));
        assert_eq!(Period::read("2027-01"), Some(Period::Month(2027, 1)));
        for id in ["", "27", "2027-13", "2027-00", "2027-1", "+027", "2027-01-01", "é27"] {
            assert_eq!(Period::read(id), None, "{id}");
        }
    }

    #[test]
    fn opens_and_closes_when_the_owner_asked() {
        let window = |period: Period| (period.window().start().to_string(), period.window().end().to_string());
        assert_eq!(window(Period::Month(2027, 1)), ("2027-01-29".into(), "2027-02-03".into()));
        assert_eq!(window(Period::Month(2027, 2)), ("2027-02-26".into(), "2027-03-03".into()));
        assert_eq!(window(Period::Year(2027)), ("2027-12-25".into(), "2028-01-07".into()));
    }

    #[test]
    fn lists_what_is_open_then_what_is_past() {
        let pc = Pc::new();
        pc.play("2027-01-10", "steam:Thaw", 90);
        for (day, open) in [("2026-12-30", false), ("2027-01-02", false), ("2027-01-28", false), ("2027-01-29", true), ("2027-02-03", true), ("2027-02-04", false)] {
            pc.go_to(day);
            let list = pc.book.list();
            assert_eq!(!list.open.is_empty(), open, "{day}");
            assert_eq!(list.due.is_some(), open, "{day}");
            assert_eq!(!list.past.is_empty(), day == "2027-02-04", "{day}");
        }
        assert_eq!(pc.book.list().past, [PastRecap { id: "2027-01".into(), minutes: 90, game: "Thaw".into(), cover: None }]);
        assert_eq!(pc.book.get(Period::Month(2026, 12)), None, "Aether hadn't timed all of it");
        assert_eq!(pc.book.get(Period::Year(2027)), None, "it hasn't opened");
    }

    #[test]
    fn fills_the_window_once_and_the_year_goes_first() {
        let pc = Pc::new();
        pc.play("2027-12-10", "steam:Thaw", 90);
        pc.go_to("2027-12-30");
        let list = pc.book.list();
        assert_eq!((list.open, list.due), (vec!["2027".into(), "2027-12".into()], Some("2027".into())));
        pc.book.shown(Period::Year(2027));
        pc.book.shown(Period::Year(2027));
        assert_eq!(pc.book.list().due, Some("2027-12".into()));
        pc.book.shown(Period::Month(2027, 12));
        assert_eq!((pc.book.list().due, pc.book.list().open.len()), (None, 2));
    }

    #[test]
    fn sums_up_a_month() {
        let pc = Pc::new();
        // Two Sundays and a Wednesday.
        pc.play("2027-01-03", "steam:Thaw", 100);
        pc.play("2027-01-10", "steam:Both", 30);
        pc.play("2027-01-13", "epic:Both", 80);
        pc.play("2027-02-01", "epic:Diner", 500);
        pc.miss("steam:Thaw", at("2027-01-20", 0), at("2027-01-21", 0), 50);
        pc.miss("steam:Thaw", at("2027-01-30", 0), at("2027-02-01", 5), 70);
        pc.go_to("2027-01-30");
        let recap = pc.january();
        assert!(recap.so_far);
        assert_eq!((recap.minutes, recap.missed_minutes, recap.days, recap.game_count), (260, 50, 3, 2));
        let games: Vec<_> = recap.games.iter().map(|game| (game.name.as_str(), game.minutes, game.sessions)).collect();
        assert_eq!(games, [("Thaw", 150, 1), ("Both", 110, 2)]);
        assert_eq!(recap.stores, [RecapStore { store: Some(StoreId::Steam), minutes: 180 }, RecapStore { store: Some(StoreId::Epic), minutes: 80 }]);
        assert_eq!(recap.longest, Some(LongestSession { game: "Thaw".into(), minutes: 100, day: "2027-01-03".into() }));
        assert_eq!(recap.busiest_weekday, Some(6));
        let unlocked = recap.achievements.unwrap();
        assert_eq!((unlocked.count, unlocked.games, unlocked.rarest.unwrap().rarity), (3, 2, 4.0));
        assert!(recap.months.is_empty());
        pc.go_to("2027-02-01");
        assert!(!pc.january().so_far);
    }

    #[test]
    fn puts_right_a_saved_recap_with_the_wrong_rarest() {
        let pc = Pc::new();
        pc.play("2027-01-03", "steam:Thaw", 100);
        pc.go_to("2027-03-01");
        let right = pc.january();
        let mut wrong = right.clone();
        wrong.minutes = 7;
        wrong.achievements.as_mut().unwrap().rarest = Some(RarestAchievement { name: "Common".into(), game: "Thaw".into(), rarity: 0.0 });
        pc.book.save(&wrong);
        // Only the rarest changes. The rest is kept as it was.
        let expected = Recap { minutes: 7, ..right };
        assert_eq!(pc.january(), expected);
        assert_eq!(pc.book.saved(Period::Month(2027, 1)), Some(expected));
    }

    #[test]
    fn adds_up_the_last_7_days() {
        let pc = Pc::new();
        pc.play("2027-01-03", "steam:Thaw", 100);
        pc.play("2027-01-04", "steam:Both", 30);
        pc.play("2027-01-10", "epic:Both", 50);
        pc.play("2027-01-10", "steam:Thaw", 60);
        // The first could be from before the week.
        pc.miss("steam:Thaw", at("2027-01-03", 20), at("2027-01-05", 0), 70);
        pc.miss("steam:Thaw", at("2027-01-06", 0), at("2027-01-07", 0), 40);
        pc.go_to("2027-01-10");
        let week = pc.book.week();
        let days: Vec<_> = week.days.iter().map(|one| (one.day.as_str(), one.minutes)).collect();
        assert_eq!(days, [("2027-01-04", 30), ("2027-01-05", 0), ("2027-01-06", 0), ("2027-01-07", 0), ("2027-01-08", 0), ("2027-01-09", 0), ("2027-01-10", 110)]);
        assert_eq!((week.minutes, week.missed_minutes, week.game_count, week.most.as_deref(), week.since), (180, 40, 2, Some("Thaw"), None));
    }

    #[test]
    fn gives_every_day_of_the_last_year() {
        let pc = Pc::new();
        lock(&pc.on_steam).push("Paint app");
        pc.library.scan_again();
        pc.play("2027-01-10", "epic:Both", 50);
        pc.play("2027-01-10", "steam:Thaw", 60);
        pc.play("2027-01-10", "steam:Paint app", 90);
        // A Wednesday.
        pc.go_to("2027-01-13");
        let year = pc.book.year();
        assert_eq!((year.days.len(), year.days[0].day.as_str(), year.since.as_deref()), (52 * 7 + 3, "2026-01-12", Some("2026-12-29")));
        let played: Vec<_> = year.days.iter().filter(|one| one.minutes > 0).map(|one| (one.day.as_str(), one.minutes, one.most.as_deref())).collect();
        assert_eq!(played, [("2026-12-29", 60, Some("Thaw")), ("2027-01-10", 110, Some("Thaw"))]);
        pc.go_to("2028-01-16");
        let year = pc.book.year();
        assert_eq!((year.days.len(), year.since, year.days.last().unwrap().day.as_str()), (53 * 7, None, "2028-01-16"));
    }

    #[test]
    fn gives_one_game_its_last_14_days() {
        let pc = Pc::new();
        pc.library.scan();
        pc.play("2026-12-31", "steam:Both", 20);
        pc.play("2027-01-01", "steam:Both", 30);
        pc.play("2027-01-14", "epic:Both", 50);
        pc.play("2027-01-14", "steam:Thaw", 60);
        pc.miss("steam:Both", at("2027-01-06", 0), at("2027-01-07", 0), 40);
        pc.miss("steam:Both", at("2026-12-30", 0), at("2027-01-02", 0), 70);
        pc.miss("steam:Thaw", at("2027-01-06", 0), at("2027-01-07", 0), 10);
        pc.go_to("2027-01-14");
        let days = pc.book.play_days("steam:Both");
        assert_eq!((days.minutes, days.missed_minutes, days.days.len(), days.since.as_deref()), (80, 40, 14, Some("2026-12-29")));
        let played: Vec<_> = days.days.iter().filter(|one| one.minutes > 0).map(|one| (one.day.as_str(), one.minutes)).collect();
        assert_eq!((days.days[0].day.as_str(), played), ("2027-01-01", vec![("2027-01-01", 30), ("2027-01-14", 50)]));
        let gone = pc.book.play_days("steam:Gone");
        assert_eq!((gone.minutes, gone.missed_minutes, gone.days.len()), (0, 0, 14));
    }

    #[test]
    fn lists_the_last_times_a_game_was_played() {
        let pc = Pc::new();
        pc.library.scan();
        pc.play("2026-12-31", "steam:Both", 20);
        pc.play("2027-01-02", "steam:Thaw", 60);
        pc.play("2027-01-03", "epic:Both", 50);
        pc.play("2027-01-04", "steam:Both", 0);
        let history = pc.book.play_days("steam:Both").history;
        assert_eq!(history.iter().map(|one| one.minutes).collect::<Vec<_>>(), [50, 20], "newest first, from any store, without the one that was too short");
        assert!(history[0].started > history[1].started);
        for day in 1..=25 {
            pc.play(&format!("2027-02-{day:02}"), "steam:Both", 5);
            pc.play(&format!("2027-03-{day:02}"), "epic:Both", 5);
        }
        let history = pc.book.play_days("steam:Both").history;
        assert_eq!((history.len(), history.iter().any(|one| one.minutes == 50)), (MOST_PLAYS as usize, false));
        assert!(pc.book.play_days("steam:Gone").history.is_empty());
    }

    /// A session from and to these times, which Aether timed for this many minutes.
    fn open_from(pc: &Pc, copy: &str, from: i64, to: i64, minutes: i64) {
        pc.db.with(|db| db.execute("INSERT INTO session (game, started, seen, seconds, finished, copy, name) VALUES (?1, ?2, ?3, ?4, 1, ?1, 'x')", (copy, from, to, minutes * 60))).unwrap();
    }

    #[test]
    fn knows_when_in_the_day_a_game_is_played() {
        let pc = Pc::new();
        pc.library.scan();
        // 18:00 to 18:50, from both stores.
        pc.play("2027-01-03", "steam:Both", 30);
        pc.play("2027-01-04", "epic:Both", 20);
        open_from(&pc, "steam:Both", at("2027-01-05", 11) + 20 * MINUTE, at("2027-01-05", 12) + 10 * MINUTE, 50);
        open_from(&pc, "steam:Both", at("2027-01-05", 22), at("2027-01-06", 1), 180);
        // The PC was asleep for some of it.
        open_from(&pc, "steam:Both", at("2027-01-07", 6), at("2027-01-07", 16), 60);
        open_from(&pc, "steam:Thaw", at("2027-01-08", 6), at("2027-01-08", 7), 60);
        assert_eq!(pc.book.play_days("steam:Both").times, DayParts { morning: 40, afternoon: 10, evening: 110, night: 120 });
        assert_eq!(pc.book.play_days("steam:Gone").times, DayParts::default());
    }

    #[test]
    fn finds_the_most_days_in_a_row() {
        let pc = Pc::new();
        lock(&pc.on_steam).push("Paint app");
        pc.library.scan_again();
        for day in ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-03", "2027-01-04"] {
            pc.play(day, "steam:Thaw", 5);
        }
        pc.play("2027-01-02", "steam:Paint app", 90);
        open_from(&pc, "steam:Paint app", at("2027-01-02", 2), at("2027-01-02", 3), 60);
        open_from(&pc, "steam:Thaw", at("2027-01-04", 4), at("2027-01-04", 6), 120);
        pc.go_to("2027-01-10");
        assert_eq!(pc.book.habits(), Habits { days_in_a_row: 4, after_midnight: 60, before_eight: 60 }, "it goes over the new year, and an app doesn't fill the gap");
        let broken = RecapBook::new(Database::unavailable(), Arc::clone(&pc.library), time::real_clock());
        assert_eq!(broken.habits(), Habits::default());
    }

    #[test]
    fn says_if_aether_began_timing_during_the_week() {
        let pc = Pc::new();
        pc.go_to("2027-01-04");
        assert_eq!(pc.book.week().since, None, "it was the first of the 7 days, so none are missing");
        pc.go_to("2026-12-30");
        let week = pc.book.week();
        assert_eq!((week.minutes, week.since.as_deref()), (60, Some("2026-12-29")));
        pc.go_to("2027-03-01");
        let week = pc.book.week();
        assert_eq!((week.minutes, week.days.len(), week.game_count, week.most, week.since), (0, 7, 0, None, None));
        let broken = RecapBook::new(Database::unavailable(), Arc::clone(&pc.library), time::real_clock());
        assert_eq!((broken.week().minutes, broken.week().days.len()), (0, 7));
    }

    #[test]
    fn leaves_apps_out_of_the_week() {
        let pc = Pc::new();
        lock(&pc.on_steam).push("Paint app");
        pc.library.scan_again();
        pc.play("2027-01-10", "steam:Paint app", 90);
        pc.miss("steam:Paint app", at("2027-01-08", 0), at("2027-01-09", 0), 40);
        pc.go_to("2027-01-10");
        assert_eq!((pc.book.week().minutes, pc.book.week().game_count), (0, 0));
    }

    #[test]
    fn a_year_has_each_month() {
        let pc = Pc::new();
        pc.play("2027-01-03", "steam:Thaw", 100);
        pc.play("2027-03-03", "epic:Diner", 40);
        pc.miss("steam:Thaw", at("2027-03-20", 0), at("2027-03-21", 0), 50);
        pc.miss("steam:Thaw", at("2027-05-30", 0), at("2027-06-02", 0), 70);
        pc.go_to("2027-12-26");
        let year = pc.book.get(Period::Year(2027)).unwrap();
        assert_eq!(year.months, [100, 0, 90, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
        assert_eq!(year.minutes, 260);
    }

    #[test]
    fn keeps_a_past_one_as_it_was() {
        let pc = Pc::new();
        pc.play("2027-01-03", "steam:Thaw", 100);
        pc.go_to("2027-02-04");
        let before = pc.january();
        lock(&pc.on_steam).clear();
        pc.library.scan_again();
        assert_eq!(pc.january(), before);
    }

    #[test]
    fn names_a_game_that_has_left_the_library() {
        let pc = Pc::new();
        pc.play("2027-01-03", "gog:Gone", 100);
        pc.go_to("2027-01-31");
        let recap = pc.january();
        assert_eq!((recap.games[0].name.as_str(), recap.stores[0].store), ("Gone", Some(StoreId::Gog)));
        assert_eq!(recap.achievements, None);
    }

    #[test]
    fn says_nothing_without_a_store_or_a_database() {
        let pc = Pc::new();
        pc.db.with(|db| db.execute_batch("INSERT INTO session VALUES ('steam:Both', 5, 6, 6000, 1, NULL, NULL); INSERT INTO session_day VALUES ('steam:Both', 5, '2027-01-04', 6000)")).unwrap();
        pc.go_to("2027-01-31");
        assert_eq!(pc.january().stores, [RecapStore { store: None, minutes: 100 }], "it could be either copy");
        let broken = RecapBook::new(Database::unavailable(), Arc::clone(&pc.library), time::real_clock());
        assert_eq!(broken.list(), Recaps::default());
        assert_eq!(broken.get(Period::Month(2027, 1)), None);
    }

    #[test]
    fn keeps_sessions_timed_by_an_older_aether() {
        let folder = tempfile::tempdir().unwrap();
        let file = folder.path().join("aether.db");
        let started = at("2026-12-29", 18);
        let old = Database::open(&file).unwrap();
        old.with(|db| {
            db.execute_batch("DROP TABLE session_day; DROP TABLE store_total; DROP TABLE missed; DROP TABLE recap; DROP TABLE favourite; DROP TABLE collection; DROP TABLE collection_copy; DROP TABLE wish; DROP TABLE wish_copy; DROP TABLE hidden_copy; DROP TABLE pinned_copy; DROP TABLE listed_copy; DROP TABLE joined_copy; DROP TABLE trophy; DROP TABLE own_file; DROP TABLE seen_copy; DROP TABLE seen_source; DROP TABLE stardust; DROP TABLE nimbus_item; DROP TABLE review; DROP TABLE review_copy; ALTER TABLE session DROP COLUMN copy; ALTER TABLE session DROP COLUMN name; PRAGMA user_version = 12")?;
            db.execute("INSERT INTO session VALUES ('steam:Thaw', ?, ?, 600, 1)", (started, started + 10 * MINUTE))
        })
        .unwrap();
        drop(old);
        let days: (String, i64) = Database::open(&file).unwrap().with(|db| db.query_row("SELECT day, seconds FROM session_day", [], |row| Ok((row.get(0)?, row.get(1)?)))).unwrap();
        assert_eq!(days, ("2026-12-29".into(), 600));
    }
}
