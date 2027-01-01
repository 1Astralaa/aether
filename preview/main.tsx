import { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '../src/renderer/App';
import '../src/renderer/styles/themes.css';
import '../src/renderer/styles/app.css';
import { useWindowsIsDark } from '../src/renderer/lib/windows-theme';
import { type ActivityEntry, type AetherBridge, type AskedPage, type FileDrag, type FinishedDownload, type GameDownload, type Guessing, type Review, type ReviewChange, type OwnChoice, type OwnFile, type PickResult, type LibraryChange, type JustPlayed, type LibraryGame, type LibraryScan, type OverlayBridge, type OverlayState, type PopupBridge, type PopupChoice, type Profile, type ShelfChange, type Shelves, type ShownAchievement, type SoundChoice, type Stardust, type StardustChange, type StoreAccount, type StoreId, type StorePerson, type StoreNews, type UpdateBridge, type UpdateState, type WaitingUpdate, type Wish, type WishChange, type Wishlist } from '../src/shared/home';
import { DEFAULT_LAYOUT, type Layout } from '../src/shared/layout';
import { easterSunday, themeToday } from '../src/shared/seasons';
import { DEFAULT_THEME, readThemeChoice, type ThemeChoice } from '../src/shared/themes';
import { DEFAULT_ZOOM } from '../src/shared/zoom';
import { added, exampleDetails, exampleGameNews, exampleHome, exampleMaker, exampleMakers, exampleNews, examplePeople, examplePost, exampleGuide, exampleGuides, exampleProfileAchievements, exampleProgress, examplePlayDays, exampleRecap, exampleRecaps, exampleRoom, exampleStorePage, exampleTags, exampleBadges, exampleStardust, exampleWeek, exampleYear, exampleFree, exampleWishes } from './games';
import { CURRENT_VERSION, VERSIONS, type Version } from '../src/renderer/lib/changelog';
import { dressIn } from '../src/renderer/lib/own-theme';
import { NO_GAME_NEWS } from '../src/renderer/lib/game-news';
import { POPUP_TIME } from '../src/renderer/lib/popup';
import { usedIn } from '../src/renderer/lib/stardust';
import { SCENES } from '../src/renderer/lib/own';
import { NO_RULES } from '../src/renderer/lib/smart';
import { RATE } from '../src/renderer/lib/sound';
import { GameOverlay } from '../src/renderer/pages/OverlayWindow';
import { PopupCard } from '../src/renderer/pages/PopupWindow';
import dawn from '../assets/sounds/dawn.wav';
import glass from '../assets/sounds/glass.wav';
import tap from '../assets/sounds/tap.wav';
import velvet from '../assets/sounds/velvet.wav';
import './preview.css';

const TIMES = { Now: null, Morning: 9, Afternoon: 15, Evening: 20, Night: 2 };

/** The month, counting from 0, and the day. Null is today. */
const DAYS: Record<string, [number, number] | 'easter' | null> = { Today: null, 'New Year’s Eve': [11, 31], 'New Year’s Day': [0, 1], 'Valentine’s Day': [1, 14], 'Easter Sunday': 'easter', October: [9, 12], Halloween: [9, 31], Christmas: [11, 25] };

/** An invented small update, to show what Nimbus says about one. */
const SMALL: Version = {
  ...CURRENT_VERSION,
  fixes: [
    { version: `${CURRENT_VERSION.version}.1`, date: CURRENT_VERSION.date, kind: 'fixed', summary: 'Game pictures no longer flicker while the Library scrolls.' },
    { version: `${CURRENT_VERSION.version}.2`, date: CURRENT_VERSION.date, kind: 'improved', summary: 'The Library opens faster when you have a lot of games.' },
  ],
};

/** What Aether was updated from, for each choice in the bar. Null shows nothing. */
const UPDATES: Record<string, { from: string | null; versions: Version[] }> = {
  None: { from: null, versions: VERSIONS },
  'New features': { from: 'v0.43', versions: VERSIONS },
  'Small update': { from: CURRENT_VERSION.version, versions: [...VERSIONS.slice(0, -1), SMALL] },
  'Many missed': { from: 'v0.38', versions: VERSIONS },
};
/** The address can end in #update to start with one. */
const firstUpdate = location.hash === '#update' ? 'New features' : 'None';

/** The address can end in #1000-games to see how Aether copes with a big library. */
if (location.hash === '#1000-games') {
  const invented = exampleHome.library.filter(({ kind }) => kind === 'game');
  while (exampleHome.library.length < 1000) {
    const number = exampleHome.library.length;
    const game = invented[number % invented.length]!;
    exampleHome.library.push({ ...game, id: `${game.id}-${number}`, name: `${game.name} ${number}` });
  }
}

const SHOPS: StoreId[] = ['steam', 'epic', 'gog', 'xbox'];
const ALL_STORES: StoreId[] = [...SHOPS, 'riot'];
const noNews: StoreNews[] = SHOPS.map((store) => ({ store, checkedAt: new Date().toISOString(), name: null, banner: null, count: null, games: [], failed: false }));
const SAVED_THEME = 'aether-preview-theme';

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const exampleActivity: ActivityEntry[] = [
  { id: 6, at: minutesAgo(12), reason: 'Checked prices', address: 'store-site-backend-static.ak.epicgames.com', failed: false },
  { id: 5, at: minutesAgo(26), reason: 'Checked your Steam games', address: 'api.steampowered.com', failed: false },
  { id: 4, at: minutesAgo(26 * 60), reason: 'Checked for an update to Aether', address: 'api.github.com', failed: false },
  { id: 3, at: minutesAgo(27 * 60), reason: 'Downloaded game pictures', address: 'shared.akamai.steamstatic.com', failed: false },
  { id: 2, at: minutesAgo(50 * 60), reason: 'Checked for sales', address: 'catalog.gog.com', failed: true },
  { id: 1, at: minutesAgo(12 * 24 * 60), reason: 'Checked news about your games', address: 'store.steampowered.com', failed: false },
];

const GB = 1024 ** 3;

/** What the first made-up download can be doing. */
const DOWNLOADING: Record<string, GameDownload['status'] | null> = { Downloading: 'downloading', 'Getting ready': 'preparing', Installing: 'installing', 'In a queue': 'waiting', Paused: 'paused', Stopped: 'stopped', 'Nothing downloading': null };
let downloading = 'Downloading';
/** Whether the invented game below is running. Nimbus keeps still while it is. */
let gameOpen = false;
/** Whether an invented app is too. */
let appOpen = false;
/** Whether the invented game that is open is one with no achievements. */
let plainOpen = false;
/** Its card, from closing it under A game is open until the card is closed. */
let justPlayed: JustPlayed | null = null;

/** Two made-up downloads. The first moves, and starts again from a quarter when it gets to the end. */
function exampleDownloads(started: number, installing: Map<string, number>): GameDownload[] {
  const status = DOWNLOADING[downloading];
  if (!status) return [];
  const example = (id: string, over: Partial<GameDownload>): GameDownload => {
    const { name, cover } = exampleHome.library.find((game) => game.id === id)!;
    return { id, name, cover, store: 'steam', status: 'downloading', update: false, totalBytes: 24 * GB, doneBytes: 0, estimated: true, speed: null, ...over };
  };
  const share = 0.25 + (((Date.now() - started) / 900_000) % 0.75);
  const asked = [...installing].filter(([id, at]) => id !== 'copper' && Date.now() - at > 8000);
  return [
    ...asked.map(([id, at]) => example(id, { doneBytes: Math.min(0.9, (Date.now() - at) / 600_000) * 24 * GB, speed: { mbps: 180, at: new Date().toISOString() } })),
    example('ninefold', { status, doneBytes: (status === 'downloading' ? share : 0.62) * 24 * GB, speed: status === 'downloading' ? { mbps: 221, at: new Date().toISOString() } : null }),
    example('copper', { store: 'epic', status: 'paused', totalBytes: 8 * GB, doneBytes: 3.1 * GB }),
  ];
}

/** Invented games with an update waiting. */
const WAITING: WaitingUpdate[] = [{ id: 'saltwind', store: 'steam' }, { id: 'rook', store: 'steam' }];

/** Made-up downloads that finished earlier today. One has been uninstalled since. */
function exampleFinished(): FinishedDownload[] {
  const midnight = new Date().setHours(0, 0, 0, 0);
  const at = (share: number) => new Date(midnight + (Date.now() - midnight) * share).toISOString();
  const game = (id: string) => (({ name, cover, stores }) => ({ id, name, cover, store: stores[0]! }))(exampleHome.library.find((game) => game.id === id)!);
  return [
    { ...game(SALTWIND.id), update: true, totalBytes: 1.2 * GB, finishedAt: at(0.9) },
    { id: 'steam:0', name: 'Folded Sky', cover: null, store: 'steam', update: false, totalBytes: 212 * 1024 ** 2, finishedAt: at(0.7) },
    { ...game('copper'), store: 'epic', update: false, totalBytes: 15.8 * GB, finishedAt: at(0.5) },
  ];
}

function savedTheme(): ThemeChoice {
  try {
    return readThemeChoice(JSON.parse(localStorage.getItem(SAVED_THEME) ?? 'null')) ?? DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

/** Invented songs, with a picture made of two colours. */
const SONGS = ([['Paper Lanterns', 'The Invented Band', '#7a3ff5', '#ff9fc6'], ['Long Way Round the Harbour Wall, Part Two', 'Marrow & Pine', '#0e7c86', '#ffd28a'], ['Static Garden', 'Ola Verne', '#c8452f', '#2b1b4d']] as const).map(([title, artist, one, two]) => ({
  title,
  artist,
  picture: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 56 56"><path fill="${one}" d="M0 0h56v56H0z"/><circle cx="38" cy="36" r="22" fill="${two}"/></svg>`)}`,
}));
let [songAt, songPlaying] = [0, true];

const SALTWIND = exampleHome.library.find(({ name }) => name === 'Saltwind')!;
/** This game runs here after choosing it under A game is open, so that the pages can show both. */
const playingSince = minutesAgo(72);
/** How far ahead of the real time the chosen day is, in milliseconds. */
let ahead = 0;
/** Whether it has been open long enough for a marathon. */
let longOpen = false;
const marathonSince = minutesAgo(312);
const since = () => (longOpen ? marathonSince : playingSince);
const playingFrom = () => new Date(Date.parse(since()) + ahead).toISOString();

const afterPlaying = (): JustPlayed => ({
  game: SALTWIND.id,
  store: 'steam',
  started: playingFrom(),
  ended: new Date(Date.now() + ahead).toISOString(),
  minutes: Math.floor((Date.now() - Date.parse(since())) / 60_000),
  achievements: exampleDetails(SALTWIND.id, null).achievements!.filter(({ name }) => ['Old Salt', 'Icebreaker'].includes(name)),
  problem: '',
});

/** Outside the bridge, so that both parts below can use it. */
let popupChoice: PopupChoice = { show: true, sound: true };
let soundChoice: SoundChoice = { chosen: 'tap', own: null, volume: 40 };
let ownSound = '';

/** Plays the chosen sound. In Aether, Windows does this. */
async function playSound() {
  const volume = soundChoice.volume / 100;
  if (soundChoice.chosen !== 'own') {
    const audio = new Audio({ tap, glass, velvet, dawn }[soundChoice.chosen]);
    audio.volume = volume;
    return audio.play();
  }
  const samples = new Int16Array(Uint8Array.from(atob(ownSound), (letter) => letter.charCodeAt(0)).buffer);
  const context = new AudioContext();
  const sound = context.createBuffer(2, samples.length / 2, RATE);
  for (const side of [0, 1]) sound.getChannelData(side).forEach((_, at, all) => (all[at] = samples[at * 2 + side]! / 32768));
  const player = new AudioBufferSourceNode(context, { buffer: sound });
  player.connect(new GainNode(context, { gain: volume })).connect(context.destination);
  player.start();
}
/** Files the owner is pretending to have added. A removed one stays, so that Undo works. */
let ownFiles: { id: string; own: OwnFile; removed: boolean }[] = [{ id: 'own:1', own: { file: 'D:\\Games\\Lamplighter\\Lamplighter.exe', name: 'Lamplighter', kind: 'game', options: '-windowed', cover: SCENES[0]!.src, missing: false }, removed: false }];
/** What Choose a file finds, one after another. */
const TO_PICK = ['D:\\Downloads\\moth-lantern\\MothLantern.exe', 'D:\\Downloads\\setup_tidepool.exe', 'C:\\Tools\\PixelForge\\PixelForge.exe', 'D:\\Games\\Lamplighter\\Lamplighter.exe'];
let picks = 0;
let pickedFile = '';

/** Much simpler than what src-tauri/core/src/stores/own.rs does. */
function pickNow(file: string): PickResult {
  const name = file.split('\\').at(-1)!;
  if (!/\.exe$/i.test(name)) return { picked: null, problem: `${name} isn’t an .exe. Choose the .exe that starts the game or app.` };
  pickedFile = file;
  const already = ownFiles.find(({ own, removed }) => !removed && own.file === file)?.id ?? null;
  return { picked: { pick: ++picks, file, name: name.replace(/\.exe$/i, '').replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2'), installer: /setup|install/i.test(name), already, inside: null }, problem: null };
}

const chosenOwn = ({ name, kind, options, cover }: OwnChoice, file: string, before: string | null): OwnFile => ({ file, name: name.trim(), kind, options: options.trim(), cover: cover.kind === 'keep' ? before : cover.kind === 'plain' ? null : `data:image/webp;base64,${cover.picture}`, missing: false });

/** In Aether, Windows says when a file is dragged. Here the page's own events do. */
let hearDrag: ((drag: FileDrag) => void) | null = null;
const dragged = (drag: FileDrag) => (event: DragEvent) => {
  event.preventDefault();
  if (drag.step === 'left' && event.relatedTarget) return;
  hearDrag?.(drag.step === 'dropped' ? { step: 'dropped', result: pickNow(`D:\\Downloads\\${event.dataTransfer?.files[0]?.name ?? 'MothLantern.exe'}`) } : drag);
};
/** In Aether, the page is chosen from its icon on the taskbar. */
let hearPage: ((page: AskedPage) => void) | null = null;
window.addEventListener('dragenter', dragged({ step: 'over' }));
window.addEventListener('dragover', (event) => event.preventDefault());
window.addEventListener('dragleave', dragged({ step: 'left' }));
window.addEventListener('drop', dragged({ step: 'dropped', result: { picked: null, problem: null } }));

/** Kept until the page closes. */
let seasonal = true;
let gameColours = true;
let layout: Layout = DEFAULT_LAYOUT;
let shelves: Shelves = {
  favourites: ['saltwind', 'thaw', 'kite'],
  collections: [
    { id: 1, name: 'Finish next', games: ['thaw', 'marrow', 'nightbus'], rules: null, colour: 'orange', icon: 'flag' },
    { id: 2, name: 'Short sessions', games: ['comet', 'diner', 'rook', 'ninefold'], rules: null, colour: 'teal', icon: 'clock' },
  ],
  hidden: [],
  pinned: ['comet', 'kite', 'ninefold'],
  next: ['nightbus', 'thaw', 'copper', 'marrow'],
  top: ['saltwind', 'kite', 'thaw', 'diner', 'rook'],
};
let reviews: Review[] = [
  { id: 1, games: ['saltwind'], name: 'Saltwind', rating: 9, words: 'The best sailing in any game I’ve played. I stopped following the map after an hour and just went where the wind was going.\n\nThe last island drags on a bit, but I’d still start it again tomorrow.', written: minutesAgo(60 * 24 * 40), changed: minutesAgo(60 * 24 * 3) },
  { id: 2, games: ['diner'], name: 'Low Orbit Diner', rating: 7, words: '', written: minutesAgo(60 * 24 * 9), changed: minutesAgo(60 * 24 * 9) },
  { id: 3, games: [], name: 'Gravel Kings', rating: 3, words: 'Looks great, but every race is the same race.', written: minutesAgo(60 * 24 * 120), changed: minutesAgo(60 * 24 * 120) },
  { id: 4, games: ['thaw'], name: 'The Long Thaw', rating: 10, words: 'Made me cry on a train.', written: minutesAgo(60 * 24 * 150), changed: minutesAgo(60 * 24 * 150) },
];
let deletedReview: Review | undefined;
const reviewsNow = (next: Review[], deleted: number | null = null): ReviewChange => ({ ok: true, message: '', reviews: (reviews = next), deleted });
const withoutReview = (id: number): ReviewChange => {
  deletedReview = reviews.find((one) => one.id === id);
  return reviewsNow(reviews.filter((one) => one.id !== id), id);
};
let guessing: Guessing | null = null;
let menuSounds = false;
let deletedCollection: Shelves['collections'][number] | undefined;
let nextCollection = 3;
let viewed = ['mire', 'ferrous', 'harbour'];
let wishlist: Wishlist = { games: exampleWishes, checkedAt: minutesAgo(12), popups: true, free: exampleFree, freePopups: true };
/** Pairs of cards that have been joined, and the ones before the last change. */
let joined: [string, string][] = [];
let joinedBefore = joined;
let removedWish: Wish | undefined;
let profile: Profile = { name: 'Marlowe', picture: 'wave', own: null, status: 'Only here for the side quests' };
/** What is on the wall of Nimbus's room. */
let onShow: ShownAchievement[] | null = null;
/** What Nimbus could have unlocked already. The prices are the engine's. */
let stardust: Stardust = exampleStardust;
let stardustBefore = stardust;
const stardustNow = (next: Stardust): StardustChange => ({ ok: true, message: '', stardust: (stardust = next) });
const placed = (id: string, used: boolean) => {
  const { place } = stardust.items.find((item) => item.id === id)!;
  return stardust.items.map((item) => (item.id === id ? { ...item, unlocked: true, used } : used && place !== 'thing' && item.place === place ? { ...item, used: false } : item));
};
let overlayState: OverlayState = { show: true, shortcut: 'Alt+O', taken: false };

const wishesNow = (change: Partial<Wishlist> = {}): WishChange => {
  wishlist = { ...wishlist, ...change };
  return { ok: true, message: '', wishlist };
};

/** The same as src-tauri/core/src/collections.rs does, without saving anything. */
const shelved = (collection: number | null = null): ShelfChange => ({ ok: true, message: '', shelves, collection });
const notShelved = (message: string): ShelfChange => ({ ok: false, message, shelves, collection: null });
const toggled = (games: string[], id: string, on: boolean) => [...games.filter((one) => one !== id), ...(on ? [id] : [])];
const collectionNamed = (name: string) => shelves.collections.find((one) => one.name.toLowerCase() === name.trim().toLowerCase());
const editCollection = (id: number, change: Partial<Shelves['collections'][number]>) => (shelves = { ...shelves, collections: shelves.collections.map((one) => (one.id === id ? { ...one, ...change } : one)) });

function bridgeTo(filled: boolean, themeChanged: (choice: ThemeChoice) => void, seasonalChanged: (on: boolean) => void, showcased: string | null): AetherBridge {
  const started = Date.now();
  let zoom = DEFAULT_ZOOM;
  let online = true;
  // Like Aether, only Steam can be connected. The other stores just show what is installed.
  let steam: StoreAccount['state'] = filled ? 'connected' : 'ready';
  let checkedAt = minutesAgo(26);
  let showAccounts = true;
  let stayInTray = true;
  /** Which of the invented accounts are connected. */
  let people = filled ? examplePeople.map(({ id }) => id) : [];
  /** When Install was pressed for each game. Its made-up download starts a few seconds later. */
  const installing = new Map<string, number>();

  const showing = (id: StoreId) => id !== 'steam' || steam !== 'hidden';

  /** Much simpler than what src-tauri/core/src/library.rs does. */
  const joinedUp = (games: LibraryGame[]) =>
    joined.reduce((all, [id, other]) => {
      const [one, two] = [all.find((game) => game.id === id), all.find((game) => game.id === other)];
      if (!one || !two) return all;
      const game = { ...one, joined: true, stores: [...one.stores, ...two.stores], installedFrom: [...one.installedFrom, ...two.installedFrom], installed: one.installed || two.installed, minutesPlayed: (one.minutesPlayed ?? 0) + (two.minutesPlayed ?? 0) };
      return all.filter((each) => each !== two).map((each) => (each === one ? game : each));
    }, games);

  const joinsNow = async (change: [string, string][], game: string): Promise<LibraryChange> => {
    [joined, joinedBefore] = [change, joined];
    return { ok: true, message: '', library: await scan(), game };
  };

  const mine = () => ownFiles.filter(({ removed }) => !removed).map(({ id, own }) => (id === 'own:1' ? added(id, own, 135, 0) : added(id, own)));
  const ownNow = async (game: string | null): Promise<LibraryChange> => ({ ok: true, message: '', library: await scan(), game });

  const scan = async (): Promise<LibraryScan> => ({
    // A game stays while any of its stores is showing.
    games: filled
      ? joinedUp([...exampleHome.library, ...mine()])
          .map((game) => ({ ...game, stores: game.stores.filter(showing), installedFrom: game.installedFrom.filter(showing), owners: game.owners?.filter((id) => people.includes(id)) }))
          .filter((game) => game.own || (game.stores.length && (game.installed || game.stores.includes('epic') || (steam === 'connected' && game.owners?.length))))
      : mine().filter(({ id }) => id !== 'own:1'),
    storesChecked: ALL_STORES,
    storesFound: ALL_STORES,
    storesHidden: steam === 'hidden' ? ['steam'] : [],
    storesWhole: ['epic'],
    problems: [],
    scannedAt: new Date().toISOString(),
  });

  const connected = (yes: boolean): StorePerson[] => examplePeople.filter(({ id }) => people.includes(id) === yes);

  const accounts = (): StoreAccount[] =>
    ALL_STORES.map((store) => ({ store, state: store === 'steam' ? steam : 'unavailable', checkedAt: store === 'steam' && steam === 'connected' ? checkedAt : null, problem: null, ...(store === 'steam' && { accounts: connected(true).map((person) => ({ ...person, checkedAt, problem: null })), others: connected(false) }) }));

  const storeAnswer = async () => ({ ok: true, message: '', store: filled ? exampleHome.store && { ...exampleHome.store, viewed } : null });

  return {
    getLibrary: scan,
    scan,
    getDetails: async (id, account) => exampleDetails(id, account),
    getTags: async () => exampleTags,
    getMakers: async () => exampleMakers,
    getStore: async () => (filled ? exampleHome.store && { ...exampleHome.store, viewed } : null),
    loadStore: storeAnswer,
    moreFromStore: storeAnswer,
    searchStores: storeAnswer,
    findTagged: async () => ({ ...(await storeAnswer()), more: [] }),
    findElsewhere: storeAnswer,
    getMaker: async (name) => exampleMaker(name),
    findMaker: async (name) => ({ ...(await storeAnswer()), more: [], maker: exampleMaker(name) }),
    viewGame: async (id) => (viewed = [id, ...viewed.filter((other) => other !== id)].slice(0, 12)),
    forgetViewed: async () => {
      viewed = [];
      return { ok: true, message: '' };
    },
    getStorePage: async (id) => exampleStorePage(id),
    getWishlist: async () => (filled ? wishlist : { games: [], checkedAt: null, popups: true, free: [], freePopups: wishlist.freePopups }),
    addWish: async (gameId) => {
      const { name, cover, prices, ownedOn } = exampleHome.store!.games.find(({ id }) => id === gameId)!;
      const sorted = prices.toSorted((a, b) => a.pence - b.pence).map((price) => ({ ...price, was: null }));
      return wishesNow({ games: [{ id: Date.now(), name, game: gameId, cover, prices: sorted, ownedOn, alert: { kind: 'drop' }, addedPence: sorted[0]!.pence, isNew: false }, ...wishlist.games] });
    },
    removeWish: async (id) => {
      removedWish = wishlist.games.find((wish) => wish.id === id);
      return wishesNow({ games: wishlist.games.filter((wish) => wish.id !== id) });
    },
    restoreWish: async () => wishesNow({ games: removedWish ? [removedWish, ...wishlist.games] : wishlist.games }),
    setWishAlert: async (id, alert) => wishesNow({ games: wishlist.games.map((wish) => (wish.id === id ? { ...wish, alert } : wish)) }),
    checkWishes: async () => wishesNow({ checkedAt: new Date().toISOString() }),
    wishesSeen: async () => void wishesNow({ games: wishlist.games.map((wish) => ({ ...wish, isNew: false })), free: wishlist.free.map((game) => ({ ...game, isNew: false })) }),
    setFreePopups: async (freePopups) => wishesNow({ freePopups }),
    setWishPopups: async (popups) => wishesNow({ popups }),
    play: async () => ({ ok: false, message: 'This is a preview, so games don’t start.' }),
    // Nimbus waits for a game to close, so none is open when there is an update to show.
    getRunning: async () => (filled && !showcased && showing('steam') ? [...(gameOpen ? [{ id: plainOpen ? 'diner' : SALTWIND.id, since: playingFrom() }] : []), ...(appOpen ? [{ id: 'sketchbench', since: playingFrom() }] : [])] : []),
    getJustPlayed: async () => (filled && !gameOpen && showing('steam') ? justPlayed : null),
    justPlayedSeen: async () => void (justPlayed = null),
    getShelves: async () => (filled ? shelves : { favourites: [], collections: [], hidden: [], pinned: [], next: [], top: [] }),
    setFavourite: async (id, on) => {
      shelves = { ...shelves, favourites: toggled(shelves.favourites, id, on) };
      return shelved();
    },
    setHidden: async (ids, on) => {
      shelves = { ...shelves, hidden: ids.reduce((hidden, id) => toggled(hidden, id, on), shelves.hidden) };
      return shelved();
    },
    setPinned: async (id, on) => {
      if (on && shelves.pinned.length >= 5) return notShelved('You can pin up to 5 games to Home. Unpin one first, from its own page or by right-clicking it in your library.');
      shelves = { ...shelves, pinned: toggled(shelves.pinned, id, on) };
      return shelved();
    },
    getReviews: async () => (filled ? reviews : []),
    saveReview: async (gameId, rating, text) => {
      const before = reviews.find(({ games }) => games.includes(gameId));
      const words = text.trim();
      if (rating === null && !words) return before ? withoutReview(before.id) : reviewsNow(reviews);
      const changed = new Date().toISOString();
      return reviewsNow([{ written: changed, id: Date.now(), name: gameId, games: [gameId], ...before, rating, words, changed }, ...reviews.filter((one) => one !== before)]);
    },
    deleteReview: async (id) => withoutReview(id),
    restoreReview: async () => reviewsNow([...(deletedReview ? [deletedReview] : []), ...reviews].toSorted((a, b) => b.changed.localeCompare(a.changed))),
    placeGame: async (list, id, at) => {
      const others = shelves[list].filter((one) => one !== id);
      if (at !== null && others.length >= 10) return notShelved('That list has room for 10 games. Take one off first.');
      shelves = { ...shelves, [list]: at === null ? others : others.toSpliced(at, 0, id) };
      return shelved();
    },
    getGuessing: async () => guessing,
    saveGuessing: async (next) => {
      guessing = next;
      return { ok: true, message: '' };
    },
    setMenuSounds: async (on) => {
      menuSounds = on;
      return { ok: true, message: '' };
    },
    joinGames: async (id, other) => joinsNow([...joined, [id, other]], id),
    separateGame: async (id) => joinsNow(joined.filter(([one]) => one !== id), id),
    undoJoining: async (id) => joinsNow(joinedBefore, id),
    pickFile: async () => pickNow(TO_PICK[picks % TO_PICK.length]!),
    nextDrag: () => new Promise((hear) => (hearDrag = hear)),
    nextPage: () => new Promise((hear) => (hearPage = hear)),
    addOwn: async (_pick, choice) => {
      const id = `own:${ownFiles.length + 1}`;
      ownFiles = [...ownFiles, { id, own: chosenOwn(choice, pickedFile, null), removed: false }];
      return ownNow(id);
    },
    changeOwn: async (id, pick, choice) => {
      ownFiles = ownFiles.map((one) => (one.id === id ? { ...one, own: chosenOwn(choice, pick === null ? one.own.file : pickedFile, one.own.cover) } : one));
      return ownNow(id);
    },
    removeOwn: async (id) => {
      ownFiles = ownFiles.map((one) => (one.id === id ? { ...one, removed: true } : one));
      return [Number(id.split(':')[1]), await ownNow(null)];
    },
    restoreOwn: async (id) => {
      ownFiles = ownFiles.map((one) => (one.id === `own:${id}` ? { ...one, removed: false } : one));
      return ownNow(`own:${id}`);
    },
    createCollection: async (name, game) => {
      if (!name.trim()) return notShelved('Type a name for the collection first.');
      let made = collectionNamed(name);
      if (!made) {
        made = { id: nextCollection++, name: name.trim(), games: [], rules: null };
        shelves = { ...shelves, collections: [...shelves.collections, made] };
      }
      if (game) editCollection(made.id, { games: toggled(made.games, game, true) });
      return shelved(made.id);
    },
    createSmartCollection: async (name) => {
      if (!name.trim()) return notShelved('Type a name for the collection first.');
      if (collectionNamed(name)) return notShelved(`You already have a collection called ${name.trim()}. Choose another name.`);
      const id = nextCollection++;
      shelves = { ...shelves, collections: [...shelves.collections, { id, name: name.trim(), games: [], rules: NO_RULES }] };
      return shelved(id);
    },
    setCollectionRules: async (id, rules) => {
      editCollection(id, { rules });
      return shelved(id);
    },
    renameCollection: async (id, name) => {
      if (!name.trim()) return notShelved('Type a name for the collection first.');
      const other = collectionNamed(name);
      if (other && other.id !== id) return notShelved(`You already have a collection called ${name.trim()}. Choose another name.`);
      editCollection(id, { name: name.trim() });
      return shelved(id);
    },
    markCollection: async (id, colour, icon) => {
      editCollection(id, { colour, icon });
      return shelved(id);
    },
    deleteCollection: async (id) => {
      deletedCollection = shelves.collections.find((one) => one.id === id);
      shelves = { ...shelves, collections: shelves.collections.filter((one) => one.id !== id) };
      return shelved();
    },
    restoreCollection: async (id) => {
      if (deletedCollection) shelves = { ...shelves, collections: [...shelves.collections, deletedCollection] };
      return shelved(id);
    },
    setInCollection: async (id, game, on) => {
      editCollection(id, { games: toggled(shelves.collections.find((one) => one.id === id)?.games ?? [], game, on) });
      return shelved(id);
    },
    install: async (id) => {
      installing.set(id, Date.now());
      return { ok: true, message: '' };
    },
    uninstall: async () => ({ ok: false, message: 'This is a preview, so nothing is uninstalled.' }),
    getDownloads: async () => (filled && steam !== 'hidden' ? exampleDownloads(started, installing) : []),
    getWaitingUpdates: async () => (filled && steam !== 'hidden' ? WAITING : []),
    getFinishedDownloads: async () => (filled && steam !== 'hidden' ? exampleFinished() : []),
    openDownloads: async () => ({ ok: false, message: 'This is a preview, so Steam doesn’t open.' }),
    buy: async () => ({ ok: false, message: 'This is a preview, so store pages don’t open.' }),
    buyInBrowser: async () => ({ ok: false, message: 'This is a preview, so store pages don’t open.' }),
    storeClosed: async () => {},
    signOutOfStores: async () => ({ ok: true, message: 'Signed out. This is a preview, so there was nothing to delete.' }),
    getNews: async () => (filled ? exampleNews : noNews),
    loadNews: async () => (filled ? exampleNews : noNews),
    openSale: async () => ({ ok: false, message: 'This is a preview, so store pages don’t open.' }),
    openSaleGame: async () => ({ ok: false, message: 'This is a preview, so store pages don’t open.' }),
    getGameNews: async () => (filled ? exampleGameNews : NO_GAME_NEWS),
    loadGameNews: async () => (filled ? exampleGameNews : NO_GAME_NEWS),
    getGamePost: async () => examplePost,
    openPostLink: async () => ({ ok: false, message: 'This is a preview, so links don’t open.' }),
    openGamePost: async () => ({ ok: false, message: 'This is a preview, so posts don’t open.' }),
    getGuides: async (_game, words) => {
      if (!online) return { guides: [], connect: false, problem: 'Aether is Offline, so it can’t ask Steam for guides. Switch to Online at the top to see them.' };
      if (steam !== 'connected') return { guides: [], connect: true, problem: null };
      return { ...exampleGuides, guides: exampleGuides.guides.filter(({ title }) => title.toLowerCase().includes(words.toLowerCase())) };
    },
    readGuide: async () => exampleGuide,
    openGuide: async () => ({ ok: false, message: 'This is a preview, so guides don’t open in the browser.' }),
    openGuideLink: async () => ({ ok: false, message: 'This is a preview, so links don’t open.' }),
    openCommunity: async () => ({ ok: false, message: 'This is a preview, so Steam’s pages don’t open.' }),
    getSettings: async () => ({ theme: savedTheme(), seasonal, gameColours, zoom, online, activity: filled ? exampleActivity : [], accounts: accounts(), showAccounts, stayInTray, menuSounds, popups: popupChoice, sound: soundChoice, overlay: overlayState, layout, showcased, wearing: filled ? usedIn(stardust) : [] }),
    setStayInTray: async (on) => {
      stayInTray = on;
      return { ok: true, message: '' };
    },
    setShowAccounts: async (on) => {
      showAccounts = on;
      return { ok: true, message: '' };
    },
    saveLayout: async (changed) => {
      layout = changed;
      return { ok: true, message: '' };
    },
    setSeasonal: async (on) => {
      seasonal = on;
      seasonalChanged(on);
      return { ok: true, message: '' };
    },
    setGameColours: async (on) => {
      gameColours = on;
      return { ok: true, message: '' };
    },
    saveTheme: async (choice) => {
      themeChanged(choice);
      try {
        localStorage.setItem(SAVED_THEME, JSON.stringify(choice));
      } catch {
        // The preview still works, but forgets the theme when it closes.
      }
      return { ok: true, message: '' };
    },
    setZoom: async (percent) => {
      zoom = percent;
      document.documentElement.style.setProperty('--preview-zoom', String(percent / 100));
      return { ok: true, message: '' };
    },
    setOnline: async (on) => {
      online = on;
      return { ok: true, message: on ? 'Online. This is a preview, so nothing connects.' : '' };
    },
    connectStore: async (_store, _key, account) => {
      people = [...people, account ?? examplePeople[0]!.id];
      steam = 'connected';
      checkedAt = new Date().toISOString();
      return { ok: true, message: 'Steam connected. This is a preview, so nothing was checked or saved.' };
    },
    disconnectStore: async (_store, account) => {
      people = account === null ? [] : people.filter((id) => id !== account);
      if (people.length) return { ok: true, message: 'Disconnected. Aether deleted its key and its list of games. Nothing was uninstalled.' };
      steam = 'hidden';
      return { ok: true, message: 'Steam disconnected. Its games are hidden, and nothing was uninstalled.' };
    },
    showInstalled: async () => {
      steam = 'ready';
      return { ok: true, message: 'Showing the Steam games installed on this PC.' };
    },
    openKeyPage: async () => ({ ok: false, message: 'This is a preview, so Steam’s page doesn’t open. Type anything as a key to see what happens.' }),
    refreshAccounts: async (force) => {
      if (force) checkedAt = new Date().toISOString();
      return { ok: true, message: '', checked: force };
    },
    // It fills the window by itself only if the address ends in #recap.
    getRecaps: async () => (filled ? { ...exampleRecaps, due: location.hash === '#recap' ? exampleRecaps.due : null } : { open: [], due: null, past: [] }),
    getRecap: async (id) => exampleRecap(id),
    recapShown: async () => {},
    getPlayDays: async (id) => examplePlayDays(id),
    getBadges: async () => exampleBadges(filled),
    getStardust: async () => (filled ? stardust : { ...stardust, balance: 0, earned: 0, items: stardust.items.map((item) => ({ ...item, unlocked: false, used: false })) }),
    unlockItem: async (id) => {
      stardustBefore = stardust;
      return stardustNow({ ...stardust, balance: stardust.balance - stardust.items.find((item) => item.id === id)!.price, items: placed(id, true) });
    },
    undoUnlock: async () => stardustNow(stardustBefore),
    useItem: async (id, on) => stardustNow({ ...stardust, items: placed(id, on) }),
    getDrives: async () => [
      { name: 'C:', freeBytes: 18.2 * 1024 ** 3 },
      { name: 'D:', freeBytes: 412.6 * 1024 ** 3 },
    ],
    getWeek: async () => (filled ? exampleWeek : { ...exampleWeek, minutes: 0, missedMinutes: 0, gameCount: 0, most: null, days: exampleWeek.days.map(({ day }) => ({ day, minutes: 0 })) }),
    getPlayYear: async () => (filled ? exampleYear() : { days: exampleYear().days.map(({ day }) => ({ day, minutes: 0, most: null })), since: new Date().toLocaleDateString('sv-SE') }),
    getProfile: async () => (filled ? profile : { name: null, picture: 'mascot', own: null, status: null }),
    getProfileAchievements: async () => (filled ? exampleProfileAchievements : { unlocked: 0, total: 0, games: 0, finished: [], trophies: [], latest: [], rarest: [], first: null }),
    getAchievementProgress: async () => (filled ? exampleProgress : []),
    getRoom: async () => (filled ? { ...exampleRoom, shown: onShow } : { trophies: [], started: [], unlocked: [], shown: null }),
    showInRoom: async (chosen) => {
      onShow = chosen;
      return { ok: true, message: '' };
    },
    renameProfile: async (name) => {
      profile = { ...profile, name: name.trim() || null };
      return { ok: true, message: '' };
    },
    setStatus: async (status) => {
      profile = { ...profile, status: status.trim() || null };
      return { ok: true, message: '' };
    },
    choosePicture: async (picture) => {
      profile = { ...profile, picture };
      return { ok: true, message: '' };
    },
    addPicture: async (picture) => {
      profile = { ...profile, picture: null, own: `data:image/webp;base64,${picture}` };
      return { ok: true, message: '' };
    },
  };
}

const updateState = (onOpening: boolean): UpdateState => ({ possible: true, build: 90, onOpening, checkedAt: minutesAgo(4), retryAt: null, available: null, step: 'none', percent: 0, problem: '' });

function Preview() {
  const [choice, setChoice] = useState(savedTheme);
  const [time, setTime] = useState<keyof typeof TIMES>('Now');
  const [filled, setFilled] = useState(true);
  const [update, setUpdate] = useState(firstUpdate);
  const [day, setDay] = useState('Today');
  const [replays, setReplays] = useState(0);
  const [dressesUp, setDressesUp] = useState(seasonal);
  const windowsIsDark = useWindowsIsDark();
  const bridge = useMemo(() => bridgeTo(filled, setChoice, setDressesUp, UPDATES[update]!.from), [filled, update]);
  const [popup, setPopup] = useState(0);
  const popups = useMemo<PopupBridge>(
    () => ({
      setPopups: async (next) => {
        popupChoice = next;
        return { ok: true, message: '' };
      },
      chooseSound: async (chosen) => {
        soundChoice = { ...soundChoice, chosen };
        await playSound();
        return { ok: true, message: '' };
      },
      addSound: async (own, samples) => {
        soundChoice = { ...soundChoice, chosen: 'own', own };
        ownSound = samples;
        await playSound();
        return { ok: true, message: '' };
      },
      setSoundVolume: async (volume) => {
        soundChoice = { ...soundChoice, volume };
        await playSound();
        return { ok: true, message: '' };
      },
      testPopup: async () => {
        const number = Date.now();
        setPopup(number);
        setTimeout(() => setPopup((current) => (current === number ? 0 : current)), POPUP_TIME);
        if (popupChoice.sound) await playSound();
      },
      nextPopup: async () => null,
    }),
    [],
  );
  const updates = useMemo<UpdateBridge>(() => {
    let onOpening = false;
    return {
      getUpdate: async () => updateState(onOpening),
      checkForUpdate: async () => updateState(onOpening),
      startUpdate: async () => {},
      leaveUpdate: async () => {},
      setUpdateOnOpening: async (on) => {
        onOpening = on;
        return { ok: true, message: '' };
      },
    };
  }, []);
  const [inGame, setInGame] = useState(false);
  /** The bridge reads these each time it's asked, so the page notices a few seconds later. */
  const [, setAgain] = useState(0);
  const overlay = useMemo<OverlayBridge>(
    () => ({
      setOverlay: async (choice) => {
        overlayState = { ...choice, taken: false };
        return { ok: true, message: '' };
      },
      tryOverlay: async () => setInGame(true),
      getOverlay: async () => null,
      showOverlay: async () => {},
      closeOverlay: async () => setInGame(false),
      getSong: async () => (filled ? { player: 'Spotify.exe', app: 'Spotify', ...SONGS[songAt]!, playing: songPlaying, canPause: true, canSkip: true, canGoBack: true } : null),
      pressSongButton: async (_, button) => {
        if (button === 'play') songPlaying = !songPlaying;
        else songAt = (songAt + (button === 'skip' ? 1 : SONGS.length - 1)) % SONGS.length;
        return true;
      },
    }),
    [],
  );
  const clock = useMemo(() => {
    const [hour, date] = [TIMES[time], DAYS[day]];
    return () => {
      const now = new Date();
      if (hour !== null) now.setHours(hour, 0, 0, 0);
      // The next one, so that nothing the invented games did is still to come.
      if (date) {
        const inYear = (year: number) => (date === 'easter' ? easterSunday(year) : new Date(year, ...date));
        const [year, yesterday] = [now.getFullYear(), Date.now() - 24 * 60 * 60_000];
        const next = inYear(year).getTime() > yesterday ? inYear(year) : inYear(year + 1);
        now.setFullYear(next.getFullYear(), next.getMonth(), next.getDate());
      }
      ahead = date ? now.getTime() - Date.now() : 0;
      return now;
    };
  }, [time, day]);
  const theme = themeToday({ theme: choice, seasonal: dressesUp }, windowsIsDark, clock());

  return (
    <div className="preview" {...dressIn(theme)}>
      <App key={`${update} ${day} ${replays}`} versions={UPDATES[update]!.versions} bridge={bridge} updates={updates} popups={popups} overlay={overlay} clock={clock} />
      {inGame && (
        <div className="preview-overlay">
          <GameOverlay bridge={bridge} music={overlay} clock={clock} view={{ shortcut: overlayState.shortcut, game: filled ? { name: SALTWIND.name, cover: SALTWIND.cover, since: playingFrom() } : null }} close={() => setInGame(false)} />
        </div>
      )}
      {popup > 0 && (
        <div className="preview-popup">
          <PopupCard key={popup} popup={{ title: 'Old Salt', description: 'Sail 1,000 nautical miles', game: 'Saltwind', picture: null }} />
        </div>
      )}
      <form className="preview-bar" aria-label="Preview controls">
        <span>Preview with invented games. This bar isn’t part of Aether.</span>
        <label>
          Day
          <select value={day} onChange={(e) => setDay(e.target.value)}>
            {Object.keys(DAYS).map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Right-click the taskbar
          <select value="" onChange={(e) => hearPage?.(e.target.value as AskedPage)}>
            <option value="" hidden>Choose</option>
            <option value="home">Home</option>
            <option value="library">Library</option>
            <option value="store">Store</option>
          </select>
        </label>
        <button type="button" onClick={() => setReplays((before) => before + 1)}>
          Play loading screen
        </button>
        <label>
          Games
          <select value={filled ? 'filled' : 'empty'} onChange={(e) => setFilled(e.target.value === 'filled')}>
            <option value="filled">Example games</option>
            <option value="empty">None</option>
          </select>
        </label>
        <label>
          After an update
          <select value={update} onChange={(e) => setUpdate(e.target.value)}>
            {Object.keys(UPDATES).map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Download
          <select
            value={downloading}
            onChange={(e) => {
              downloading = e.target.value;
              setAgain((count) => count + 1);
            }}
          >
            {Object.keys(DOWNLOADING).map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          A game is open
          <select
            value={gameOpen ? (plainOpen ? 'Without achievements' : appOpen ? 'With an app' : longOpen ? 'For 5 hours' : 'Yes') : appOpen ? 'Only an app' : 'No'}
            onChange={(e) => {
              const before = gameOpen;
              gameOpen = ['Yes', 'For 5 hours', 'With an app', 'Without achievements'].includes(e.target.value);
              plainOpen = e.target.value === 'Without achievements';
              if (gameOpen) longOpen = e.target.value === 'For 5 hours';
              appOpen = e.target.value.endsWith('app');
              justPlayed = before && !gameOpen ? afterPlaying() : null;
              setAgain((count) => count + 1);
            }}
          >
            <option>No</option>
            <option>Yes</option>
            <option>For 5 hours</option>
            <option>With an app</option>
            <option>Only an app</option>
            <option>Without achievements</option>
          </select>
        </label>
        <label>
          Time
          <select value={time} onChange={(e) => setTime(e.target.value as keyof typeof TIMES)}>
            {Object.keys(TIMES).map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
      </form>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Preview />);
