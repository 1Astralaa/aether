//! Steam's binary version of its text format, used for achievements. Each value is a byte for its kind,
//! a name that ends with a zero byte, then the value. A group runs until its end byte.

use super::vdf::{Group, Reading};
use crate::{Error, Result};

const GROUP: u8 = 0;
const TEXT: u8 = 1;
const INTEGER: u8 = 2;
const FLOAT: u8 = 3;
const GROUP_END: u8 = 8;

/// Reads a file from the start, and fails instead of going past the end.
pub struct Bytes<'a>(pub &'a [u8]);

impl<'a> Bytes<'a> {
    pub fn take(&mut self, count: usize) -> Result<&'a [u8]> {
        let (taken, rest) = self.0.split_at_checked(count).ok_or(Error::Other("The file ends too early."))?;
        self.0 = rest;
        Ok(taken)
    }

    pub fn four(&mut self) -> Result<[u8; 4]> {
        self.take(4)?.try_into().map_err(|_| Error::Other("The file ends too early."))
    }

    pub fn byte(&mut self) -> Result<u8> {
        Ok(self.take(1)?[0])
    }

    /// Text that ends with a zero byte.
    pub fn text(&mut self) -> Result<String> {
        let length = self.0.iter().position(|byte| *byte == 0).ok_or(Error::Other("Some text never ends."))?;
        let text = String::from_utf8_lossy(self.take(length)?).into_owned();
        self.take(1)?;
        Ok(text)
    }

    /// Passes over a kind of value Aether has no use for.
    pub fn skip(&mut self, kind: u8) -> Result<()> {
        let size = match kind {
            INTEGER | FLOAT | 4 | 6 => 4,
            7 | 10 => 8,
            _ => return Err(Error::Other("Unknown kind of value.")),
        };
        self.take(size).map(drop)
    }
}

/// Gives the same result as `parse_vdf`, with numbers written out as text. Fails if the file is damaged.
pub fn parse_binary(file: &[u8]) -> Result<Group> {
    let mut file = Bytes(file);
    let mut reading = Reading::default();
    loop {
        let kind = file.byte()?;
        if kind == GROUP_END {
            match reading.end() {
                Some(root) => return Ok(root),
                None => continue,
            }
        }
        let name = file.text()?.to_lowercase();
        match kind {
            GROUP => reading.start(name)?,
            TEXT => reading.add(name, file.text()?),
            INTEGER => reading.add(name, i32::from_le_bytes(file.four()?).to_string()),
            FLOAT => reading.add(name, f64::from(f32::from_le_bytes(file.four()?)).to_string()),
            _ => file.skip(kind)?,
        }
    }
}
