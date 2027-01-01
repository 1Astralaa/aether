//! Who made a game and who publishes it. Stores write one company's name in different ways.

use std::collections::{BTreeMap, HashMap};

use serde::{Deserialize, Serialize};

use crate::same_name::same_name;

/// As the store writes their names.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Makers {
    pub developers: Vec<String>,
    pub publishers: Vec<String>,
}

impl Makers {
    /// Fills in whichever of the two isn't known yet.
    pub fn or(self, other: Self) -> Self {
        let first = |known: Vec<String>, spare| if known.is_empty() { spare } else { known };
        Self { developers: first(self.developers, other.developers), publishers: first(self.publishers, other.publishers) }
    }

    /// `maker` is from `same_maker`.
    pub fn developed_by(&self, maker: &str) -> bool {
        self.developers.iter().any(|name| same_maker(name) == maker)
    }

    pub fn published_by(&self, maker: &str) -> bool {
        self.publishers.iter().any(|name| same_maker(name) == maker)
    }

    /// How this store writes the maker's name, or None if it isn't one of these.
    pub fn spelling(&self, maker: &str) -> Option<&str> {
        self.developers.iter().chain(&self.publishers).find(|name| same_maker(name) == maker).map(String::as_str)
    }
}

/// The kinds of company that only some stores write after a name.
const COMPANY: [&str; 17] = ["inc", "incorporated", "llc", "ltd", "limited", "co", "corp", "corporation", "gmbh", "ag", "ab", "oy", "bv", "srl", "sas", "plc", "pty"];

/// The same for "CAPCOM Co., Ltd." and "Capcom". Empty only if there is no name.
pub fn same_maker(name: &str) -> String {
    let plain = same_name(name);
    let mut words: Vec<&str> = plain.split(' ').collect();
    while words.len() > 1 && words.last().is_some_and(|word| COMPANY.contains(word)) {
        words.pop();
    }
    // A name can be nothing but signs.
    if plain.is_empty() { name.trim().to_lowercase() } else { words.join(" ") }
}

/// The one name to list each game under: its first developer, or its first publisher if only that is known. One company is
/// written the same way for every game, however each store writes it.
pub fn headings(games: HashMap<String, Makers>) -> HashMap<String, String> {
    let chosen: Vec<(String, String, String)> = games
        .into_iter()
        .filter_map(|(id, makers)| {
            let name = makers.developers.into_iter().chain(makers.publishers).find(|name| !name.trim().is_empty())?;
            Some((id, same_maker(&name), name))
        })
        .collect();
    let mut spellings: HashMap<&str, BTreeMap<&str, usize>> = HashMap::new();
    for (_, maker, name) in &chosen {
        *spellings.entry(maker).or_default().entry(name.trim()).or_default() += 1;
    }
    // The one most of them use, and the first by letter if it's even.
    let usual: HashMap<&str, &str> = spellings.into_iter().filter_map(|(maker, names)| Some((maker, names.into_iter().rev().max_by_key(|(_, times)| *times)?.0))).collect();
    chosen.iter().filter_map(|(id, maker, _)| Some((id.clone(), (*usual.get(maker.as_str())?).to_owned()))).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_one_company_written_in_different_ways() {
        for name in ["A Maker", "A MAKER Co., Ltd.", "a maker, Inc.", "A Maker™ LLC"] {
            assert_eq!(same_maker(name), "a maker");
        }
        assert_ne!(same_maker("A Maker Montreal"), same_maker("A Maker"));
        assert_eq!((same_maker("Limited"), same_maker(" ??? "), same_maker(" ")), ("limited".into(), "???".into(), String::new()));
    }

    #[test]
    fn lists_each_game_under_one_name_for_its_maker() {
        let game = |id: &str, developers: &[&str], publishers: &[&str]| (id.to_owned(), Makers { developers: developers.iter().map(|name| (*name).into()).collect(), publishers: publishers.iter().map(|name| (*name).into()).collect() });
        let found = headings(HashMap::from([
            game("a", &["A Maker", "Helper"], &["Big"]),
            game("b", &["A MAKER Co., Ltd."], &[]),
            game("c", &[" "], &["A Maker"]),
            game("d", &["Other"], &["A Maker"]),
            game("e", &[], &[]),
            game("f", &["Even Inc"], &[]),
            game("g", &["Even"], &[]),
        ]));
        let expected = [("a", "A Maker"), ("b", "A Maker"), ("c", "A Maker"), ("d", "Other"), ("f", "Even"), ("g", "Even")];
        assert_eq!(found, expected.map(|(id, name)| (id.to_owned(), name.to_owned())).into());
    }

    #[test]
    fn fills_in_only_what_is_missing() {
        let makers = |developers: &[&str], publishers: &[&str]| Makers { developers: developers.iter().map(|name| (*name).into()).collect(), publishers: publishers.iter().map(|name| (*name).into()).collect() };
        assert_eq!(makers(&["One"], &[]).or(makers(&["Two"], &["Three"])), makers(&["One"], &["Three"]));
        let both = makers(&["One"], &["Three Ltd"]);
        assert!(both.developed_by("one") && !both.published_by("one") && both.published_by("three"));
        assert_eq!((both.spelling("three"), both.spelling("four")), (Some("Three Ltd"), None));
    }
}
