//! Steam keeps a short record of every app it knows about, split across 256 files in
//! appcache/appinfo. The record says whether something is a game, an application or a tool, and how big each
//! part of it is.
//!
//! The format isn't documented. This was worked out from real files in December 2026:
//!
//!   header   44 bytes: magic, universe, file number, file count, records, record table size,
//!            number of names, size of names, size of data, 8 bytes not used here
//!   records  80 bytes each, starting with app id, position in the data and size
//!   names    each ends with a zero byte
//!   data     per app: 20 bytes not used here, then nested values whose names are positions in the list

use std::collections::{HashMap, HashSet};
use std::path::Path;

use super::binary::Bytes;
use super::vdf::{Group, Reading};
use crate::makers::Makers;
use crate::shared::InstallSize;
use crate::shop::tags::from_steam;
use crate::stores::files::read_bytes;
use crate::{Error, Result};

const MAGIC: u32 = 0x0756_442a;
const HEADER_SIZE: usize = 44;
const RECORD_SIZE: usize = 80;
const LARGEST: u64 = 256 * 1024 * 1024;

const GROUP: u8 = 0;
const TEXT: u8 = 1;
const INTEGER: u8 = 2;
const GROUP_END: u8 = 8;
const BIG_NUMBERS: [u8; 2] = [7, 10];

/// Steam's own shared parts, such as DirectX. Most PCs have them already.
const SHARED_PARTS: &str = "228980";

/// Which of the 256 files holds an app: the last byte of the id after mixing (MurmurHash3's final step).
pub fn file_number(app_id: u32) -> u8 {
    let mut hash = app_id;
    hash ^= hash >> 16;
    hash = hash.wrapping_mul(0x85eb_ca6b);
    hash ^= hash >> 13;
    hash = hash.wrapping_mul(0xc2b2_ae35);
    hash ^= hash >> 16;
    hash as u8
}

fn from(file: &[u8], at: usize) -> Result<Bytes<'_>> {
    file.get(at..).map(Bytes).ok_or(Error::Other("The file ends too early."))
}

fn number(file: &[u8], at: usize) -> Result<usize> {
    Ok(u32::from_le_bytes(from(file, at)?.four()?) as usize)
}

/// One app's values, and the list of names they use. None if the file doesn't have the app.
type Record<'a> = Option<(&'a [u8], Vec<&'a [u8]>)>;

fn find_record(file: &[u8], app_id: u32) -> Result<Record<'_>> {
    if number(file, 0)? != MAGIC as usize {
        return Err(Error::Other("Not a format Aether knows."));
    }
    let records = number(file, 16)?;
    let names_start = HEADER_SIZE + number(file, 20)?;
    let data_start = names_start + number(file, 28)?;
    for i in 0..records {
        let record = HEADER_SIZE + i * RECORD_SIZE;
        if number(file, record)? != app_id as usize {
            continue;
        }
        let names = from(file, names_start)?.take(data_start - names_start)?;
        let names: Vec<&[u8]> = names.split(|byte| *byte == 0).collect();
        let start = data_start + number(file, record + 4)?;
        let size = number(file, record + 8)?.checked_sub(20).ok_or(Error::Other("A record is too short."))?;
        return Ok(Some((from(file, start + 20)?.take(size)?, names)));
    }
    Ok(None)
}

fn name_of(values: &mut Bytes, names: &[&[u8]]) -> Result<String> {
    let name = names.get(u32::from_le_bytes(values.four()?) as usize).ok_or(Error::Other("A value has no name."))?;
    Ok(String::from_utf8_lossy(name).to_lowercase())
}

/// The app's type in lower case, such as "game", or None if the file doesn't say. Fails if the file is damaged.
pub fn find_app_type(file: &[u8], app_id: u32) -> Result<Option<String>> {
    find_record(file, app_id)?.map_or(Ok(None), |(values, names)| read_type(values, &names))
}

/// How big the app would be on this PC, or None if the file doesn't say. Fails if the file is damaged.
pub fn find_install_size(file: &[u8], app_id: u32) -> Result<Option<InstallSize>> {
    let Some((values, names)) = find_record(file, app_id)? else { return Ok(None) };
    let values = read_all(values, &names)?;
    Ok(values.group("appinfo").and_then(|app| app.group("depots")).and_then(add_up))
}

/// The app's tags, as ids from `shop/tags.rs`. Fails if the file is damaged.
pub fn find_tags(file: &[u8], app_id: u32) -> Result<Vec<&'static str>> {
    let Some((values, names)) = find_record(file, app_id)? else { return Ok(Vec::new()) };
    let values = read_all(values, &names)?;
    let Some(about) = values.group("appinfo").and_then(|app| app.group("common")) else { return Ok(Vec::new()) };
    // Tags are a numbered list. Ways to play are marks such as "category_2", which are on when they are 1.
    let tags = about.group("store_tags").into_iter().flat_map(|tags| tags.0.keys().filter_map(|place| tags.whole(place)));
    let marks = about.group("category").into_iter().flat_map(|marks| marks.0.keys().filter(|mark| marks.whole(mark) == Some(1)));
    let players = marks.filter_map(|mark| mark.strip_prefix("category_")?.parse().ok()).collect();
    Ok(from_steam(&tags.filter_map(|tag| u64::try_from(tag).ok()).collect::<HashSet<_>>(), &players))
}

/// Who made the app and who publishes it. Fails if the file is damaged.
pub fn find_makers(file: &[u8], app_id: u32) -> Result<Makers> {
    let Some((values, names)) = find_record(file, app_id)? else { return Ok(Makers::default()) };
    let values = read_all(values, &names)?;
    let mut makers = Makers::default();
    let Some(people) = values.group("appinfo").and_then(|app| app.group("common")).and_then(|about| about.group("associations")) else { return Ok(makers) };
    // Each one is a group with a type and a name. Series of games are in the same list.
    for (_, one) in people.groups() {
        let Some(name) = one.text("name").map(str::trim).filter(|name| !name.is_empty()) else { continue };
        match one.text("type") {
            Some("developer") => makers.developers.push(name.to_owned()),
            Some("publisher") => makers.publishers.push(name.to_owned()),
            _ => {}
        }
    }
    Ok(makers)
}

/// Walks the values until it reaches appinfo > common > type.
fn read_type(values: &[u8], names: &[&[u8]]) -> Result<Option<String>> {
    let mut groups: Vec<String> = Vec::new();
    let mut values = Bytes(values);
    while !values.0.is_empty() {
        let kind = values.byte()?;
        if kind == GROUP_END {
            groups.pop();
            continue;
        }
        let name = name_of(&mut values, names)?;
        match kind {
            GROUP => groups.push(name),
            TEXT => {
                let value = values.text()?;
                if name == "type" && groups == ["appinfo", "common"] {
                    return Ok(Some(value.to_lowercase()));
                }
            }
            _ => values.skip(kind)?,
        }
    }
    Ok(None)
}

/// Every value that could matter for a size, as nested groups.
fn read_all(values: &[u8], names: &[&[u8]]) -> Result<Group> {
    let mut reading = Reading::default();
    let mut values = Bytes(values);
    loop {
        let kind = values.byte()?;
        if kind == GROUP_END {
            match reading.end() {
                Some(root) => return Ok(root),
                None => continue,
            }
        }
        let name = name_of(&mut values, names)?;
        match kind {
            GROUP => reading.start(name)?,
            TEXT => reading.add(name, values.text()?),
            INTEGER => reading.add(name, i32::from_le_bytes(values.four()?).to_string()),
            kind if BIG_NUMBERS.contains(&kind) => {
                let (low, high) = (u32::from_le_bytes(values.four()?), u32::from_le_bytes(values.four()?));
                reading.add(name, (u64::from(high) << 32 | u64::from(low)).to_string());
            }
            _ => values.skip(kind)?,
        }
    }
}

/// Steam splits a game into parts, called depots. Some are only for other systems or languages, or for extras sold
/// separately. This adds up the ones a 64-bit Windows PC gets in English. None if any of those has no size,
/// because a total without it would be wrong.
fn add_up(depots: &Group) -> Option<InstallSize> {
    let mut total = InstallSize { bytes: 0, download_bytes: Some(0) };
    for (_, depot) in depots.groups().filter(|(id, depot)| id.bytes().all(|c| c.is_ascii_digit()) && is_for_this_pc(depot)) {
        let Some(public) = depot.group("manifests").and_then(|manifests| manifests.group("public")) else {
            // Borrowed from another app, whose record has the size. Otherwise it's a part that was never released.
            if depot.text("depotfromapp").is_some() {
                return None;
            }
            continue;
        };
        let bytes = |name: &str| public.whole(name).and_then(|bytes| u64::try_from(bytes).ok());
        total.bytes = total.bytes.checked_add(bytes("size")?)?;
        total.download_bytes = total.download_bytes.zip(bytes("download")).and_then(|(sum, more)| sum.checked_add(more));
    }
    (total.bytes > 0).then_some(InstallSize { download_bytes: total.download_bytes.filter(|bytes| *bytes > 0), ..total })
}

fn is_for_this_pc(depot: &Group) -> bool {
    let shared = depot.text("sharedinstall").is_some_and(|shared| shared != "0") || depot.text("depotfromapp") == Some(SHARED_PARTS);
    let extra = depot.text("dlcappid").is_some();
    let fits = depot.group("config").is_none_or(|only| {
        // Blank means it's for everyone.
        let allows = |name: &str, wanted: &str| only.text(name).is_none_or(|list| list.is_empty() || list.split(',').any(|one| one.trim() == wanted));
        allows("oslist", "windows") && allows("osarch", "64") && allows("language", "english") && allows("lowviolence", "0")
    });
    !shared && !extra && fits
}

fn read_file(steam_folder: &Path, app_id: u32) -> Option<Vec<u8>> {
    let file = steam_folder.join("appcache").join("appinfo").join(format!("appinfo_{:02x}.vdf", file_number(app_id)));
    read_bytes(&file, LARGEST).ok()
}

/// None when Steam's record is missing or can't be read. The caller then has to judge by name.
pub fn read_app_type(steam_folder: &Path, app_id: u32) -> Option<String> {
    find_app_type(&read_file(steam_folder, app_id)?, app_id).ok()?
}

/// None when Steam's record is missing, can't be read or has no size.
pub fn read_install_size(steam_folder: &Path, app_id: u32) -> Option<InstallSize> {
    find_install_size(&read_file(steam_folder, app_id)?, app_id).ok()?
}

/// Empty when Steam's record is missing or can't be read.
pub fn read_tags(steam_folder: &Path, app_id: u32) -> Vec<&'static str> {
    read_file(steam_folder, app_id).and_then(|file| find_tags(&file, app_id).ok()).unwrap_or_default()
}

/// The same for many apps at once.
pub fn read_all_tags(steam_folder: &Path, app_ids: impl IntoIterator<Item = u32>) -> HashMap<u32, Vec<&'static str>> {
    read_each(steam_folder, app_ids, |file, id| find_tags(file, id).ok().filter(|tags| !tags.is_empty()))
}

/// Each of Steam's files holds many apps, so each is only opened once.
fn read_each<T>(steam_folder: &Path, app_ids: impl IntoIterator<Item = u32>, find: impl Fn(&[u8], u32) -> Option<T>) -> HashMap<u32, T> {
    let mut by_file: HashMap<u8, Vec<u32>> = HashMap::new();
    for id in app_ids {
        by_file.entry(file_number(id)).or_default().push(id);
    }
    let mut found = HashMap::new();
    for ids in by_file.into_values() {
        let Some(file) = read_file(steam_folder, ids[0]) else { continue };
        found.extend(ids.into_iter().filter_map(|id| Some((id, find(&file, id)?))));
    }
    found
}

/// Empty when Steam's record is missing or can't be read.
pub fn read_makers(steam_folder: &Path, app_id: u32) -> Makers {
    read_file(steam_folder, app_id).and_then(|file| find_makers(&file, app_id).ok()).unwrap_or_default()
}

/// The same for many apps at once.
pub fn read_all_makers(steam_folder: &Path, app_ids: impl IntoIterator<Item = u32>) -> HashMap<u32, Makers> {
    read_each(steam_folder, app_ids, |file, id| find_makers(file, id).ok().filter(|makers| *makers != Makers::default()))
}
