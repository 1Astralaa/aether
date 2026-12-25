//! The tags Aether knows, such as Roguelike, and what each store calls them. The stores use hundreds between them,
//! so this is a short list of the ones people look for. Their names are in `src/renderer/lib/tags.ts`, in the same order.

use std::collections::HashSet;

use serde_json::Value;

use crate::json::{at, list, whole};

pub struct Tag {
    pub id: &'static str,
    /// Steam's numbers for the tags its players give games. Any of them counts.
    pub steam: &'static [u32],
    /// Steam's numbers for the ways a game can be played, which its makers choose.
    pub steam_players: &'static [u32],
    pub gog: Gog,
    /// One of Microsoft's broad types of game, or empty.
    pub xbox: &'static str,
    /// Microsoft's names for what a game can do.
    pub xbox_can: &'static [&'static str],
}

/// GOG keeps three separate lists. Asking for one from each gives games with all of them.
pub struct Gog {
    pub feature: &'static str,
    pub genre: &'static str,
    /// Any of these counts.
    pub tags: &'static [&'static str],
}

const fn tag(id: &'static str, steam: &'static [u32], gog: &'static [&'static str]) -> Tag {
    Tag { id, steam, steam_players: &[], gog: Gog { feature: "", genre: "", tags: gog }, xbox: "", xbox_can: &[] }
}

const fn genre(id: &'static str, steam: &'static [u32], gog: &'static str, gog_tags: &'static [&'static str], xbox: &'static str) -> Tag {
    Tag { xbox, gog: Gog { feature: "", genre: gog, tags: gog_tags }, ..tag(id, steam, &[]) }
}

/// From each store's own lists in December 2026. Broader tags come before narrower ones of the same kind.
pub static TAGS: &[Tag] = &[
    Tag { steam_players: &[2], gog: Gog { feature: "single", genre: "", tags: &[] }, xbox_can: &["SinglePlayer"], ..tag("singleplayer", &[4182], &[]) },
    Tag {
        steam_players: &[1, 9, 20, 24, 27, 36, 37, 38, 39, 47, 48, 49],
        gog: Gog { feature: "multi", genre: "", tags: &["multiplayer"] },
        xbox_can: &[
            "XblOnlineMultiPlayer",
            "XblLocalMultiPlayer",
            "XblCrossPlatformMultiPlayer",
            "CrossPlatformMultiPlayer",
            "OnlineMultiplayerWithGold",
            "LocalMultiplayer",
            "XblOnlineCoop",
            "XblLocalCoop",
            "CoopSupportOnline",
            "CoopSupportLocal",
        ],
        ..tag("multiplayer", &[3859], &[])
    },
    Tag {
        steam_players: &[9, 38, 39, 48],
        gog: Gog { feature: "coop", genre: "", tags: &["local-co-op"] },
        xbox_can: &["XblOnlineCoop", "XblLocalCoop", "XblCrossPlatformCoop", "CrossPlatformCoOp", "CoopSupportOnline", "CoopSupportLocal"],
        ..tag("co-op", &[1685, 3841, 3843, 4508], &[])
    },
    Tag { steam_players: &[24, 37, 39], xbox_can: &["SharedSplitScreen"], ..tag("split-screen", &[10816], &["split-screen"]) },
    Tag { steam_players: &[36, 37, 47, 49], ..tag("pvp", &[1775], &[]) },
    Tag { steam_players: &[20], ..tag("mmo", &[128, 1754], &[]) },
    tag("battle-royale", &[176_981], &[]),
    genre("action", &[19], "action", &["action"], "Action & adventure"),
    genre("adventure", &[21], "adventure", &["adventure"], "Action & adventure"),
    genre("rpg", &[122], "rpg", &["role-playing"], "Role playing"),
    genre("shooter", &[1774], "shooter", &["shooter"], "Shooter"),
    genre("strategy", &[9], "strategy", &["strategy"], "Strategy"),
    genre("simulation", &[599], "simulation", &["simulation"], "Simulation"),
    genre("racing", &[699], "racing", &["racing"], "Racing & flying"),
    genre("sports", &[701], "sports", &["sports"], "Sports"),
    genre("puzzle", &[1664], "", &["puzzle"], "Puzzle & trivia"),
    genre("platformer", &[1625], "", &["platformer"], "Platformer"),
    genre("fighting", &[1743], "", &["fighting"], "Fighting"),
    genre("card-game", &[1666, 32322, 791_774], "", &["card-game", "deckbuilding"], "Card & board"),
    tag("fps", &[1663], &["fps"]),
    tag("third-person-shooter", &[3814], &[]),
    tag("roguelike", &[1716, 3959, 42804, 454_187, 1_091_588], &["roguelike", "roguelite"]),
    tag("souls-like", &[29482], &["souls-like"]),
    tag("metroidvania", &[1628], &["metroidvania"]),
    tag("jrpg", &[4434], &["jrpg"]),
    tag("hack-and-slash", &[1646], &["hack-and-slash"]),
    tag("turn-based", &[1677, 1741, 4325, 14139], &["turn-based"]),
    tag("rts", &[1676], &["rts"]),
    tag("tower-defence", &[1645], &["tower-defense"]),
    tag("city-builder", &[4328], &["city-builder"]),
    tag("farming", &[4520, 87918], &["farming"]),
    tag("visual-novel", &[3799], &["visual-novel"]),
    tag("point-and-click", &[1698], &["point-and-click"]),
    tag("rhythm", &[1752], &["rhythm"]),
    tag("party", &[7178], &["party-game"]),
    tag("open-world", &[1695], &["open-world"]),
    tag("survival", &[1662], &["survival"]),
    tag("sandbox", &[3810], &["sandbox"]),
    tag("crafting", &[1702], &["crafting"]),
    tag("base-building", &[7332], &["base-building"]),
    tag("stealth", &[1687], &["stealth"]),
    tag("story-rich", &[1742], &["story-rich"]),
    tag("horror", &[1667, 1721, 3978], &["horror", "psychological-horror", "survival-horror"]),
    tag("cosy", &[97376], &["cozy"]),
    tag("sci-fi", &[3942], &["sci-fi"]),
    tag("fantasy", &[1684], &["fantasy"]),
    tag("cyberpunk", &[4115], &["cyberpunk"]),
    tag("post-apocalyptic", &[3835], &["post-apocalyptic"]),
    tag("zombies", &[1659], &["zombies"]),
    tag("space", &[1755], &["space"]),
    tag("historical", &[3987], &["historical"]),
    tag("anime", &[4085], &[]),
    tag("pixel-graphics", &[3964], &["pixel-graphics"]),
    Tag { xbox_can: &["VREnabled"], ..tag("vr", &[21978], &["vr"]) },
    tag("indie", &[492], &["indie"]),
    tag("casual", &[597], &["casual"]),
];

/// The tag with this id, or None if Aether doesn't know it.
pub fn find(id: &str) -> Option<&'static Tag> {
    TAGS.iter().find(|tag| tag.id == id)
}

fn matching(is_one: impl Fn(&Tag) -> bool) -> Vec<&'static str> {
    TAGS.iter().filter(|tag| is_one(tag)).map(|tag| tag.id).collect()
}

/// From Steam's numbers for a game's tags and for the ways it can be played.
pub fn from_steam(tags: &HashSet<u64>, players: &HashSet<u64>) -> Vec<&'static str> {
    let any = |wanted: &[u32], found: &HashSet<u64>| wanted.iter().any(|number| found.contains(&u64::from(*number)));
    matching(|tag| any(tag.steam, tags) || any(tag.steam_players, players))
}

/// From a game in Steam's store.
pub fn on_steam(item: &Value) -> Vec<&'static str> {
    let numbers = |path| list(item, path).iter().filter_map(whole).collect();
    from_steam(&numbers("/tagids"), &numbers("/categories/supported_player_categoryids"))
}

/// From a game in GOG's catalogue.
pub fn on_gog(item: &Value) -> Vec<&'static str> {
    let has = |path: &str, wanted: &str| !wanted.is_empty() && list(item, path).iter().any(|one| at(one, "/slug") == wanted);
    matching(|tag| has("/features", tag.gog.feature) || has("/genres", tag.gog.genre) || tag.gog.tags.iter().any(|name| has("/tags", name)))
}

/// From a game in Microsoft's catalogue.
pub fn on_xbox(product: &Value) -> Vec<&'static str> {
    let is = |kind: &str| !kind.is_empty() && (at(product, "/Properties/Category") == kind || list(product, "/Properties/Categories").iter().any(|one| one == kind));
    let can = |name: &&str| list(product, "/Properties/Attributes").iter().any(|one| at(one, "/Name") == name);
    matching(|tag| is(tag.xbox) || tag.xbox_can.iter().any(can))
}

/// Every tag in either list once, in the usual order.
pub fn joined<'a>(lists: impl IntoIterator<Item = &'a [&'static str]>) -> Vec<&'static str> {
    let all: HashSet<&str> = lists.into_iter().flatten().copied().collect();
    matching(|tag| all.contains(tag.id))
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn reads_what_each_store_says_about_a_game() {
        let steam = json!({ "tagids": [3959, 1663, 999_999, "x"], "categories": { "supported_player_categoryids": [2, 38] } });
        assert_eq!(on_steam(&steam), ["singleplayer", "multiplayer", "co-op", "fps", "roguelike"]);
        let gog = json!({ "features": [{ "slug": "single" }, { "slug": "overlay" }], "genres": [{ "slug": "rpg" }], "tags": [{ "slug": "roguelite" }, null, { "slug": "" }] });
        assert_eq!(on_gog(&gog), ["singleplayer", "rpg", "roguelike"]);
        let xbox = json!({ "Properties": { "Category": "Shooter", "Categories": ["Shooter", "Strategy"], "Attributes": [{ "Name": "SharedSplitScreen" }, { "Name": "" }] } });
        assert_eq!(on_xbox(&xbox), ["split-screen", "shooter", "strategy"]);
        for nothing in [json!(null), json!({ "tagids": "x", "tags": 7, "Properties": [] })] {
            assert!(on_steam(&nothing).is_empty() && on_gog(&nothing).is_empty() && on_xbox(&nothing).is_empty());
        }
    }

    #[test]
    fn joins_tags_without_repeats() {
        assert_eq!(joined([&["fps", "action"][..], &["singleplayer", "fps"][..]]), ["singleplayer", "action", "fps"]);
        assert_eq!(TAGS.iter().map(|tag| tag.id).collect::<HashSet<_>>().len(), TAGS.len());
    }
}
