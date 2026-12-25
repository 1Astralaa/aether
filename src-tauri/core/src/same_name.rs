use std::sync::LazyLock;

use regex::Regex;
use unicode_normalization::UnicodeNormalization;

/// Two copies are the same game only when their names match, apart from capitals, accents, trademark signs and punctuation.
/// "Standard Edition", "(PC)" and "(Windows)" are left off, because only some stores write them. Other editions are different things to buy.
pub fn same_name(name: &str) -> String {
    static PLATFORM: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)\s*\((PC|Windows)\)\s*$").unwrap());
    static STANDARD: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)(\S)[\s:–—-]+Standard Edition\s*$").unwrap());
    static ACCENTS: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\p{M}").unwrap());
    static OTHERS: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[^\p{L}\p{N}+]+").unwrap());

    let name = name.replace(['™', '®', '©'], "");
    let name = PLATFORM.replace(&name, "");
    let name: String = STANDARD.replace(&name, "$1").nfd().collect();
    let name = ACCENTS.replace_all(&name, "").to_lowercase().replace('&', " and ").replace(['\'', '’'], "");
    OTHERS.replace_all(&name, " ").trim().to_owned()
}

#[cfg(test)]
mod tests {
    use super::same_name;

    #[test]
    fn matches_names_carefully() {
        assert_eq!(same_name("Tést Game®: One"), same_name("test game one"));
        assert_ne!(same_name("Test Game 2"), same_name("Test Game"));
        for name in ["Test Game Standard Edition", "Test Game - Standard Edition", "Test Game™ (PC)", "Test Game (Windows)"] {
            assert_eq!(same_name(name), "test game");
        }
        assert_eq!(same_name("Test Game Deluxe Edition"), "test game deluxe edition");
        assert_eq!(same_name("Standard Edition"), "standard edition");
        assert_ne!(same_name("Test Game Deluxe"), same_name("Test Game"));
        assert_eq!(same_name("One & Game"), "one and game");
    }
}
