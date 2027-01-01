import type { Layout } from './layout.js';
import type { ThemeChoice } from './themes.js';

/** `own` isn't a store: it is for files the owner added. */
export type StoreId = 'steam' | 'epic' | 'gog' | 'xbox' | 'riot' | 'own';

export const STORE_NAMES: Record<StoreId, string> = {
  steam: 'Steam',
  epic: 'Epic',
  gog: 'GOG',
  xbox: 'Xbox',
  riot: 'Riot',
  own: 'Added by you',
};

export type GameKind = 'game' | 'app';

/** One time a game was played, from opening it to closing it, as Aether timed it. */
export interface GameSession {
  /** ISO date and time. */
  ended: string;
  minutes: number;
}

/** One account's part of a game's times. */
export interface PlayedBy extends Pick<LibraryGame, 'minutesPlayed' | 'minutesTwoWeeks' | 'lastPlayed'> {
  id: string;
}

export interface LibraryGame {
  id: string;
  name: string;
  kind: GameKind;
  /** A picture already on this PC, or null for a plain cover. */
  cover: string | null;
  /** A wide picture for the game's own page, or null to use the cover. */
  hero: string | null;
  stores: StoreId[];
  installed: boolean;
  /** The stores whose copy is on this PC. */
  installedFrom: StoreId[];
  /** The ids of the connected accounts that have it. The Electron version leaves it out. */
  owners?: string[];
  /** How long each of them has played it, if there is more than one. The Electron version leaves it out. */
  playedBy?: PlayedBy[];
  /** Null when it isn't known. */
  sizeBytes: number | null;
  /** Each store's own total, or what Aether has timed for a store that gives none. Null if there is neither. */
  minutesPlayed: number | null;
  /** The part of it that only Aether timed, so there may have been more. The Electron version leaves it out, like the one below. */
  minutesTimed?: number;
  /** The stores that give no total for it. */
  timedStores?: StoreId[];
  /** The part of it in the last 14 days, from the store if it says. Stores don't say which days. */
  minutesTwoWeeks: number | null;
  /** The last 7 days, which only Aether's own timing can give. Null for now, because that misses anything played while Aether was closed. */
  minutesThisWeek: number | null;
  /** ISO date and time, or null if there is no record of it being played. */
  lastPlayed: string | null;
  /** The last time it was played, or null if Aether wasn't open for all of it. The Electron version leaves it out. */
  lastSession?: GameSession | null;
  /** Whether the owner joined it from more than one card. The Electron version leaves it out. */
  joined?: boolean;
  /** The stores it's installed from that Aether can ask to remove it. The Electron version leaves it out. */
  uninstallFrom?: StoreId[];
  /** When Aether first noticed the owner had it. Null if that was before Aether began to look. The Electron version leaves it out. */
  added?: string | null;
  /** The file the owner added for it. Null for anything only from a store. The Electron version leaves it out. */
  own?: OwnFile | null;
}

/** A file the owner added as a game or app, with what they chose for it. */
export interface OwnFile {
  /** Its full path. */
  file: string;
  name: string;
  kind: GameKind;
  /** As the owner typed them. Empty if there are none. */
  options: string;
  cover: string | null;
  /** Whether the file has gone, or its drive isn't connected. */
  missing: boolean;
}

/** A file the owner has just picked, before it's added. */
export interface PickedFile {
  /** What to add it by, because the page can't name a file itself. */
  pick: number;
  file: string;
  /** A name to start from. */
  name: string;
  /** Whether it looks like something that installs a game, instead of the game. */
  installer: boolean;
  /** The id of the game in the library that this file already is. */
  already: string | null;
  /** The name of a store's game whose folder it's in. */
  inside: string | null;
}

/** What came of picking or dropping a file. Both are null if the owner cancelled. */
export interface PickResult {
  picked: PickedFile | null;
  problem: string | null;
}

/** What happens as a file is dragged over the window. */
export type FileDrag = { step: 'over' } | { step: 'left' } | { step: 'dropped'; result: PickResult };

/** What the owner chose for a file they are adding or changing. `picture` comes from `coverToSend`. */
export interface OwnChoice {
  name: string;
  kind: GameKind;
  options: string;
  cover: { kind: 'keep' } | { kind: 'plain' } | { kind: 'new'; picture: string };
}

export interface Achievement {
  /** The store's id for it. */
  id: string;
  name: string;
  description: string;
  /** True if the game's makers want its details kept secret until it's unlocked. */
  hidden: boolean;
  unlocked: boolean;
  /** ISO date and time, or null if it's locked or the store didn't note when. */
  unlockedAt: string | null;
  /** How far along a locked one is, if the store counts it. */
  progress: { done: number; total: number } | null;
  /** The share of players who have it, from 0 to 100, or null if the store hasn't saved that. */
  rarity: number | null;
  /** A picture already on this PC, or null for a plain one. */
  picture: string | null;
}

export interface InstallSize {
  bytes: number;
  /** Smaller, because stores compress what they send. Null if the store hasn't said. */
  downloadBytes: number | null;
}

/** One of this PC's own drives. */
export interface Drive {
  /** Such as "C:". */
  name: string;
  freeBytes: number;
}

/** What a game's own page shows on top of `LibraryGame`. All of it was already on this PC. */
export interface GameDetails {
  about: string | null;
  developers: string[];
  /** The Electron version leaves them out. */
  publishers?: string[];
  /** Empty if the game has none. Null if they aren't known. */
  achievements: Achievement[] | null;
  /** The id of the connected account they belong to, or null if it isn't known or they are from every account together. The Electron version leaves it out. */
  achievementsOf?: string | null;
  /** How big it would be on this PC, or null if the store hasn't saved that. The Electron version leaves it out. */
  installSize?: InstallSize | null;
  /** Ids from `src/renderer/lib/tags.ts`. The Electron version leaves them out. */
  tags?: string[];
  /** Why the achievements can't be shown, in plain words, or null if nothing went wrong. */
  problem: string | null;
}

export interface StorePrice {
  store: StoreId;
  pence: number;
}

export interface StoreGame {
  id: string;
  name: string;
  cover: string | null;
  /** The stores the owner already has it from. */
  ownedOn: StoreId[];
  prices: StorePrice[];
  /** Ids from `src/renderer/lib/tags.ts`. The Electron version leaves them out. */
  tags?: string[];
}

/** What a store says about a game it sells. The words are the store's own, as plain text. */
export interface StorePage {
  /** The store this came from, or null if none of them gave anything. */
  from: StoreId | null;
  description: string | null;
  developers: string[];
  publishers: string[];
  /** ISO date and time, or null if it isn't known. */
  released: string | null;
  /** What the store's own customers think, or null if it doesn't say. */
  reviews: { percent: number; count: number } | null;
  /** A wide picture, or null to use the cover. */
  hero: string | null;
  screenshots: string[];
  /** Why there is no description, in plain words, or null if there is one. */
  problem: string | null;
}

/** A developer or publisher, and the ids of their games in `StoreData`. */
export interface StoreMaker {
  /** What Steam says about them, or null if it says nothing. */
  description: string | null;
  picture: string | null;
  developed: string[];
  /** Leaves out any they also developed. */
  published: string[];
}

/** What a look round this PC found. */
export interface LibraryScan {
  games: LibraryGame[];
  /** The stores Aether knows how to look for. */
  storesChecked: StoreId[];
  /** The stores that are on this PC. */
  storesFound: StoreId[];
  /** Anything that had to be skipped, in plain words. */
  problems: string[];
  /** Stores the owner disconnected, whose games are left out until they ask for them back. */
  storesHidden: StoreId[];
  /** Stores whose own list on this PC says everything the owner has. */
  storesWhole?: StoreId[];
  scannedAt: string;
}

/** Games for sale, from the last time the stores were checked. */
export interface StoreData {
  /** When the oldest price here was checked. */
  checkedAt: string;
  games: StoreGame[];
  /** The stores with more games to load. */
  more: StoreId[];
  /** The ids of the last games the owner looked at, newest first. The Electron version leaves it out. */
  viewed?: string[];
}

export interface HomeData {
  library: LibraryGame[];
  /** Null until the owner has checked prices. */
  store: StoreData | null;
}

/** One connection Aether made. */
export interface ActivityEntry {
  id: number;
  /** ISO date and time. */
  at: string;
  /** Such as "Checked prices". */
  reason: string;
  address: string;
  failed: boolean;
}

export interface AetherSettings {
  theme: ThemeChoice;
  /** Whether Aether dresses up for times of year such as New Year. Missing in the older version. */
  seasonal?: boolean;
  /** Whether a game's page takes its colours from the game's pictures. Missing in the older version. */
  gameColours?: boolean;
  /** One of ZOOM_LEVELS. */
  zoom: number;
  /** True unless the owner has chosen Offline. */
  online: boolean;
  /** Newest first. */
  activity: ActivityEntry[];
  /** Every store, in the usual order. */
  accounts: StoreAccount[];
  /** Whether each game says which connected account has it. Missing in the older version. */
  showAccounts?: boolean;
  /** Whether closing the window leaves Aether running in the tray. Missing in the older version. */
  stayInTray?: boolean;
  /** Whether the page makes a soft click as the owner moves around. Missing in the older version. */
  menuSounds?: boolean;
  /** Missing in the older version, which has no pop-ups. */
  popups?: PopupChoice;
  /** Missing in the older version too. */
  sound?: SoundChoice;
  /** Missing in the older version, which has no overlay. */
  overlay?: OverlayState;
  /** Missing in the older version, where Home and the Library can't be changed. */
  layout?: Layout;
  /** The last version whose news the owner has seen, such as "v0.47.0". Null if Aether is new on this PC. Missing in the older version. */
  showcased?: string | null;
  /** What Nimbus has on and has in his room, by id. Missing in the older version. */
  wearing?: string[];
}

/** What happens when an achievement unlocks. */
export interface PopupChoice {
  show: boolean;
  /** Only used if they show. */
  sound: boolean;
}

/** The sounds that come with Aether. */
export const SOUNDS = ['tap', 'glass', 'velvet', 'dawn'] as const;

/** `own` is from the owner's own file. */
export type Sound = (typeof SOUNDS)[number] | 'own';

export interface SoundChoice {
  chosen: Sound;
  /** What the owner's own file was called. Null until they add one. */
  own: string | null;
  /** Out of 100. */
  volume: number;
}

/** The keys that can open the overlay. */
export const SHORTCUTS = ['Alt+O', 'Alt+Home', 'Shift+F8', 'Ctrl+Shift+O'] as const;

export type Shortcut = (typeof SHORTCUTS)[number];

/** Whether the overlay can be opened, and how. */
export interface OverlayChoice {
  show: boolean;
  shortcut: Shortcut;
}

export interface OverlayState extends OverlayChoice {
  /** Whether another program already has the shortcut, so it does nothing in Aether. */
  taken: boolean;
}

/** A game or app from the library that is open now. */
export interface RunningGame {
  id: string;
  /** When its program started. Null if Windows won't say. */
  since: string | null;
}

/** The game that has just closed, for the card on Home. */
export interface JustPlayed {
  /** The game's id in the library. */
  game: string;
  /** The store whose copy was played. */
  store: StoreId;
  /** ISO dates and times. */
  started: string;
  ended: string;
  /** Without any time the PC was asleep. */
  minutes: number;
  /** The ones unlocked meanwhile, newest first. Null if the game has none, or if Aether can't tell. */
  achievements: Achievement[] | null;
  /** Why Aether can't tell. Empty if it can. */
  problem: string;
}

/** What the overlay shows about the game behind it. */
export interface OverlayView {
  shortcut: Shortcut;
  /** Null if what is behind isn't a game in the library. `since` is when it started, if Windows says. */
  game: { name: string; cover: string | null; since: string | null } | null;
}

/** What is playing in another program, such as Spotify. */
export interface Song {
  /** What Windows calls the program. */
  player: string;
  /** What people call it. Null if Aether doesn't know. */
  app: string | null;
  title: string;
  /** Empty if the program doesn't say. */
  artist: string;
  picture: string | null;
  playing: boolean;
  canPause: boolean;
  canSkip: boolean;
  canGoBack: boolean;
}

/** `play` also pauses. */
export type SongButton = 'play' | 'skip' | 'back';

/** What one pop-up says. */
export interface AchievementPopup {
  title: string;
  description: string;
  game: string;
  picture: string | null;
  /** Whether it's about a game's price, so the picture is its wide cover. The Electron version leaves it out. */
  price?: boolean;
}

/** When to say that a game on the wishlist costs less: each time its lowest price goes down, or at a price in pence. */
export type WishAlert = { kind: 'drop' } | { kind: 'price'; pence: number } | { kind: 'off' };

export interface WishPrice extends StorePrice {
  /** The usual price, or null unless the store says that this is less. */
  was: number | null;
}

export interface Wish {
  id: number;
  name: string;
  /** Its id in `StoreData`, or null if no store is known to sell it now. */
  game: string | null;
  cover: string | null;
  /** The cheapest first. */
  prices: WishPrice[];
  ownedOn: StoreId[];
  alert: WishAlert;
  /** The lowest price when it was added. */
  addedPence: number | null;
  /** Whether it got cheaper since the owner last looked at the wishlist. */
  isNew: boolean;
}

export interface Wishlist {
  /** The last one added first. */
  games: Wish[];
  /** When the oldest price here was checked, or null if there are none. */
  checkedAt: string | null;
  /** Whether an alert also shows a pop-up. */
  popups: boolean;
  /** What Epic is giving away now, on the wishlist or not. */
  free: FreeGame[];
  /** Whether each new one also shows a pop-up. */
  freePopups: boolean;
}

/** A game that is free to keep, for whoever gets it in time. */
export interface FreeGame {
  /** Its id in `StoreData`. */
  game: string;
  name: string;
  cover: string | null;
  ends: string;
  ownedOn: StoreId[];
  /** Whether it became free since the owner last looked at the wishlist. */
  isNew: boolean;
}

/** What happened after changing the wishlist or checking its prices, and how it is now. */
export interface WishChange extends ActionResult {
  wishlist: Wishlist;
}

/** Whether Aether is connected to a store. "hidden" means the owner disconnected it, so its games are out of view. */
export interface StoreAccount {
  store: StoreId;
  state: 'unavailable' | 'ready' | 'connected' | 'hidden';
  /** When its list of owned games was last checked, or null if it isn't connected. */
  checkedAt: string | null;
  /** Why the last check didn't work, in plain words, or null. */
  problem: string | null;
  /** Each account that is connected. The Electron version has only one, and leaves this out. */
  accounts?: ConnectedAccount[];
  /** Accounts that have used the store on this PC and aren't connected. The Electron version leaves it out. */
  others?: StorePerson[];
}

/** An account as its store shows it. */
export interface StorePerson {
  id: string;
  /** Null if the store hasn't saved it on this PC. */
  name: string | null;
  /** A picture already on this PC, or null for a plain one. */
  picture: string | null;
  /** Whether the store's app is using this one. */
  inUse: boolean;
}

export interface ConnectedAccount extends StorePerson {
  checkedAt: string;
  problem: string | null;
}

/** What a store is doing with a download right now. "stopped" means it isn't moving and the store hasn't said why. */
export type DownloadStatus = 'downloading' | 'preparing' | 'installing' | 'paused' | 'waiting' | 'stopped';

/** A game a store's own app is downloading or updating. Aether only watches. */
export interface GameDownload {
  id: string;
  name: string;
  cover: string | null;
  store: StoreId;
  status: DownloadStatus;
  /** True for a new version of a game that is already installed. */
  update: boolean;
  /** Null when the store hasn't said yet. */
  totalBytes: number | null;
  doneBytes: number | null;
  /** True when the amount done is worked out by Aether, not given by the store. */
  estimated: boolean;
  /** The speed the store last wrote down, and when. Null if there isn't a recent one. */
  speed: { mbps: number; at: string } | null;
}

/** An installed game whose store has an update for it. */
export interface WaitingUpdate {
  /** The game's id, which another store's copy can share. */
  id: string;
  store: StoreId;
}

/** A download or update that a store's own records say has finished. */
export interface FinishedDownload {
  /** The game's id, which another finished download can share. */
  id: string;
  name: string;
  cover: string | null;
  store: StoreId;
  update: boolean;
  /** How large the download was, or null if the store didn't say. */
  totalBytes: number | null;
  finishedAt: string;
}

/** A game whose price is lower than usual, from the store's own answer. */
export interface ReducedGame {
  id: string;
  name: string;
  cover: string | null;
  pence: number;
  /** The usual price in pence, always more than `pence`. */
  was: number;
  /** ISO date and time the price stops, or null if the store doesn't say. */
  ends: string | null;
}

/** The sale on at one store now. Anything the store doesn't say is null, never a guess. */
export interface StoreNews {
  store: StoreId;
  /** Null if it hasn't been checked recently enough to go by. */
  checkedAt: string | null;
  /** The store's own name for the sale, such as "Steam Winter Sale". */
  name: string | null;
  /** The store's own picture for the sale. */
  banner: string | null;
  /** How many games have a lower price. */
  count: number | null;
  /** Some of those games. */
  games: ReducedGame[];
  /** Whether the store couldn't be reached the last time Aether asked. */
  failed: boolean;
}

/** Something the makers of a game in the library have posted on Steam. */
export interface GamePost {
  id: string;
  /** The game's id in the library. */
  gameId: string;
  title: string;
  /** How it starts, as plain text. */
  summary: string | null;
  /** `update` is a new version of the game, and `stream` is something to watch live. */
  kind: 'update' | 'stream' | 'news';
  /** Whether there is a video in it. */
  video: boolean;
  /** Null to use the game's own picture. */
  picture: string | null;
  /** ISO date and time. */
  at: string;
}

/** A piece of a post, which can have others inside. */
export type PostPart =
  | { kind: 'text'; text: string }
  | { kind: 'bold' | 'italic' | 'underline' | 'struck' | 'paragraph' | 'item' | 'table' | 'row' | 'quote' | 'spoiler'; inside: PostPart[] }
  /** `link` is its number, to open it by. `site` is where it goes, such as "example.com". */
  | { kind: 'link'; link: number; site: string; inside: PostPart[] }
  | { kind: 'heading'; level: 2 | 3; inside: PostPart[] }
  | { kind: 'list'; ordered: boolean; inside: PostPart[] }
  | { kind: 'cell'; head: boolean; inside: PostPart[] }
  | { kind: 'rule' }
  | { kind: 'picture'; src: string }
  /** To open in the browser by its link's number, or on the post's own page if it has none. */
  | { kind: 'video'; link: number | null };

/** A whole post, to read in Aether. */
export interface PostPage {
  /** Empty if only its start is saved. */
  parts: PostPart[];
  /** Whether it has pictures on sites other than Steam's, which are left out. */
  leftOut: boolean;
}

/** A guide that a player has written about a game on Steam. */
export interface GuideCard {
  id: string;
  title: string;
  summary: string | null;
  /** The name its writer shows on Steam. */
  author: string | null;
  picture: string | null;
  /** How many out of 100 voted for it. Null if few people have voted. */
  liked: number | null;
  /** ISO date and time. */
  updated: string | null;
}

export interface GuideList {
  guides: GuideCard[];
  /** Why there are none, in words to show the owner. */
  problem: string | null;
  /** Whether the owner has to connect Steam first. */
  connect: boolean;
}

/** A whole guide, to read in Aether. */
export interface GuidePage {
  sections: { title: string | null; parts: PostPart[] }[];
  /** Whether it has pictures that Aether couldn't get from Steam's sites. */
  leftOut: boolean;
  problem: string | null;
}

/** A part of a game's community on Steam, to open in the browser. */
export type Community = 'guides' | 'discussions';

export interface GameNews {
  /** When the game that was checked longest ago was checked, or null if none have been. */
  checkedAt: string | null;
  /** Newest first. */
  posts: GamePost[];
  /** Whether Steam couldn't be reached the last time Aether asked. */
  failed: boolean;
}

/** A month or a year of play. Anything that isn't known is null or empty, never a guess. */
export interface Recap {
  /** Such as "2027-01", or "2027" for a year. */
  id: string;
  /** Whether the month or year hasn't ended yet. */
  soFar: boolean;
  /** The last day it can be opened from the top bar, such as "2027-02-03". */
  closes: string;
  minutes: number;
  /** The part of `minutes` that a store counted while Aether was closed. Nobody knows which days it was on. */
  missedMinutes: number;
  /** How many days had any play that Aether timed. */
  days: number;
  gameCount: number;
  /** The most played first, up to 5. `sessions` is 0 if only its store counted it. */
  games: { id: string; name: string; cover: string | null; hero: string | null; minutes: number; sessions: number }[];
  /** The most played first. The store is null for games in more than one, from before Aether noted which copy was played. */
  stores: { store: StoreId | null; minutes: number }[];
  /** `day` is when it started, such as "2027-01-17". */
  longest: { game: string; minutes: number; day: string } | null;
  /** 0 is Monday. */
  busiestWeekday: number | null;
  /** `rarest` is the one the fewest players have, or null if no store has saved that. */
  achievements: { count: number; games: number; rarest: { name: string; game: string; rarity: number } | null } | null;
  /** The minutes in each month, for a year. Empty for a month. */
  months: number[];
}

/** An older recap, for the list in the Library. */
export interface PastRecap {
  id: string;
  minutes: number;
  /** The game played most. */
  game: string;
  cover: string | null;
}

export interface Recaps {
  /** The ids of those in the top bar now, a year before a month. */
  open: string[];
  /** The one that should fill the window, because it hasn't yet. */
  due: string | null;
  /** The newest first. */
  past: PastRecap[];
}

/** What was played today and in the 6 days before. */
export interface Week {
  minutes: number;
  /** The part of `minutes` that a store counted while Aether was closed. Nobody knows which days it was on. */
  missedMinutes: number;
  /** Oldest first, and always 7. Only what Aether timed. `day` is such as "2027-01-17". */
  days: { day: string; minutes: number }[];
  gameCount: number;
  /** The game played most. */
  most: string | null;
  /** The day Aether first timed a game, if the week had already begun. */
  since: string | null;
}

/** One time a game was played, as Aether timed it. */
export interface PastPlay {
  started: string;
  minutes: number;
  /** Whether Aether saw it close. If not, it's still open, or was played for longer than this. */
  finished: boolean;
}

/** What was played each day for the last year. */
export interface PlayYear {
  /** Oldest first. The first is always a Monday and the last is today. Only what Aether timed. `most` is the game played most. */
  days: { day: string; minutes: number; most: string | null }[];
  /** The day Aether first timed a game, if that was after the first of them. */
  since: string | null;
}

/** One game's play today and in the 13 days before. */
export interface PlayDays {
  /** Only what Aether timed. */
  minutes: number;
  /** What a store counted while Aether was closed. Nobody knows which days it was on, so it isn't in `minutes`. */
  missedMinutes: number;
  /** Oldest first, and always 14. `day` is such as "2027-01-17". */
  days: { day: string; minutes: number }[];
  /** The day Aether first timed any game. */
  since: string | null;
  /** The same as in `LibraryGame`, but up to date while the game is open. */
  minutesTimed: number;
  /** Each time it was played, newest first. Only the last ones. */
  history: PastPlay[];
  /** When in the day it has been played, for as long as Aether has timed it. */
  times: DayParts;
}

/** The minutes played in each part of the day. `src/renderer/lib/times.ts` says when each one is. */
export interface DayParts {
  morning: number;
  afternoon: number;
  evening: number;
  night: number;
}

/** Something to earn in Aether, and how far the owner has got. */
export interface Badge {
  /** Its name and picture are in `src/renderer/lib/badges.ts`. */
  id: string;
  /** Never more than `goal`. */
  done: number;
  goal: number;
  /** When Aether noticed it was earned. Null until it is. */
  earned: string | null;
}

export interface Badges {
  all: Badge[];
  /** The ids of those earned since Aether last looked. */
  fresh: string[];
}

/** Something for Nimbus, or for his room. */
export interface NimbusItem {
  /** Its name and picture are in `src/renderer/lib/stardust.ts`. */
  id: string;
  /** What it goes instead of. Any number of things fit. */
  place: 'head' | 'face' | 'neck' | 'cape' | 'thing' | 'wall' | 'rug' | 'bed';
  /** In stardust. */
  price: number;
  unlocked: boolean;
  /** Whether he has it on, or it is in his room. */
  used: boolean;
}

/** What Nimbus gets for the owner's achievements. There is no other way to get any. */
export interface Stardust {
  balance: number;
  /** How much there has been altogether. */
  earned: number;
  /** How much of it is new since Aether last looked, and for how many achievements. */
  fresh: number;
  freshFor: number;
  items: NimbusItem[];
}

export interface StardustChange extends ActionResult {
  stardust: Stardust;
}

/** The owner's profile. It is only on this PC. */
export interface Profile {
  name: string | null;
  /** One of the ids in `src/renderer/lib/profile.ts`, or null for the owner's own. */
  picture: string | null;
  /** The address of the owner's own picture, whether or not it is the one chosen. Null until they add one. */
  own: string | null;
  /** What they are up to, in their own words. */
  status: string | null;
}

/** One the owner has unlocked, with its game. */
export interface ProfileAchievement extends Pick<Achievement, 'id' | 'name' | 'description' | 'unlockedAt' | 'rarity' | 'picture'> {
  gameId: string;
  game: string;
}

/** Achievements across every game, as far as its store has saved them on this PC. */
export interface ProfileAchievements {
  unlocked: number;
  total: number;
  /** How many games those are in. */
  games: number;
  /** The ids of games with every one unlocked, the last one finished first. */
  finished: string[];
  /** The ids of games Nimbus has a trophy for. Some may have got more achievements since. */
  trophies: string[];
  /** The newest first. */
  latest: ProfileAchievement[];
  /** The ones the fewest players have first. */
  rarest: ProfileAchievement[];
  /** When the oldest one was unlocked. */
  first: string | null;
}

/** A game Nimbus has a trophy for, because every achievement in it was unlocked. */
export interface Trophy {
  gameId: string;
  /** ISO date and time of the last one, or null if the store didn't note it. */
  finished: string | null;
  /** How many there were then. */
  achievements: number;
  /** How many the game has been given since. It keeps its trophy. */
  added: number;
}

/** How far the owner is through a game's achievements. */
export interface TrophyStart {
  gameId: string;
  unlocked: number;
  total: number;
}

/** One achievement on the wall of Nimbus's room. */
export type ShownAchievement = Pick<ProfileAchievement, 'gameId' | 'id'>;

/** Nimbus's room, on the owner's profile. */
export interface Room {
  /** The last one finished first. */
  trophies: Trophy[];
  /** The closest to a trophy first. */
  started: TrophyStart[];
  /** Every achievement that could go on show. */
  unlocked: ProfileAchievement[];
  /** Null until the owner chooses, when the page picks some. */
  shown: ShownAchievement[] | null;
}

/** What happened after asking for something, in words to show the owner. */
export interface ActionResult {
  ok: boolean;
  message: string;
}

/** One of the owner's own groups of games. It is only in Aether, never in a store. */
export interface Collection {
  id: number;
  name: string;
  /** Ids of games in the library. The engine leaves a smart one empty, and the page works out which games fit. */
  games: string[];
  /** Only there for a smart one. */
  rules: CollectionRules | null;
  /** Null or missing until the owner chooses one. */
  colour?: MarkColour | null;
  icon?: MarkIcon | null;
}

/** The colours and small pictures a collection can have, in the order they are offered. The same as in src-tauri/core/src/shared.rs. */
export const MARK_COLOURS = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'] as const;
export const MARK_ICONS = ['heart', 'flag', 'trophy', 'people', 'sword', 'puzzle', 'car', 'moon', 'clock', 'leaf'] as const;
export type MarkColour = (typeof MARK_COLOURS)[number];
export type MarkIcon = (typeof MARK_ICONS)[number];

/** What a game has to be to go in a smart collection. It has to fit them all, and with none nothing goes in. */
export interface CollectionRules {
  installed: boolean | null;
  /** `little` is under 2 hours, and `ago` is not in the last 3 months. */
  played: 'never' | 'little' | 'ago' | null;
  /** From any of these. */
  stores: StoreId[];
  /** With all of these. */
  tags: string[];
}

export interface Shelves {
  /** Ids of games in the library. */
  favourites: string[];
  /** In the order they were made. */
  collections: Collection[];
  /** Ids of games the owner doesn’t want to see. They stay in their collections. */
  hidden: string[];
  /** Ids of games at the top of Home, in the order they were pinned. */
  pinned: string[];
  /** What the owner wants to play next, the first one first. */
  next: string[];
  /** Their favourite games of all time, the best first. */
  top: string[];
}

/** What the owner thinks of a game. Only ever kept in Aether. */
export interface Review {
  id: number;
  /** The game's id in the library. None are left once it's gone, and there are two if its cards were separated. */
  games: string[];
  /** What the game was called when this was last changed. */
  name: string;
  /** From 1 to 10. */
  rating: number | null;
  /** Empty if there is only a rating. */
  words: string;
  written: string;
  changed: string;
}

export interface ReviewChange extends ActionResult {
  /** The last one changed first. Null if they can't be read. */
  reviews: Review[] | null;
  /** The one that this deleted, for putting it back. */
  deleted: number | null;
}

/** The lists that the owner puts in order. */
export type OrderedList = 'next' | 'top';

/** How many games each can have. The same as in src-tauri/core/src/collections.rs. */
export const MOST_LISTED = 10;

/** How Guess the game is going. */
export interface Guessing {
  /** Such as 2027-01-01, by this PC's clock. */
  day: string;
  /** The id of the day's game. */
  game: string;
  /** Ids of the games guessed so far. */
  guesses: string[];
  state: 'playing' | 'solved' | 'missed';
  /** How many days in a row it has been solved, up to the last one played. */
  streak: number;
  best: number;
  /** The last day it was solved. */
  solved: string | null;
}

/** What happened after changing favourites or a collection, and how they all are now. The message is empty when it worked. */
export interface ShelfChange extends ActionResult {
  shelves: Shelves;
  /** The one that was made or changed. */
  collection: number | null;
}

/** What happened after joining or separating cards, or changing a file the owner added, and the library now. The message is empty when it worked. */
export interface LibraryChange extends ActionResult {
  library: LibraryScan;
  /** The id of the game that was changed, which can be a new one. Null if it has gone. */
  game: string | null;
}

/** What happened after asking the stores, and everything now known. The message is empty when it worked. */
export interface StoreCheck extends ActionResult {
  store: StoreData | null;
}

/** What happened after asking the stores for games with some tags. */
export interface TagCheck extends StoreCheck {
  /** The stores with more of them to load. */
  more: StoreId[];
}

/** What happened after asking the stores for one developer's or publisher's games. */
export interface MakerCheck extends StoreCheck {
  /** The stores with more of them to load. */
  more: StoreId[];
  maker: StoreMaker;
}

/** What happened after checking connected stores. */
export interface AccountCheck extends ActionResult {
  /** True if any store gave its list again. */
  checked: boolean;
}

/** A page that Aether's icons offer. */
export type AskedPage = 'home' | 'library' | 'store';

/** Everything the interface can ask the main process to do. */
export interface AetherBridge {
  /** The owner's wishlist, kept only in Aether. Never connects. The Electron version has none of these. */
  getWishlist?(): Promise<Wishlist>;
  /** Adds a game by its id in `StoreData`. */
  addWish?(gameId: string): Promise<WishChange>;
  removeWish?(id: number): Promise<WishChange>;
  /** Puts back the one removed last. */
  restoreWish?(id: number): Promise<WishChange>;
  setWishAlert?(id: number, alert: WishAlert): Promise<WishChange>;
  /** Asks the stores what these games cost now. Aether also does it by itself every few hours. */
  checkWishes?(): Promise<WishChange>;
  /** The owner has seen what got cheaper, and what is free. */
  wishesSeen?(): Promise<void>;
  setWishPopups?(on: boolean): Promise<WishChange>;
  setFreePopups?(on: boolean): Promise<WishChange>;
  /** The last scan. Aether scans once by itself when it opens. */
  getLibrary(): Promise<LibraryScan>;
  scan(): Promise<LibraryScan>;
  /** More about one game, from what its store has saved on this PC. The achievements are one account's, or every account's together if `account` is null. Never connects. */
  getDetails(gameId: string, account: string | null): Promise<GameDetails>;
  /** Each game's tags, by the game's id, as ids from `src/renderer/lib/tags.ts`. Leaves out games with none. Never connects. Missing in the older version. */
  getTags?(): Promise<Record<string, string[]>>;
  /** Who made each game, as one name by the game's id. Leaves out games it isn't known for. Never connects. Missing in the older version. */
  getMakers?(): Promise<Record<string, string>>;
  /** What was found last time. Never connects. */
  getStore(): Promise<StoreData | null>;
  /** Loads the start of each store's list, unless it was loaded in the last few hours. `force` loads it anyway. */
  loadStore(force: boolean): Promise<StoreCheck>;
  /** Loads the next games from these stores, or from every store if there are none. */
  moreFromStore(stores: StoreId[]): Promise<StoreCheck>;
  /** Asks the stores for games with this name. */
  searchStores(words: string): Promise<StoreCheck>;
  /**
   * Asks these stores, or every store if there are none, for games with all of these tags. The start of each list is only
   * asked for once, and `next` carries on from there. Missing in the older version.
   */
  findTagged?(tags: string[], stores: StoreId[], next: boolean): Promise<TagCheck>;
  /** What is saved about a developer or publisher. Never connects. Missing in the older version, like the one below. */
  getMaker?(name: string): Promise<StoreMaker>;
  /** Asks the stores for their games, and Steam for a description. The start is only asked for once, and `next` carries on from there. */
  findMaker?(name: string, next: boolean): Promise<MakerCheck>;
  /** What a store says about one game it sells. Uses the saved copy if there is a recent one. */
  getStorePage(gameId: string): Promise<StorePage>;
  /** Remembers that the owner looked at this game in the Store. Gives the ids of the last ones, newest first. Missing in the older version, like the one below. */
  viewGame?(gameId: string): Promise<string[]>;
  /** Empties that list. */
  forgetViewed?(): Promise<ActionResult>;
  /** Asks the stores that aren't known to sell this game whether they do. */
  findElsewhere(gameId: string): Promise<StoreCheck>;
  /** Starts the copy from `store`, or the first installed one if that is null. */
  play(gameId: string, store: StoreId | null): Promise<ActionResult>;
  /** The games and apps with a window open, the last one opened first. Never connects. Missing in the older version. */
  getRunning?(): Promise<RunningGame[]>;
  /** The game that closed last. Null once the owner has seen it, or while any game is open. Never connects. Missing in the older version, like the one below. */
  getJustPlayed?(): Promise<JustPlayed | null>;
  /** Forgets the one that ended then, because the owner has closed its card. */
  justPlayedSeen?(ended: string): Promise<void>;
  /** The owner's favourites and collections. Never connects. Missing in the older version, like the rest about them below. */
  getShelves?(): Promise<Shelves>;
  setFavourite?(gameId: string, on: boolean): Promise<ShelfChange>;
  /** Hides games in Aether, or shows them again. Nothing is uninstalled and no store is told. */
  setHidden?(gameIds: string[], on: boolean): Promise<ShelfChange>;
  setPinned?(gameId: string, on: boolean): Promise<ShelfChange>;
  /** Puts a game at a place in a list, counted from 0 among the games there without it. Null takes it out. */
  placeGame?(list: OrderedList, gameId: string, at: number | null): Promise<ShelfChange>;
  /** What the owner thinks of their games, the last one changed first. Never connects. Missing in the older version, like the three below. */
  getReviews?(): Promise<Review[]>;
  /** With no rating and no words, it is deleted. */
  saveReview?(gameId: string, rating: number | null, words: string): Promise<ReviewChange>;
  deleteReview?(id: number): Promise<ReviewChange>;
  /** Puts back the last one that was deleted. */
  restoreReview?(id: number): Promise<ReviewChange>;
  /** Null if Guess the game was never played. */
  getGuessing?(): Promise<Guessing | null>;
  saveGuessing?(guessing: Guessing): Promise<ActionResult>;
  setMenuSounds?(on: boolean): Promise<ActionResult>;
  /** Shows two cards from different stores as one game. No store is told. Missing in the older version, like the two below. */
  joinGames?(gameId: string, otherId: string): Promise<LibraryChange>;
  separateGame?(gameId: string): Promise<LibraryChange>;
  /** Undoes the last of those. `gameId` is the game to follow. */
  undoJoining?(gameId: string): Promise<LibraryChange>;
  /** Shows Windows' file picker, for adding an .exe. Nothing is added yet. Missing in the older version, like the five below. */
  pickFile?(): Promise<PickResult>;
  /** Answers when a file is next dragged over the window, taken away or dropped. Null if something else has asked since. */
  nextDrag?(): Promise<FileDrag | null>;
  /** Answers when the owner next opens a page from Aether's icon on the taskbar or in the tray. Null if something else has asked since. Missing in the older version. */
  nextPage?(): Promise<AskedPage | null>;
  /** Adds the file that was picked last. */
  addOwn?(pick: number, choice: OwnChoice): Promise<LibraryChange>;
  /** `pick` is null to keep the same file. */
  changeOwn?(gameId: string, pick: number | null, choice: OwnChoice): Promise<LibraryChange>;
  /** Only takes it out of Aether, never off the PC. Gives a number to put it back with, or null if it didn't work. */
  removeOwn?(gameId: string): Promise<[number | null, LibraryChange]>;
  restoreOwn?(id: number): Promise<LibraryChange>;
  /** Uses the collection with this name if there is one. `gameId` is a game to put in it, or null. */
  createCollection?(name: string, gameId: string | null): Promise<ShelfChange>;
  /** One that fills itself, with no rules yet. */
  createSmartCollection?(name: string): Promise<ShelfChange>;
  /** Only for a smart one. */
  setCollectionRules?(id: number, rules: CollectionRules): Promise<ShelfChange>;
  renameCollection?(id: number, name: string): Promise<ShelfChange>;
  /** Gives it a colour and a small picture, or takes one away with null. */
  markCollection?(id: number, colour: MarkColour | null, icon: MarkIcon | null): Promise<ShelfChange>;
  /** Never touches the games. */
  deleteCollection?(id: number): Promise<ShelfChange>;
  /** Puts back the collection that was deleted last. */
  restoreCollection?(id: number): Promise<ShelfChange>;
  setInCollection?(id: number, gameId: string, on: boolean): Promise<ShelfChange>;
  /** Asks the store's own app to install a game the owner has. */
  install(gameId: string): Promise<ActionResult>;
  /** Asks a store to remove its copy of a game. Aether deletes nothing itself. Missing in the older version. */
  uninstall?(gameId: string, store: StoreId): Promise<ActionResult>;
  /** Games that stores on this PC are downloading now, the active one first. Never connects. */
  getDownloads(): Promise<GameDownload[]>;
  /** What finished today, newest first, even while Aether was closed. Never connects. Missing in the older version. */
  getFinishedDownloads?(): Promise<FinishedDownload[]>;
  /** Installed games with an update that hasn't gone in yet, from what Steam and Epic have written on this PC. Never connects. Missing in the older version. */
  getWaitingUpdates?(): Promise<WaitingUpdate[]>;
  /** Puts Aether back in front of the store's app. Missing in the older version. */
  comeForward?(): Promise<void>;
  /** Opens the store app's own downloads page, or just the app if it has no address for that page, where a download can be paused or cancelled. */
  openDownloads(store: StoreId): Promise<ActionResult>;
  /** Opens the store's own page for a game, in a window of that store's. The older version uses the owner's browser. It never pays for anything. */
  buy(gameId: string, store: StoreId): Promise<ActionResult>;
  /** Opens the same page in the owner's browser. Missing in the older version, where `buy` does. */
  buyInBrowser?(gameId: string, store: StoreId): Promise<ActionResult>;
  /** Answers when the store's window has closed, or at once if it isn't open. Missing in the older version. */
  storeClosed?(store: StoreId): Promise<void>;
  /** Closes every store's window and deletes the sign-ins they saved. Missing in the older version. */
  signOutOfStores?(): Promise<ActionResult>;
  /** What each store last said about its sale. Never connects. */
  getNews(): Promise<StoreNews[]>;
  /** Asks the stores about their sales, unless they were asked in the last few hours. `force` asks anyway. */
  loadNews(force: boolean): Promise<StoreNews[]>;
  /** Opens a store's page of games on sale in the owner's browser. */
  openSale(store: StoreId): Promise<ActionResult>;
  /** Opens the store's page for one game on sale in the owner's browser. */
  openSaleGame(store: StoreId, gameId: string): Promise<ActionResult>;
  /** What was last found about the owner's games. Never connects. Missing in the older version, like the four below. */
  getGameNews?(): Promise<GameNews>;
  /** Asks Steam about the owner's games, leaving out any it was asked about in the last few hours. `force` asks about them all. */
  loadGameNews?(force: boolean): Promise<GameNews>;
  /** Opens a post on Steam's site in the owner's browser. */
  openGamePost?(postId: string): Promise<ActionResult>;
  /** A whole post, to read here. Only its pictures connect. Null if it's no longer saved. */
  getGamePost?(postId: string): Promise<PostPage | null>;
  /** Opens one of a post's links in the owner's browser, by its number. */
  openPostLink?(postId: string, link: number): Promise<ActionResult>;
  /** Asks Steam for guides about a game, or the ones that fit `words`. Missing in the older version, like the four below. */
  getGuides?(gameId: string, words: string): Promise<GuideList>;
  /** A whole guide, to read here. Only one that `getGuides` found. */
  readGuide?(guideId: string): Promise<GuidePage>;
  /** Opens a guide on Steam's site in the owner's browser. */
  openGuide?(guideId: string): Promise<ActionResult>;
  /** Opens one of a guide's links in the owner's browser, by its number. */
  openGuideLink?(guideId: string, link: number): Promise<ActionResult>;
  /** Opens a part of the game's community on Steam's site in the owner's browser. */
  openCommunity?(gameId: string, part: Community): Promise<ActionResult>;
  getSettings(): Promise<AetherSettings>;
  /** The message is empty when it worked. */
  saveTheme(choice: ThemeChoice): Promise<ActionResult>;
  /** Turns the seasonal themes on or off. The message is empty when it worked. Missing in the older version, like the one below. */
  setSeasonal?(on: boolean): Promise<ActionResult>;
  /** Turns matching each game's colours on or off. The message is empty when it worked. */
  setGameColours?(on: boolean): Promise<ActionResult>;
  /** Gives the window's own bar today's colours, when a season starts or ends while Aether is open. */
  repaint?(): Promise<void>;
  /** Changes how Home and the Library are arranged. The message is empty when it worked. Missing in the older version. */
  saveLayout?(layout: Layout): Promise<ActionResult>;
  /** Stops Nimbus showing what's new in this version by itself again. Missing in the older version. */
  showcaseSeen?(): Promise<void>;
  /** Whether each game says which connected account has it. The message is empty when it worked. Missing in the older version. */
  setShowAccounts?(on: boolean): Promise<ActionResult>;
  /** The message is empty when it worked. Missing in the older version. */
  setStayInTray?(on: boolean): Promise<ActionResult>;
  /** Makes everything in the window bigger or smaller. The message is empty when it worked. */
  setZoom(percent: number): Promise<ActionResult>;
  /** Allows or blocks every connection Aether makes. */
  setOnline(online: boolean): Promise<ActionResult>;
  /** Checks the owner's key with the store, then saves it encrypted if it works. `account` is null for the one the store is using. */
  connectStore(store: StoreId, key: string, account: string | null): Promise<ActionResult>;
  /** Deletes one account's saved key, or every one if `account` is null. Hides the store's games once none is left. Uninstalls nothing. */
  disconnectStore(store: StoreId, account: string | null): Promise<ActionResult>;
  /** Shows a disconnected store's installed games again, without connecting. */
  showInstalled(store: StoreId): Promise<ActionResult>;
  /** Opens the store's page for making a key in the owner's browser. */
  openKeyPage(store: StoreId): Promise<ActionResult>;
  /** Gets connected stores' lists of owned games, if they are more than a few hours old. `force` gets them anyway. */
  refreshAccounts(force: boolean): Promise<AccountCheck>;
  /** Which recaps there are. Never connects. Missing in the older version, like the two below. */
  getRecaps?(): Promise<Recaps>;
  /** Null if it isn't there. */
  getRecap?(id: string): Promise<Recap | null>;
  /** Stops a recap filling the window by itself again. */
  recapShown?(id: string): Promise<void>;
  /** Missing in the older version, which doesn't time games. */
  getWeek?(): Promise<Week>;
  /** Missing in the older version too. */
  getPlayYear?(): Promise<PlayYear>;
  /** Missing in the older version too. */
  getPlayDays?(gameId: string): Promise<PlayDays>;
  /** Looks at how far the owner has got with each badge, and keeps any they have earned. Missing in the older version too. */
  getBadges?(): Promise<Badges>;
  /** Counts any new achievements. Never connects. Missing in the older version, like the three below. */
  getStardust?(): Promise<Stardust>;
  /** Spends stardust on something for Nimbus, and puts it to use. The message is empty when it worked. */
  unlockItem?(id: string): Promise<StardustChange>;
  /** Gives back what the last thing unlocked cost. */
  undoUnlock?(): Promise<StardustChange>;
  /** Puts on or takes off something that is unlocked. */
  useItem?(id: string, on: boolean): Promise<StardustChange>;
  /** How much room is left on each drive in this PC. */
  getDrives?(): Promise<Drive[]>;
  /** The owner's name and picture. Never connects. Missing in the older version, like the seven below. */
  getProfile?(): Promise<Profile>;
  getProfileAchievements?(): Promise<ProfileAchievements>;
  /** Only games with achievements that their store has saved on this PC. Never connects. */
  getAchievementProgress?(): Promise<TrophyStart[]>;
  getRoom?(): Promise<Room>;
  /** Null lets Aether pick again. The message is empty when it worked. */
  showInRoom?(chosen: ShownAchievement[] | null): Promise<ActionResult>;
  /** An empty name takes it away. The message is empty when it worked. */
  renameProfile?(name: string): Promise<ActionResult>;
  /** The same, for their status. */
  setStatus?(status: string): Promise<ActionResult>;
  /** Null is the owner's own. */
  choosePicture?(picture: string | null): Promise<ActionResult>;
  /** Keeps the owner's own picture and chooses it. `picture` comes from `readPicture`. */
  addPicture?(picture: string): Promise<ActionResult>;
}

/** How Aether's own updates are going. */
export interface UpdateState {
  /** False for a copy that GitHub didn't build, which can't tell what is newer than itself. */
  possible: boolean;
  /** Which build this is. Each one GitHub makes has a higher number. */
  build: number;
  /** Whether to install an update as Aether opens, without being asked. */
  onOpening: boolean;
  /** When GitHub last answered, since Aether was opened. */
  checkedAt: string | null;
  /** When Aether will ask again, if GitHub said it was asked too often. */
  retryAt: string | null;
  /** The version of a newer build, such as "v0.15". */
  available: string | null;
  step: 'none' | 'downloading' | 'installing' | 'failed';
  /** How much has been downloaded, out of 100. */
  percent: number;
  problem: string | null;
}

/** Aether's own updates. The older version, on Electron, doesn't have them. */
export interface UpdateBridge {
  getUpdate(): Promise<UpdateState>;
  /** Asks GitHub, unless it was asked in the last 10 minutes, or 2 with `force`. Never asks while GitHub wants Aether to wait. */
  checkForUpdate(force: boolean): Promise<UpdateState>;
  /** Closes Aether's window, shows a small one, and installs the update. Aether then opens again. */
  startUpdate(): Promise<void>;
  /** Goes back to Aether after an update that didn't work. */
  leaveUpdate(): Promise<void>;
  /** The message is empty when it worked. */
  setUpdateOnOpening(on: boolean): Promise<ActionResult>;
}

export interface PopupBridge {
  /** The message is empty when it worked. */
  setPopups(choice: PopupChoice): Promise<ActionResult>;
  /** Also plays it. The message is empty when it worked. */
  chooseSound(sound: Sound): Promise<ActionResult>;
  /** Keeps the owner's own sound, chooses it and plays it. `samples` comes from `readSound`. */
  addSound(name: string, samples: string): Promise<ActionResult>;
  /** Out of 100. Also plays it. The message is empty when it worked. */
  setSoundVolume(volume: number): Promise<ActionResult>;
  /** Shows an invented achievement. */
  testPopup(): Promise<void>;
  /** For the pop-up's own window. Null once there are no more, and then the window closes. */
  nextPopup(): Promise<AchievementPopup | null>;
}

export interface OverlayBridge {
  /** Turns the overlay on or off, or changes its shortcut. The message is empty when it worked. */
  setOverlay(choice: OverlayChoice): Promise<ActionResult>;
  /** Opens it over Aether. */
  tryOverlay(): Promise<void>;
  /** For the overlay's own window, like the ones below. Null if it's about to close. */
  getOverlay(): Promise<OverlayView | null>;
  /** Makes the window visible, once it has something in it. */
  showOverlay(): Promise<void>;
  /** Goes to Aether, or back to the game. */
  closeOverlay(toAether: boolean): Promise<void>;
  /** What is playing. It stays with `player` while that is open. Null if nothing is. */
  getSong(player: string | null): Promise<Song | null>;
  /** False if the program didn't listen. */
  pressSongButton(player: string, button: SongButton): Promise<boolean>;
}
