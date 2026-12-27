use indexmap::IndexMap;
use serde_json::Value;
use url::form_urlencoded;

use crate::json::{at, list, text, whole};
use crate::stores::{AccountAsk, OwnedGame};
use crate::{Error, Result, time};

/// Steam numbers people from here. The folder for each person on this PC is named with what is left over.
const FIRST_ACCOUNT: u64 = 76_561_197_960_265_728;
/// 2003, before Steam existed. It gives dates like this for games played before it kept them.
const BEFORE_STEAM: u64 = 1_041_379_200;
const LONGEST_NAME: usize = 300;

pub fn steam_id(account: &str) -> Option<String> {
    Some((FIRST_ACCOUNT + u64::from(account.parse::<u32>().ok()?)).to_string())
}

/// The other way round: the name of the folder for a person.
pub fn folder_name(steam_id: &str) -> Option<String> {
    let number = steam_id.parse::<u64>().ok()?.checked_sub(FIRST_ACCOUNT)?;
    Some(u32::try_from(number).ok().filter(|number| *number > 0)?.to_string())
}

/// Tidies a pasted key. The message never repeats it.
pub fn read_key(pasted: &str) -> Result<String> {
    let key = pasted.trim().to_uppercase();
    if key.len() == 32 && key.bytes().all(|c| c.is_ascii_hexdigit()) {
        return Ok(key);
    }
    Err(Error::Account("That doesn’t look like a Steam key. It should be 32 letters and numbers. Copy it again from Steam’s page.".into()))
}

fn owned_game(entry: &Value) -> Option<OwnedGame> {
    let number = |path: &str| whole(at(entry, path)).filter(|value| *value < 100_000_000_000);
    let id = number("/appid").filter(|id| (1..=u64::from(u32::MAX)).contains(id))?;
    let minutes = number("/playtime_forever");
    Some(OwnedGame {
        store_id: id.to_string(),
        name: text(entry, "/name")?.chars().take(LONGEST_NAME).collect(),
        minutes_played: minutes,
        // Steam leaves this out when it is none.
        minutes_two_weeks: minutes.map(|_| number("/playtime_2weeks").unwrap_or(0)),
        last_played: number("/rtime_last_played").filter(|played| *played > BEFORE_STEAM).and_then(|played| time::iso(played as i64 * 1000)),
    })
}

/// Steam's official list of what someone owns: https://partner.steamgames.com/doc/webapi/IPlayerService
pub fn owned_games(ask: AccountAsk, key: &str, account_id: &str) -> Result<Vec<OwnedGame>> {
    let options = form_urlencoded::Serializer::new(String::new())
        .extend_pairs([("steamid", account_id), ("include_appinfo", "true"), ("include_played_free_games", "true"), ("skip_unvetted_apps", "false")])
        .finish();
    // The key goes in a header, so it is never part of an address.
    let answer = ask(&format!("https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?{options}"), vec![("x-webapi-key", key.to_owned())])?;
    if !answer.ok() {
        return Err(Error::Account(
            match answer.status {
                401 | 403 => "Steam didn’t accept the key. Check it on Steam’s page, then connect again with the one shown there.",
                429 => "Steam asked Aether to slow down. Wait an hour, then try again.",
                _ => "Steam isn’t answering properly right now. Try again later.",
            }
            .into(),
        ));
    }
    let answer = answer.json().unwrap_or(Value::Null);
    let mut games: IndexMap<String, OwnedGame> = IndexMap::new();
    for game in list(&answer, "/response/games").iter().filter_map(owned_game) {
        games.entry(game.store_id.clone()).or_insert(game);
    }
    // Steam sends an empty answer instead of an error when it won't share the list.
    if games.is_empty() && whole(at(&answer, "/response/game_count")) != Some(0) {
        return Err(Error::Account("Steam didn’t share your games. Make the key while signed in to the same account you’re connecting, then try again.".into()));
    }
    Ok(games.into_values().collect())
}
