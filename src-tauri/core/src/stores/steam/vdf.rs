//! Steam's text format: quoted names, each followed by a quoted value or a group in braces.

use std::path::Path;

use indexmap::IndexMap;

use crate::stores::files::read_bytes;
use crate::{Error, Result};

const MAX_DEPTH: usize = 32;
const MAX_FILE_SIZE: u64 = 4 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq)]
pub enum Entry {
    Text(String),
    Group(Group),
}

/// Names are in lower case, because Steam has changed their capitals over time.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Group(pub IndexMap<String, Entry>);

impl Group {
    pub fn group(&self, name: &str) -> Option<&Self> {
        match self.0.get(name) {
            Some(Entry::Group(group)) => Some(group),
            _ => None,
        }
    }

    pub fn text(&self, name: &str) -> Option<&str> {
        match self.0.get(name) {
            Some(Entry::Text(text)) => Some(text),
            _ => None,
        }
    }

    /// A number written as text. Blank counts as 0, as Steam means it.
    pub fn number(&self, name: &str) -> Option<f64> {
        let text = self.text(name)?.trim();
        if text.is_empty() { Some(0.0) } else { text.parse().ok().filter(|number: &f64| number.is_finite()) }
    }

    pub fn whole(&self, name: &str) -> Option<i64> {
        self.number(name).filter(|number| number.fract() == 0.0 && number.abs() < 9e15).map(|number| number as i64)
    }

    /// Every group inside this one.
    pub fn groups(&self) -> impl Iterator<Item = (&String, &Self)> {
        self.0.iter().filter_map(|(name, entry)| match entry {
            Entry::Group(group) => Some((name, group)),
            Entry::Text(_) => None,
        })
    }
}

/// Groups that are still being read, the innermost last.
pub struct Reading {
    open: Vec<(String, Group)>,
}

impl Default for Reading {
    fn default() -> Self {
        Self { open: vec![(String::new(), Group::default())] }
    }
}

impl Reading {
    pub fn add(&mut self, name: String, value: String) {
        if let Some((_, group)) = self.open.last_mut() {
            group.0.insert(name, Entry::Text(value));
        }
    }

    pub fn start(&mut self, name: String) -> Result<()> {
        if self.open.len() > MAX_DEPTH {
            return Err(Error::Other("Too many groups inside each other."));
        }
        self.open.push((name, Group::default()));
        Ok(())
    }

    /// Gives the whole thing back once the outermost group ends.
    pub fn end(&mut self) -> Option<Group> {
        let (name, group) = self.open.pop()?;
        match self.open.last_mut() {
            Some((_, outer)) => {
                outer.0.insert(name, Entry::Group(group));
                None
            }
            None => Some(group),
        }
    }

    pub fn depth(&self) -> usize {
        self.open.len()
    }
}

/// Fails if the text is damaged.
pub fn parse_vdf(text: &str) -> Result<Group> {
    let mut reading = Reading::default();
    let mut name: Option<String> = None;
    let mut rest = text.strip_prefix('\u{feff}').unwrap_or(text).chars().peekable();
    while let Some(next) = rest.next() {
        match next {
            space if space.is_whitespace() => {}
            '/' if rest.next_if_eq(&'/').is_some() => while rest.next_if(|c| *c != '\n').is_some() {},
            '"' => {
                let value = quoted(&mut rest)?;
                match name.take() {
                    Some(name) => reading.add(name, value),
                    None => name = Some(value.to_lowercase()),
                }
            }
            '{' => reading.start(name.take().ok_or(Error::Other("A group has no name."))?)?,
            '}' if name.is_none() && reading.depth() > 1 => {
                reading.end();
            }
            '}' => return Err(Error::Other("A group ends in the wrong place.")),
            _ => return Err(Error::Other("Unexpected text.")),
        }
    }
    if name.is_some() || reading.depth() > 1 {
        return Err(Error::Other("The file ends too early."));
    }
    Ok(reading.end().unwrap_or_default())
}

fn quoted(rest: &mut impl Iterator<Item = char>) -> Result<String> {
    const UNFINISHED: Error = Error::Other("Some text never ends.");
    let mut value = String::new();
    loop {
        match rest.next().ok_or(UNFINISHED)? {
            '"' => return Ok(value),
            '\\' => value.push(match rest.next().ok_or(UNFINISHED)? {
                'n' => '\n',
                't' => '\t',
                other => other,
            }),
            other => value.push(other),
        }
    }
}

pub fn read_vdf(file: &Path) -> Result<Group> {
    parse_vdf(&String::from_utf8_lossy(&read_bytes(file, MAX_FILE_SIZE)?))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_groups_escapes_comments_and_any_capitals() {
        let root = parse_vdf("// note\n\"AppState\"\n{\n\"Path\"\t\"D:\\\\Games \\\"x\\\"\"\n\"Inner\" { \"a\" \"\" }\n}").unwrap();
        let app = root.group("appstate").unwrap();
        assert_eq!(app.text("path"), Some("D:\\Games \"x\""));
        assert_eq!(app.group("inner").unwrap().text("a"), Some(""));
    }

    #[test]
    fn refuses_damaged_text() {
        let deep = "\"a\" {".repeat(40);
        for damaged in ["\"a\" {", "\"a\"", "{ }", "\"a\" \"b\" }", "\"a\" \"unfinished", "loose words", "\"a\" { \"b\" }", "/ \"a\" \"b\"", &deep] {
            assert!(parse_vdf(damaged).is_err(), "{damaged}");
        }
    }
}
