import { STORE_NAMES, type LibraryGame, type StoreAccount, type StoreId, type StorePerson } from '../../shared/home';

/** Such as "Steam account", when the store hasn't saved a name on this PC. */
export const personName = (person: StorePerson, store: StoreId): string => person.name ?? `${STORE_NAMES[store]} account`;

export type NamedPerson = StorePerson & { store: StoreId; label: string };

/** Every connected account, from every store. */
export function connectedPeople(accounts: StoreAccount[]): NamedPerson[] {
  return accounts.flatMap(({ store, accounts: connected = [] }) => connected.map((person) => ({ ...person, store, label: personName(person, store) })));
}

/** The accounts that have a game, in the order they were connected. */
export const ownersOf = (game: LibraryGame, people: NamedPerson[]): NamedPerson[] => people.filter(({ id }) => game.owners?.includes(id));

/** Games any of the chosen accounts has, or every game when none are chosen. */
export function byOwners(games: LibraryGame[], chosen: string[]): LibraryGame[] {
  return chosen.length ? games.filter((game) => chosen.some((id) => game.owners?.includes(id))) : games;
}

/**
 * What to do if the store's app is using an account that doesn't have the game, or null if it has. The game may start
 * anyway, because families can share games, so this never says that it won't.
 */
export function switchLine(game: LibraryGame, people: NamedPerson[]): string | null {
  const [owner] = ownersOf(game, people);
  const using = people.find((person) => person.store === owner?.store && person.inUse);
  if (!owner || !using || game.owners?.includes(using.id)) return null;
  const store = STORE_NAMES[owner.store];
  return `This is on ${owner.label}, but ${store} is using ${using.label}. If ${store} asks you to buy it, switch account in ${store} first.`;
}

/**
 * The account that pressing Play will use, or null if it isn't known, doesn't have the game or won't matter. Play starts the
 * first installed copy, which may be from another store.
 */
export function playingAs(game: LibraryGame, people: NamedPerson[]): NamedPerson | null {
  return ownersOf(game, people).find((person) => person.inUse && person.store === game.installedFrom[0]) ?? null;
}

/**
 * Whose progress a game's page shows, or null for everyone's together. `asked` is what the owner last chose, or undefined if
 * they haven't since the store changed account. Then it is the account the store is using, if that has the game.
 */
export function progressOf(owners: NamedPerson[], asked: string | null | undefined): string | null {
  // With one owner there is nothing to choose.
  if (owners.length < 2 || asked === null) return null;
  return (owners.find(({ id }) => id === asked) ?? owners.find(({ inUse }) => inUse))?.id ?? null;
}

/** "Both accounts", or "All accounts" for more than two. */
export const everyoneLabel = (owners: NamedPerson[]): string => (owners.length === 2 ? 'Both accounts' : 'All accounts');

/** The game with only one account's times, or as it is if no account is chosen or that one's aren't known. */
export function playedAs(game: LibraryGame, account: string | null): LibraryGame {
  const theirs = game.playedBy?.find(({ id }) => id === account);
  return theirs ? { ...game, minutesPlayed: theirs.minutesPlayed, minutesTwoWeeks: theirs.minutesTwoWeeks, lastPlayed: theirs.lastPlayed, minutesTimed: 0, timedStores: [] } : game;
}

/** A game with the times of whoever's progress shows, as on its own page. `player` is only there if their name needs saying. */
export function progressIn(game: LibraryGame, people: NamedPerson[], asked: string | null | undefined): { game: LibraryGame; account: string | null; player?: string } {
  const owners = ownersOf(game, people);
  const account = progressOf(owners, asked);
  return { game: playedAs(game, account), account, player: owners.find(({ id }) => id === account)?.label };
}
