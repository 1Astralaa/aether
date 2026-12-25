//! Steam keeps a short record of every app it knows about, split across 256 files in
//! appcache/appinfo. The record says whether something is a game, an application or a tool.
//!
//! The format isn't documented. This was worked out from real files in December 2026:
//!
//!   header   44 bytes: magic, universe, file number, file count, records, record table size,
//!            number of names, size of names, size of data, 8 bytes not used here
//!   records  80 bytes each, starting with app id, position in the data and size
//!   names    each ends with a zero byte
//!   data     per app: 20 bytes not used here, then nested values whose names are positions in the list

use std::path::Path;

use super::binary::Bytes;
use crate::stores::files::read_bytes;
use crate::{Error, Result};

const MAGIC: u32 = 0x0756_442a;
const HEADER_SIZE: usize = 44;
const RECORD_SIZE: usize = 80;
const LARGEST: u64 = 256 * 1024 * 1024;

const GROUP: u8 = 0;
const TEXT: u8 = 1;
const GROUP_END: u8 = 8;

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

/// The app's type in lower case, such as "game", or None if the file doesn't say. Fails if the file is damaged.
pub fn find_app_type(file: &[u8], app_id: u32) -> Result<Option<String>> {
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
        return read_type(from(file, start + 20)?.take(size)?, &names);
    }
    Ok(None)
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
        let name = names.get(u32::from_le_bytes(values.four()?) as usize).ok_or(Error::Other("A value has no name."))?;
        let name = String::from_utf8_lossy(name).to_lowercase();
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

/// None when Steam's record is missing or can't be read. The caller then has to judge by name.
pub fn read_app_type(steam_folder: &Path, app_id: u32) -> Option<String> {
    let file = steam_folder.join("appcache").join("appinfo").join(format!("appinfo_{:02x}.vdf", file_number(app_id)));
    find_app_type(&read_bytes(&file, LARGEST).ok()?, app_id).ok()?
}
