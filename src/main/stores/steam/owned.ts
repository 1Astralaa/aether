import { field, list, text } from '../../shop/feed.js';
import { AccountProblem, type AccountAsk, type OwnedGame } from '../adapter.js';

/** Steam numbers people from here. The folder for each person on this PC is named with what is left over. */
const FIRST_ACCOUNT = 76561197960265728n;
/** Before Steam existed. It gives dates like this for games played before it kept them. */
const BEFORE_STEAM = Date.UTC(2003, 0, 1) / 1000;
const LONGEST_NAME = 300;

export const steamId = (account: string) => String(FIRST_ACCOUNT + BigInt(account));

/** Tidies a pasted key. The message never repeats it. */
export function readKey(pasted: string): string {
  const key = pasted.trim().toUpperCase();
  if (!/^[0-9A-F]{32}$/.test(key)) throw new AccountProblem('That doesn’t look like a Steam key. It should be 32 letters and numbers. Copy it again from Steam’s page.');
  return key;
}

const whole = (value: unknown) => (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value < 1e11 ? value : null);

function ownedGame(entry: unknown): OwnedGame | null {
  const id = whole(field(entry, 'appid'));
  const name = text(entry, 'name');
  if (!id || id > 0xffffffff || !name) return null;
  const played = whole(field(entry, 'rtime_last_played')) ?? 0;
  const minutes = whole(field(entry, 'playtime_forever'));
  return {
    storeId: String(id),
    name: name.slice(0, LONGEST_NAME),
    minutesPlayed: minutes,
    // Steam leaves this out when it is none.
    minutesTwoWeeks: minutes === null ? null : (whole(field(entry, 'playtime_2weeks')) ?? 0),
    lastPlayed: played > BEFORE_STEAM ? new Date(played * 1000).toISOString() : null,
  };
}

/** Steam's official list of what someone owns: https://partner.steamgames.com/doc/webapi/IPlayerService */
export async function ownedGames(ask: AccountAsk, key: string, accountId: string): Promise<OwnedGame[]> {
  const options = new URLSearchParams({ steamid: accountId, include_appinfo: 'true', include_played_free_games: 'true', skip_unvetted_apps: 'false' });
  // The key goes in a header, so it is never part of an address.
  const response = await ask(`https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?${options}`, { 'x-webapi-key': key });
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 401 || response.status === 403) throw new AccountProblem('Steam didn’t accept the key. Check it on Steam’s page, then connect again with the one shown there.');
    if (response.status === 429) throw new AccountProblem('Steam asked Aether to slow down. Wait an hour, then try again.');
    throw new AccountProblem('Steam isn’t answering properly right now. Try again later.');
  }
  const answer: unknown = await response.json().catch(() => null);
  const games = new Map<string, OwnedGame>();
  for (const entry of list(answer, 'response', 'games')) {
    const game = ownedGame(entry);
    if (game && !games.has(game.storeId)) games.set(game.storeId, game);
  }
  // Steam sends an empty answer instead of an error when it won't share the list.
  if (!games.size && field(answer, 'response', 'game_count') !== 0) {
    throw new AccountProblem('Steam didn’t share your games. Make the key while signed in to the same account that Steam uses on this PC, then try again.');
  }
  return [...games.values()];
}
