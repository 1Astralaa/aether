import { STORE_NAMES, type LibraryGame, type StoreAccount, type StoreId, type StorePerson } from '../../shared/home';

/** Such as "Steam account", when the store hasn't saved a name on this PC. */
export const personName = (person: StorePerson, store: StoreId): string => person.name ?? `${STORE_NAMES[store]} account`;

export type NamedPerson = StorePerson & { store: StoreId; label: string };

/** Every connected account at the stores with more than one. With only one there is nothing to tell apart. */
export function peopleToShow(accounts: StoreAccount[]): NamedPerson[] {
  return accounts.flatMap(({ store, accounts: connected = [] }) =>
    connected.length > 1 ? connected.map((person) => ({ ...person, store, label: personName(person, store) })) : [],
  );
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
