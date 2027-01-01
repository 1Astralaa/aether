import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { STORE_NAMES, type ActionResult, type AetherBridge, type AskedPage, type AetherSettings, type Badges, type GameDownload, type GameKind, type GameNews, type GamePost, type GuideCard, type HomeData, type Guessing, type LibraryChange, type OrderedList, type JustPlayed, type LibraryGame, type LibraryScan, type FileDrag, type FinishedDownload, type MakerCheck, type OwnChoice, type PickResult, type OverlayBridge, type OverlayChoice, type PopupBridge, type PopupChoice, type Profile, type ProfileAchievements, type Review, type ReviewChange, type Recap, type Recaps, type Room, type PlayYear, type ShelfChange, type Shelves, type ShownAchievement, type Stardust, type StardustChange, type StoreCheck, type StoreGame, type StoreId, type StoreNews, type UpdateBridge, type UpdateState, type Week, type WishAlert, type WishChange, type Wishlist } from '../shared/home';
import { DEFAULT_LAYOUT, type Layout } from '../shared/layout';
import { seasonOn, themeToday } from '../shared/seasons';
import { DEFAULT_THEME, themeInUse, type ThemeChoice } from '../shared/themes';
import { DEFAULT_ZOOM, stepZoom } from '../shared/zoom';
import { AddGame } from './components/AddGame';
import { UninstallGame } from './components/UninstallGame';
import { SeasonNow } from './components/Hat';
import { Wearing } from './components/Outfit';
import { DownloadBar, DOWNLOAD_BAR_ID } from './components/DownloadBar';
import { cardId } from './components/GameCard';
import { QuickLook } from './components/QuickLook';
import { storeCardId } from './components/StoreCard';
import { postCardId } from './components/PostCard';
import { Message, type Said } from './components/Message';
import { RecapView } from './components/RecapView';
import { Showcase } from './components/Showcase';
import { PlayedCard } from './components/PlayedCard';
import { PlayingBar, type OpenNow } from './components/PlayingBar';
import { TitleBar, TopBar } from './components/TopBar';
import { askedFor, isFor, useDownloads, type AskedFor } from './lib/downloads';
import { NO_SHELVES, notHidden } from './lib/collections';
import type { GameMakers } from './lib/groups';
import { withSmart } from './lib/smart';
import { NO_MINI_GAME, type MiniView } from './components/MiniGames';
import { playMenuSound, useMenuSounds } from './lib/menu-sound';
import { NO_GAME_NEWS } from './lib/game-news';
import { showsRow } from './lib/layout';
import { joinable } from './lib/join';
import { foundLine, searchPage, type GameProgress, fitsSomewhere, sizeLine } from './lib/library';
import { useLoading } from './lib/loading';
import { connectedPeople, progressIn, switchLine, type NamedPerson } from './lib/people';
import { samePlay } from './lib/played';
import { NO_PROFILE, pictureOf, readPicture } from './lib/profile';
import { closePanel, isInMenu, navId, useMoving, type MenuPage } from './lib/moving';
import { isMoving } from './lib/riding';
import { useRunning } from './lib/running';
import { UpdatesNow, useUpdates } from './lib/updates';
import { readSound } from './lib/sound';
import { CURRENT_VERSION, VERSIONS, type Version } from './lib/changelog';
import { ratingLine, ratingsOf, reviewOf, type ReviewOrder } from './lib/reviews';
import type { ReviewEdit } from './components/YourReview';
import { replayOf, showcaseSince, type Step } from './lib/showcase';
import { NO_FILTERS, type GameTags } from './lib/suggest';
import { freshLine } from './lib/badges';
import { ITEMS, stardustLine, usedIn } from './lib/stardust';
import { dressIn } from './lib/own-theme';
import { dressGame, useGameColours } from './lib/game-colours';
import { notConnected } from './lib/store';
import { useScrolling } from './lib/scrolling';
import type { SettingsPage } from './lib/settings';
import { keepSame, useSteady } from './lib/steady';
import { useZoomControls } from './lib/zoom';
import { useWindowsIsDark } from './lib/windows-theme';
import { Changelog } from './pages/Changelog';
import { Downloads } from './pages/Downloads';
import { Game, GUIDES_ID } from './pages/Game';
import { guideId, Guides, ReadGuide } from './pages/Guides';
import { Home } from './pages/Home';
import { Library, LIBRARY_MORE_ID, type LibraryView, type OwnActions, type ShelfActions } from './pages/Library';
import { Loading } from './pages/Loading';
import { Maker } from './pages/Maker';
import { News } from './pages/News';
import { NimbusRoom } from './pages/NimbusRoom';
import { PAGES, COMPARE_ID, ROOM_ID, SUGGEST_ID, type PageId } from './pages/pages';
import { Reviews } from './pages/Reviews';
import { PastRecaps } from './pages/PastRecaps';
import { Post } from './pages/Post';
import { Profile as ProfilePage } from './pages/Profile';
import { Settings } from './pages/Settings';
import { ALL_GAMES, Store, STORE_TITLE_ID, type StoreView, type TaggedMore } from './pages/Store';
import { StoreGame as StoreGamePage } from './pages/StoreGame';
import { Compare, type ComparePair } from './pages/Compare';
import { Suggest, type SuggestView } from './pages/Suggest';
import { Wishlist as WishlistPage } from './pages/Wishlist';

const NO_RECAPS: Recaps = { open: [], due: null, past: [] };
/** The same empty list each time, so that nothing is drawn again for it. */
const NOBODY: NamedPerson[] = [];
const NO_PICK: PickResult = { picked: null, problem: null };
const systemClock = () => new Date();
const accountIn = ({ accounts }: AetherSettings, store: StoreId) => accounts.find((account) => account.store === store);

/** An open game from the library, and where to return to afterwards. */
interface OpenGame {
  id: string;
  /** The id of its card. */
  card: string;
  scrollTop: number;
}

/** An open developer or publisher, and what to return to afterwards. */
interface OpenMaker {
  name: string;
  scrollTop: number;
  offerId: string | null;
}

/** An open post, and where to return to afterwards. */
interface OpenGuides {
  /** What the owner last looked for. */
  words: string;
  /** Where the game's page was. */
  scrollTop: number;
  /** The one being read. */
  reading: GuideCard | null;
  /** The one read last, and where the list was then. */
  last: { id: string; scrollTop: number } | null;
}

interface OpenPost {
  post: GamePost;
  scrollTop: number;
}

interface Props {
  bridge: AetherBridge;
  /** Missing if this copy of Aether can't update itself. */
  updates?: UpdateBridge;
  /** Missing in the older version. */
  popups?: PopupBridge;
  /** Missing in the older version. */
  overlay?: OverlayBridge;
  clock?: () => Date;
  /** Every version of Aether. The preview adds an invented one. */
  versions?: Version[];
  /** Whether the page draws the strip at the top, instead of Windows. */
  titleBar?: boolean;
}

/** The same one each time, so that nothing is worked out again for it. */
const NO_GAMES: LibraryGame[] = [];

export function App({ bridge, updates, popups, overlay, clock = systemClock, versions = VERSIONS, titleBar = false }: Props) {
  const [page, setPage] = useState<PageId>('home');
  const [openGame, setOpenGame] = useState<OpenGame | null>(null);
  /** The game for sale that is open in front of the page. */
  const [offerId, setOfferId] = useState<string | null>(null);
  /** The last one is showing. The others are what Back goes through. */
  const [makers, setMakers] = useState<OpenMaker[]>([]);
  const leftMaker = useRef<OpenMaker | null>(null);
  const closedOffer = useRef<string | null>(null);
  /** The id of the card that opened it, because a game can have two in the Store. */
  const offerCard = useRef('');
  const [scan, setScan] = useState<LibraryScan | null>(null);
  const [loaded, setLoaded] = useState({ library: false, store: false });
  const [scanning, setScanning] = useState(false);
  const [store, setStore] = useState<HomeData['store']>(null);
  /** How many answers from the stores are on their way. */
  const [asking, setAsking] = useState(0);
  const [storeProblem, setStoreProblem] = useState('');
  /** Null until it's loaded, or if this copy of Aether has none. */
  const [wishlist, setWishlist] = useState<Wishlist | null>(null);
  const [checkingWishes, setCheckingWishes] = useState(false);
  /** The games that had just got cheaper when the owner opened the wishlist, so that it can say which. */
  const [justCheaper, setJustCheaper] = useState<number[]>([]);
  const [news, setNews] = useState<StoreNews[]>([]);
  const [askingNews, setAskingNews] = useState(false);
  const [gameNews, setGameNews] = useState<GameNews>(NO_GAME_NEWS);
  const [askingGameNews, setAskingGameNews] = useState(false);
  /** The post being read, with its game. Kept whole, so that it stays if the news changes meanwhile. */
  const [openPost, setOpenPost] = useState<OpenPost | null>(null);
  /** Guides for the open game. */
  const [openGuides, setOpenGuides] = useState<OpenGuides | null>(null);
  const leftGuides = useRef<OpenGuides | null>(null);
  const leftPost = useRef<OpenPost | null>(null);
  const [recaps, setRecaps] = useState<Recaps>(NO_RECAPS);
  /** The one filling the window. */
  const [recap, setRecap] = useState<Recap | null>(null);
  /** What had the keyboard before it opened. */
  const beforeRecap = useRef<Element | null>(null);
  /** One is enough each time Aether is open, even if a month and a year are both new. */
  const recapTookOver = useRef(false);
  const leavingRecaps = useRef(false);
  /** What Nimbus is showing, and how far through it is. */
  const [showcase, setShowcase] = useState<{ steps: Step[]; at: number } | null>(null);
  /** The game that has just closed, until the owner has seen its card. */
  const [justPlayed, setJustPlayed] = useState<JustPlayed | null>(null);
  /** The last one whose card was closed, in case an older answer is still on its way. */
  const seenPlayed = useRef<JustPlayed | null>(null);
  /** What had the keyboard before the card opened. */
  const beforePlayed = useRef<Element | null>(null);
  /** The panel for adding an .exe, or for changing the game with this id. */
  const [adding, setAdding] = useState<{ game: string | null; found: PickResult } | null>(null);
  const [picking, setPicking] = useState(false);
  /** Whether a file is being dragged over the window. */
  const [dragging, setDragging] = useState(false);
  /** What had the keyboard before the panel opened. */
  const beforeAdding = useRef<Element | null>(null);
  const [profile, setProfile] = useState<Profile>(NO_PROFILE);
  /** Kept after leaving the page, so that Back returns to the same place on it. Null until the page first opens. */
  const [progress, setProgress] = useState<GameProgress | null>(null);
  const [unlocked, setUnlocked] = useState<ProfileAchievements | null>(null);
  const [week, setWeek] = useState<Week | null>(null);
  const [year, setYear] = useState<PlayYear | null>(null);
  const [badges, setBadges] = useState<Badges | null>(null);
  /** What Nimbus has for the owner's achievements, and what it can unlock. */
  const [stardust, setStardust] = useState<Stardust | null>(null);
  /** What to say about badges and stardust just earned, once nothing else is in front. */
  const [earnedNews, setEarnedNews] = useState<string | null>(null);
  /** The id of the game the owner may want to uninstall, while Aether asks. */
  const [uninstalling, setUninstalling] = useState<string | null>(null);
  const beforeUninstalling = useRef<Element | null>(null);
  /** Nimbus's room. Null until it first opens. */
  const [room, setRoom] = useState<Room | null>(null);
  const leavingRoom = useRef(false);
  const [settings, setSettings] = useState<AetherSettings | null>(null);
  /** Which page of Settings is open, or null for its menu. */
  const [settingsPage, setSettingsPage] = useState<SettingsPage | null>(null);
  const [update, setUpdate] = useState<UpdateState | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const windowsIsDark = useWindowsIsDark();
  const [query, setQuery] = useState('');
  const [view, setView] = useState<LibraryView>({ shelf: 'all', installed: 'any', played: 'any', stores: [], owners: [] });
  /** What to play. The filters are kept until Aether closes. */
  const [suggestView, setSuggestView] = useState<SuggestView>({ filters: NO_FILTERS, seed: 0, turn: 0 });
  /** For the Library's headings. Null until they are asked for. */
  const [gameMakers, setGameMakers] = useState<GameMakers | null>(null);
  /** The scan that a quick look last asked about achievements for. */
  const [lookedFor, setLookedFor] = useState<string | null>(null);
  const [comparing, setComparing] = useState<ComparePair>([null, null]);
  /** Where Compare was opened from, to go back to. */
  const beforeCompare = useRef<{ page: PageId; game: OpenGame | null; scrollTop: number }>({ page: 'library', game: null, scrollTop: 0 });
  const leavingCompare = useRef(false);
  /** Null until What to play has asked for them. */
  const [gameTags, setGameTags] = useState<GameTags | null>(null);
  /** The mini games on Home, kept until Aether closes. */
  const [mini, setMini] = useState<MiniView>(NO_MINI_GAME);
  const beforeSuggest = useRef<'home' | 'library'>('library');
  const leavingSuggest = useRef(false);
  const [savedShelves, setShelves] = useState<Shelves>(NO_SHELVES);
  /** The change being made. Each waits for the one before, so that the last answer is always the newest. */
  const shelving = useRef<Promise<unknown>>(Promise.resolve());
  /** What the owner thinks of their games. Null until it's loaded. */
  const [reviews, setReviews] = useState<Review[] | null>(null);
  /** The same, for a change that waited for the one before it. */
  const latestReviews = useRef<Review[] | null>(null);
  const reviewing = useRef<Promise<unknown>>(Promise.resolve());
  const [reviewOrder, setReviewOrder] = useState<ReviewOrder>('newest');
  const ratings = useMemo(() => ratingsOf(reviews ?? []), [reviews]);
  const leavingReviews = useRef(false);
  const [storeView, setStoreView] = useState<StoreView>(ALL_GAMES);
  /** Which stores have more games with the tags last asked for. */
  const [taggedMore, setTaggedMore] = useState<TaggedMore | null>(null);
  /** Goes up each time the stores' lists are loaded, because that can forget what a search had found. */
  const [loads, setLoads] = useState(0);
  /** Whose progress the owner asked to see, kept from one game to the next. Undefined follows the account the store is using. */
  const [whose, setWhose] = useState<string | null | undefined>();
  const [now, setNow] = useState(clock);
  const [said, setSaid] = useState<Said | null>(null);
  const setMessage = useCallback((text: string) => setSaid(text ? { text } : null), []);
  const dismiss = useCallback(() => setSaid(null), []);
  const scroller = useRef<HTMLDivElement>(null);
  const returnTo = useRef<OpenGame | null>(null);
  const showingTag = useRef(false);
  /** The page to go back to from Downloads. */
  const beforeDownloads = useRef<{ page: PageId; scrollTop: number } | null>(null);
  const leavingDownloads = useRef(false);
  /** The page in the menu that was open last, to go back to from Settings, the Changelog and the profile. */
  const lastInMenu = useRef<{ page: MenuPage; scrollTop: number }>({ page: 'home', scrollTop: 0 });
  /** Stores whose window is open. */
  const shopping = useRef(new Set<StoreId>());
  const people = useMemo(() => connectedPeople(settings?.accounts ?? []), [settings?.accounts]);
  /** The accounts to name on games, or none if the owner turned that off. */
  const named = settings?.showAccounts === false ? NOBODY : people;
  const using = people.filter(({ inUse }) => inUse).map(({ id }) => id).join();
  /** Games the owner asked to install here, that their stores haven't started yet. */
  const [asked, setAsked] = useState<AskedFor[]>([]);

  useEffect(() => {
    let current = true;
    bridge.getSettings().then(
      (saved) => current && setSettings(saved),
      () => {
        if (!current) return;
        setSettings({ theme: DEFAULT_THEME, zoom: DEFAULT_ZOOM, online: false, activity: [], accounts: [] });
        setMessage('Aether couldn’t load your settings. Close Aether and open it again.');
      },
    );
    return () => {
      current = false;
    };
  }, [bridge]);

  useEffect(() => {
    let current = true;
    /** Each part counts as loaded even if it failed, because then the message says so. */
    const load = async <T,>(part: 'library' | 'store', ask: Promise<T>, show: (answer: T) => void) => {
      try {
        const answer = await ask;
        if (current) show(answer);
      } catch {
        if (current) setMessage(`Aether couldn’t load ${part === 'library' ? 'your library' : 'the Store'}. Close Aether and open it again.`);
      }
      if (current) setLoaded((before) => ({ ...before, [part]: true }));
    };
    void load('library', bridge.getLibrary(), setScan);
    void load('store', bridge.getStore(), setStore);
    return () => {
      current = false;
    };
  }, [bridge]);

  // Switching account in the store switches every game to that account's progress, whatever was chosen before.
  useEffect(() => setWhose(undefined), [using]);

  /** The store may have switched account since Aether last looked. */
  const lookForSwitch = useCallback(() => {
    bridge.getSettings().then(({ accounts }) => setSettings((saved) => (saved && JSON.stringify(saved.accounts) !== JSON.stringify(accounts) ? { ...saved, accounts } : saved)), () => {});
  }, [bridge]);

  // Picks up games installed or played while Aether was in the background.
  useEffect(() => {
    const refresh = () => {
      setNow(clock());
      bridge.scan().then(setScan, () => {});
      lookForSwitch();
    };
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [bridge, clock, lookForSwitch]);

  // Aether may be in view beside the store, so this doesn't wait for a click.
  const anyPeople = people.length > 0;
  useEffect(() => {
    if (!anyPeople) return;
    const timer = setInterval(lookForSwitch, 10_000);
    return () => clearInterval(timer);
  }, [anyPeople, lookForSwitch]);

  // Keeps the greeting and "yesterday" right if Aether is left open.
  useEffect(() => {
    setNow(clock());
    const timer = setInterval(() => setNow(clock()), 60_000);
    return () => clearInterval(timer);
  }, [clock]);

  // Going back from a game returns to the same place, with the same game selected.
  useLayoutEffect(() => {
    if (openGame || !returnTo.current) return;
    const { id, card, scrollTop } = returnTo.current;
    returnTo.current = null;
    // Under headings in the Library, a card that was only just added has another id.
    (document.getElementById(card) ?? document.querySelector<HTMLElement>(`[data-game="${CSS.escape(id)}"] .card-open`))?.focus({ preventScroll: true });
    scroller.current?.scrollTo(0, scrollTop);
  }, [openGame]);

  // Guides start from the top. Leaving one returns to its place in the list, and leaving the list returns to its button.
  useLayoutEffect(() => {
    const left = leftGuides.current;
    // Another page has opened since.
    if (!openGame) return;
    if (!left) {
      if (openGuides) scroller.current?.scrollTo(0, 0);
    } else if (!openGuides) scroller.current?.scrollTo(0, left.scrollTop);
  }, [openGuides !== null, openGuides?.reading?.id]);
  // After the game's page has given the keyboard to its title. This scrolls too, because the rest of the page takes a moment to load.
  useEffect(() => {
    if (!openGuides && openGame && leftGuides.current) document.getElementById(GUIDES_ID)?.focus();
    leftGuides.current = null;
  }, [openGuides !== null]);

  // The same for a post. A game opened from one goes back to it first.
  useLayoutEffect(() => {
    if (openPost || !leftPost.current) return;
    const { post, scrollTop } = leftPost.current;
    leftPost.current = null;
    document.getElementById(postCardId(post.id))?.focus({ preventScroll: true });
    scroller.current?.scrollTo(0, scrollTop);
  }, [openPost]);

  // A developer or publisher starts from the top. Going back returns to the same place.
  useLayoutEffect(() => {
    const left = leftMaker.current;
    leftMaker.current = null;
    if (left || makers.length) scroller.current?.scrollTo(0, left?.scrollTop ?? 0);
  }, [makers]);

  // Closing a game for sale returns to its card. The page behind never moved.
  useLayoutEffect(() => {
    if (offerId || !closedOffer.current) return;
    (document.getElementById(offerCard.current) ?? document.getElementById(storeCardId(closedOffer.current)))?.focus({ preventScroll: true });
    closedOffer.current = null;
  }, [offerId]);

  // Choosing a tag on a game's page starts from the top of the Store.
  useLayoutEffect(() => {
    if (!showingTag.current) return;
    showingTag.current = false;
    document.getElementById(STORE_TITLE_ID)?.focus({ preventScroll: true });
  }, [page, offerId, storeView]);

  // Going back from past recaps returns to the menu that opened them.
  useLayoutEffect(() => {
    if (!leavingRecaps.current) return;
    leavingRecaps.current = false;
    document.getElementById(LIBRARY_MORE_ID)?.focus();
  }, [page]);

  // The same for the owner's reviews.
  useLayoutEffect(() => {
    if (!leavingReviews.current) return;
    leavingReviews.current = false;
    document.getElementById(LIBRARY_MORE_ID)?.focus();
  }, [page]);

  // The same for What to play, which has its own button on Home.
  useLayoutEffect(() => {
    if (!leavingSuggest.current) return;
    leavingSuggest.current = false;
    (document.getElementById(SUGGEST_ID) ?? document.getElementById(LIBRARY_MORE_ID))?.focus();
  }, [page]);

  // Going back from Compare returns to the button on the game's page, or the one in the Library. Runs after that page has taken the keyboard.
  useEffect(() => {
    if (!leavingCompare.current) return;
    leavingCompare.current = false;
    (document.getElementById(COMPARE_ID) ?? document.getElementById(LIBRARY_MORE_ID))?.focus({ preventScroll: true });
    scroller.current?.scrollTo(0, beforeCompare.current.scrollTop);
  }, [page]);

  // Going back from Nimbus's room returns to the button on the profile that opened it.
  useLayoutEffect(() => {
    if (!leavingRoom.current) return;
    leavingRoom.current = false;
    document.getElementById(ROOM_ID)?.focus({ preventScroll: true });
  }, [page]);

  // Closing a recap returns to what opened it.
  useLayoutEffect(() => {
    if (recap || !beforeRecap.current) return;
    (beforeRecap.current as HTMLElement).focus({ preventScroll: true });
    beforeRecap.current = null;
  }, [recap]);

  // Going back from Downloads returns to the same place on the page before it.
  useLayoutEffect(() => {
    if (!leavingDownloads.current) return;
    leavingDownloads.current = false;
    scroller.current?.scrollTo(0, beforeDownloads.current?.scrollTop ?? 0);
    (document.getElementById(DOWNLOAD_BAR_ID) ?? document.getElementById(LIBRARY_MORE_ID))?.focus({ preventScroll: true });
  }, [page]);

  const leaveMenu = () => {
    if (!isInMenu(page)) return;
    // With a game or post open, the page itself is where it was left.
    const { scrollTop } = openPost ?? openGame ?? makers[0] ?? scroller.current ?? { scrollTop: 0 };
    lastInMenu.current = { page, scrollTop };
  };

  const go = useSteady((next: PageId) => {
    leaveMenu();
    setPage(next);
    setSettingsPage(null);
    setOpenGame(null);
    setOpenGuides(null);
    setOpenPost(null);
    setMakers([]);
    setOfferId(null);
    setMessage('');
    scroller.current?.scrollTo(0, 0);
  });

  /** Null opens the menu of Settings. */
  const openSettings = (next: SettingsPage | null) => {
    go('settings');
    setSettingsPage(next);
  };

  const search = (words: string) => {
    setQuery(words);
    const next = searchPage(words, page, openGame !== null || makers.length > 0);
    if (next) go(next);
  };

  const open = (game: LibraryGame, row?: string) => {
    setOpenGuides(null);
    setOpenGame({ id: game.id, card: cardId(game.id, row), scrollTop: scroller.current?.scrollTop ?? 0 });
    setMessage('');
    scroller.current?.scrollTo(0, 0);
  };

  const openSuggest = (from: 'home' | 'library') => {
    beforeSuggest.current = from;
    setSuggestView((before) => ({ ...before, seed: Math.floor(Math.random() * 2 ** 31), turn: 0 }));
    go('suggest');
  };

  const openCompare = (game?: LibraryGame) => {
    // From a game that was opened from there, Back still goes to the page before.
    if (page !== 'compare') beforeCompare.current = { page, game: openGame, scrollTop: scroller.current?.scrollTop ?? 0 };
    setComparing([game?.id ?? null, null]);
    go('compare');
  };

  const leaveCompare = () => {
    leavingCompare.current = true;
    go(beforeCompare.current.page);
    setOpenGame(beforeCompare.current.game);
  };

  const readPost = (post: GamePost) => {
    setOpenPost({ post, scrollTop: scroller.current?.scrollTop ?? 0 });
    setMessage('');
    scroller.current?.scrollTo(0, 0);
  };

  const leavePost = () => {
    leftPost.current = openPost;
    setOpenPost(null);
    setMessage('');
  };

  const showGuides = () => {
    setOpenGuides({ words: '', scrollTop: scroller.current?.scrollTop ?? 0, reading: null, last: null });
    setMessage('');
  };

  /** The list is back, so the one just read can have the keyboard again. */
  const returnToGuide = () => {
    const last = openGuides?.last;
    if (!last) return;
    document.getElementById(guideId(last.id))?.focus({ preventScroll: true });
    scroller.current?.scrollTo(0, last.scrollTop);
  };

  const leaveGuides = () => {
    setMessage('');
    if (openGuides?.reading) {
      setOpenGuides({ ...openGuides, reading: null });
      return;
    }
    leftGuides.current = openGuides;
    setOpenGuides(null);
  };

  const back = () => {
    setOpenGuides(null);
    returnTo.current = openGame;
    setOpenGame(null);
  };

  const showTag = (tag: string) => {
    setStoreView({ ...ALL_GAMES, tags: [tag] });
    setQuery('');
    go('store');
    showingTag.current = true;
  };

  const showMaker = (name: string) => {
    setMakers([...makers, { name, scrollTop: scroller.current?.scrollTop ?? 0, offerId }]);
    setOfferId(null);
    setMessage('');
  };

  const leaveMaker = () => {
    const left = makers.at(-1);
    if (!left) return;
    leftMaker.current = left;
    setMakers(makers.slice(0, -1));
    setOfferId(left.offerId);
  };

  /** Puts a game first among those the owner looked at last. */
  const viewed = (gameId: string) => {
    // If this fails, only that row misses it.
    bridge.viewGame?.(gameId).then((games) => setStore((before) => before && { ...before, viewed: games }), () => {});
  };

  const forgetViewed = async () => {
    setMessage('');
    try {
      const { ok, message } = await bridge.forgetViewed!();
      if (ok) setStore((before) => before && { ...before, viewed: [] });
      setMessage(message);
    } catch {
      setMessage('Aether couldn’t clear those. Try again.');
    }
  };

  const openOffer = (game: StoreGame) => {
    offerCard.current = document.activeElement?.id ?? '';
    viewed(game.id);
    setOfferId(game.id);
    setMessage('');
  };

  const closeOffer = useCallback(() => {
    closedOffer.current = offerId;
    setOfferId(null);
    setMessage('');
  }, [offerId]);

  const play = async (game: LibraryGame, from: StoreId | null = null) => {
    setMessage('');
    try {
      const { ok, message } = await bridge.play(game.id, from);
      const toSwitch = ok && (from ?? game.installedFrom[0]) === 'steam' ? switchLine(game, people) : null;
      const store = from ?? game.installedFrom[0];
      const update = ok && store && waiting.get(game.id)?.stores.includes(store) ? `${STORE_NAMES[store]} will update it first, so it can take a while to start.` : null;
      setMessage([message, update, toSwitch].filter(Boolean).join(' '));
    } catch {
      setMessage(`${game.name} didn’t start. Try again, or start it from its store.`);
    }
  };

  /** A warning if no drive has room for a game, or null. */
  const wontFit = async (game: LibraryGame): Promise<string | null> => {
    if (!bridge.getDrives) return null;
    const [{ installSize }, drives] = await Promise.all([bridge.getDetails(game.id, null), bridge.getDrives()]);
    return installSize && !fitsSomewhere(installSize, drives) ? `${game.name} needs about ${sizeLine(installSize.bytes)}, and no drive on this PC has that much free.` : null;
  };

  const install = async (game: LibraryGame) => {
    setMessage('');
    try {
      const { ok, message } = await bridge.install(game.id);
      if (!ok) {
        setMessage(message);
        return;
      }
      setAsked((before) => [...before.filter(({ id }) => id !== game.id), askedFor(game)]);
      if (page !== 'downloads') showDownloads();
      const toSwitch = switchLine(game, people);
      // The store has the last word, so this only warns.
      const tight = await wontFit(game).catch(() => null);
      if (toSwitch || tight) setMessage([tight, toSwitch].filter(Boolean).join(' '));
    } catch {
      setMessage(`Aether couldn’t ask for ${game.name} to be installed. Try again, or install it from its store.`);
    }
  };

  const askToUninstall = bridge.uninstall && ((game: LibraryGame) => {
    beforeUninstalling.current = document.activeElement;
    setMessage('');
    setUninstalling(game.id);
  });

  const uninstall = async (game: LibraryGame, from: StoreId) => {
    setUninstalling(null);
    try {
      setMessage((await bridge.uninstall!(game.id, from)).message);
    } catch {
      setMessage(`Aether couldn’t ask for ${game.name} to be uninstalled. Try again, or uninstall it from its store.`);
    }
  };

  const downloads = useDownloads(
    bridge,
    useCallback(
      async (ended: GameDownload[]) => {
        const library = await bridge.scan();
        setScan(library);
        setNow(clock());
        // A cancelled download ends too, so only name the games that are really there.
        const ready = ended.filter(({ id }) => library.games.some((game) => game.id === id && game.installed)).map(({ name }) => name);
        if (ready.length) setMessage(`${ready.join(' and ')} ${ready.length === 1 ? 'is' : 'are'} ready to play.`);
      },
      [bridge, clock],
    ),
    asked.length > 0,
  );

  const waiting = useUpdates(bridge, downloads, scan?.scannedAt);

  const running = useRunning(
    bridge,
    // The store has written down the time played.
    useCallback(async () => {
      setScan(await bridge.scan());
      setNow(clock());
    }, [bridge, clock]),
    // Asks again while the card is open, because Steam can write an achievement down a little late.
    useCallback(async () => {
      const found = (await bridge.getJustPlayed?.()) ?? null;
      if (found && samePlay(found, seenPlayed.current)) return;
      // Never while the owner is typing. The next look tries again.
      const typing = document.hasFocus() && document.activeElement?.matches('input, select, textarea');
      setJustPlayed((before) => (JSON.stringify(before) === JSON.stringify(found) || (typing && !before) ? before : found));
    }, [bridge]),
  );

  // Once the store has started, its window has nothing more to ask, so Aether goes back in front of it.
  useEffect(() => {
    const started = asked.filter((one) => downloads.some((download) => isFor(one, download)));
    // A small game can finish between two looks.
    const finished = asked.filter(({ id }) => scan?.games.some((game) => game.id === id && game.installed));
    if (!started.length && !finished.length) return;
    setAsked(asked.filter((one) => !started.includes(one) && !finished.includes(one)));
    bridge.comeForward?.().catch(() => {});
  }, [asked, downloads, scan, bridge]);

  // The cards on Home, in the Library and in the Store get these, so that they are only drawn again when their game changes.
  const openSteady = useSteady(open);
  const openOfferSteady = useSteady(openOffer);
  const playSteady = useSteady((game: LibraryGame, from?: StoreId) => play(game, from));
  const installSteady = useSteady(install);

  const askAgain = (id: string) => {
    const game = scan?.games.find((game) => game.id === id);
    if (game) void install(game);
  };

  const showDownloads = () => {
    leaveMenu();
    beforeDownloads.current = { page, scrollTop: scroller.current?.scrollTop ?? 0 };
    setPage('downloads');
    setMessage('');
    scroller.current?.scrollTo(0, 0);
  };

  const leaveDownloads = () => {
    leavingDownloads.current = true;
    setPage(beforeDownloads.current?.page ?? 'home');
  };

  const leaveRecaps = () => {
    leavingRecaps.current = true;
    go('library');
  };

  const leaveReviews = () => {
    leavingReviews.current = true;
    go('library');
  };

  const leaveRoom = () => {
    leavingRoom.current = true;
    go('profile');
  };

  const leaveSuggest = () => {
    leavingSuggest.current = true;
    go(beforeSuggest.current);
  };

  /** From Settings, the Changelog or the profile, to the same place on the page before. */
  const returnToMenu = () => {
    const { page: before, scrollTop } = lastInMenu.current;
    flushSync(() => go(before));
    scroller.current?.scrollTo(0, scrollTop);
    document.getElementById(navId(page))?.focus({ preventScroll: true });
  };

  const openStoreDownloads = async (from: StoreId) => {
    setMessage('');
    try {
      setMessage((await bridge.openDownloads(from)).message);
    } catch {
      setMessage(`${STORE_NAMES[from]} didn’t open. Open it yourself, then go to its downloads.`);
    }
  };

  const askStores = useCallback(
    async (ask: () => Promise<StoreCheck>) => {
      setAsking((count) => count + 1);
      setStoreProblem('');
      try {
        const result = await ask();
        setStore((before) => (before && result.store ? { ...result.store, games: keepSame(before.games, result.store.games) } : result.store));
        setStoreProblem(result.message);
        setNow(clock());
      } catch {
        setStoreProblem('Aether couldn’t load the stores.');
      }
      setAsking((count) => count - 1);
      bridge.getSettings().then(({ activity }) => setSettings((saved) => saved && { ...saved, activity }), () => {});
    },
    [bridge, clock],
  );
  const loadStore = useCallback(
    async (force: boolean) => {
      await askStores(() => bridge.loadStore(force));
      setLoads((count) => count + 1);
    },
    [askStores, bridge],
  );
  const moreFromStore = useCallback((stores: StoreId[]) => askStores(() => bridge.moreFromStore(stores)), [askStores, bridge]);
  const searchStores = useCallback((words: string) => askStores(() => bridge.searchStores(words)), [askStores, bridge]);

  const findTagged = useCallback(
    (tags: string[], stores: StoreId[], next: boolean) =>
      askStores(async () => {
        const result = await bridge.findTagged!(tags, stores, next);
        setTaggedMore({ tags, stores: result.more });
        return result;
      }),
    [askStores, bridge],
  );

  const findMaker = useCallback(
    async (name: string, next: boolean) => {
      let found: MakerCheck | null = null;
      await askStores(async () => (found = await bridge.findMaker!(name, next)));
      return found;
    },
    [askStores, bridge],
  );

  const compare = useCallback((gameId: string) => askStores(() => bridge.findElsewhere(gameId)), [askStores, bridge]);

  // Fills the Store by itself while Online. Aether only asks the stores again after a few hours.
  const online = settings?.online ?? false;
  const inStore = page === 'store';
  useEffect(() => {
    if (online) void loadStore(false);
  }, [online, inStore, loadStore]);

  // Aether checks these prices by itself, so this also looks now and then. It never connects.
  const lookAtWishes = useCallback(() => {
    bridge.getWishlist?.().then(setWishlist, () => {});
  }, [bridge]);
  useEffect(lookAtWishes, [lookAtWishes, store, scan?.scannedAt]);
  useEffect(() => {
    const timer = setInterval(lookAtWishes, 60_000);
    window.addEventListener('focus', lookAtWishes);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', lookAtWishes);
    };
  }, [lookAtWishes]);

  const cheaperNow = wishlist?.games.filter(({ isNew }) => isNew) ?? [];
  const newlyFree = wishlist?.free.filter(({ isNew }) => isNew) ?? [];
  // A game on the wishlist that is now free counts once.
  const wishNews = cheaperNow.length + newlyFree.filter(({ game }) => !cheaperNow.some((wish) => wish.game === game)).length;
  const inWishlist = page === 'wishlist';
  useEffect(() => {
    if (!inWishlist) setJustCheaper([]);
    else if (wishNews) {
      setJustCheaper((before) => [...before, ...cheaperNow.map(({ id }) => id)]);
      setWishlist((before) => before && { ...before, games: before.games.map((wish) => ({ ...wish, isNew: false })), free: before.free.map((game) => ({ ...game, isNew: false })) });
      bridge.wishesSeen?.().catch(() => {});
    }
  }, [inWishlist, wishNews, bridge]);

  /** False if it didn't work. */
  const changeWishes = async (change: () => Promise<WishChange>): Promise<boolean> => {
    setMessage('');
    try {
      const result = await change();
      setWishlist(result.wishlist);
      setMessage(result.message);
      return result.ok;
    } catch {
      setMessage('Aether couldn’t change your wishlist. Try again.');
      return false;
    }
  };

  const removeWish = async (id: number, name: string) => {
    if (await changeWishes(() => bridge.removeWish!(id))) setSaid({ text: `${name} is off your wishlist.`, undo: () => void changeWishes(() => bridge.restoreWish!(id)) });
  };

  const setWished = async (game: StoreGame, on: boolean) => {
    const wish = wishlist?.games.find((one) => one.game === game.id);
    if (!on) return wish && removeWish(wish.id, wish.name);
    if (await changeWishes(() => bridge.addWish!(game.id))) setMessage(`${game.name} is on your wishlist. Aether will tell you each time it gets cheaper. To choose a price instead, go to Wishlist.`);
  };

  const checkWishes = async () => {
    setCheckingWishes(true);
    await changeWishes(() => bridge.checkWishes!());
    setCheckingWishes(false);
    setNow(clock());
    // The Store shows the same prices, and Settings lists what was asked.
    bridge.getStore().then(setStore, () => {});
    bridge.getSettings().then(({ activity }) => setSettings((saved) => saved && { ...saved, activity }), () => {});
  };

  const openWish = async (gameId: string) => {
    setMessage('');
    try {
      // Aether may have found it again since the Store was last shown.
      if (!store?.games.some(({ id }) => id === gameId)) setStore(await bridge.getStore());
      offerCard.current = '';
      viewed(gameId);
      setOfferId(gameId);
    } catch {
      setMessage('Aether couldn’t open that game. Try again.');
    }
  };

  const loadNews = useCallback(
    async (force: boolean) => {
      setAskingNews(true);
      try {
        setNews(await bridge.loadNews(force));
      } catch {
        setMessage('Aether couldn’t check for sales. Try again.');
      }
      setAskingNews(false);
      setNow(clock());
      bridge.getSettings().then(({ activity }) => setSettings((saved) => saved && { ...saved, activity }), () => {});
    },
    [bridge, clock],
  );

  const loadGameNews = useCallback(
    async (force: boolean) => {
      setAskingGameNews(true);
      try {
        setGameNews(await bridge.loadGameNews!(force));
      } catch {
        setMessage('Aether couldn’t check for news about your games. Try again.');
      }
      setAskingGameNews(false);
      setNow(clock());
      bridge.getSettings().then(({ activity }) => setSettings((saved) => saved && { ...saved, activity }), () => {});
    },
    [bridge, clock],
  );

  // The same for Home, once the library is known. A new scan can have new games, and Aether only asks about those.
  const layout = settings?.layout ?? DEFAULT_LAYOUT;
  // Steam isn't asked for news that Home doesn't show.
  const newsInHome = page === 'home' && showsRow(layout.home, 'news');
  const scannedAt = scan?.scannedAt;
  useEffect(() => {
    if (!newsInHome || !scannedAt || !bridge.getGameNews) return;
    let current = true;
    bridge.getGameNews().then(
      (saved) => {
        if (!current) return;
        setGameNews(saved);
        if (online) void loadGameNews(false);
      },
      () => current && setMessage('Aether couldn’t load the news about your games. Close Aether and open it again.'),
    );
    return () => {
      current = false;
    };
  }, [online, newsInHome, scannedAt, bridge, loadGameNews]);

  const shelves = useMemo(() => withSmart(savedShelves, scan?.games ?? NO_GAMES, gameTags ?? {}, now), [savedShelves, scan?.games, gameTags, now]);

  // The Store can have loaded more tags since the last time, so this asks each time the page opens.
  const tagsPage = page === 'suggest' || page === 'library' ? page : null;
  const wantsTags = tagsPage === 'suggest' || savedShelves.collections.some(({ rules }) => rules);
  useEffect(() => {
    if (!wantsTags || !scannedAt || !bridge.getTags) return;
    let current = true;
    bridge.getTags().then(
      (found) => current && setGameTags(found),
      () => {
        if (!current) return;
        // Every other filter still works without them.
        setGameTags((before) => before ?? {});
        setMessage('Aether couldn’t load your games’ tags. Go to another page, then come back.');
      },
    );
    return () => {
      current = false;
    };
  }, [wantsTags, tagsPage, scannedAt, bridge]);

  const wantsMakers = page === 'library' && layout.library.group === 'maker';
  useEffect(() => {
    if (!wantsMakers || !scannedAt || !bridge.getMakers) return;
    let current = true;
    bridge.getMakers().then(
      (found) => current && setGameMakers(found),
      () => current && setMessage('Aether couldn’t look up who made your games. Go to another page, then come back.'),
    );
    return () => {
      current = false;
    };
  }, [wantsMakers, scannedAt, bridge]);

  const loadProfile = useCallback(async () => {
    if (bridge.getProfile) setProfile(await bridge.getProfile());
  }, [bridge]);
  useEffect(() => {
    loadProfile().catch(() => setMessage('Aether couldn’t load your profile. Close Aether and open it again.'));
  }, [loadProfile]);

  // Reads a file or two for each game, so only while the page is open.
  const inProfile = page === 'profile';
  useEffect(() => {
    if (!inProfile || !scannedAt || !bridge.getProfileAchievements) return;
    let current = true;
    bridge.getProfileAchievements().then(
      (found) => current && setUnlocked(found),
      () => current && setMessage('Aether couldn’t add up your achievements. Open your profile again.'),
    );
    return () => {
      current = false;
    };
  }, [inProfile, scannedAt, bridge]);

  const byProgress = page === 'library' && layout.library.sort === 'closest';
  const wantsProgress = byProgress || (lookedFor !== null && lookedFor === scannedAt);
  useEffect(() => {
    if (!wantsProgress || !scannedAt || !bridge.getAchievementProgress) return;
    let current = true;
    bridge.getAchievementProgress().then(
      (found) => current && setProgress(new Map(found.map((one) => [one.gameId, one]))),
      // A quick look still has the rest.
      () => current && byProgress && setMessage('Aether couldn’t look through your achievements, so this order may be wrong. Go to another page, then come back.'),
    );
    return () => {
      current = false;
    };
  }, [wantsProgress, byProgress, scannedAt, bridge]);

  const inRoom = page === 'room';
  useEffect(() => {
    if (!inRoom || !scannedAt || !bridge.getRoom) return;
    let current = true;
    bridge.getRoom().then(
      (found) => current && setRoom(found),
      () => current && setMessage('Aether couldn’t look through your achievements. Go back, then open the room again.'),
    );
    return () => {
      current = false;
    };
  }, [inRoom, scannedAt, bridge]);

  /** Changes what is on the wall straight away, and puts it back if that couldn't be saved. */
  const showInRoom = async (shown: ShownAchievement[] | null) => {
    const before = room?.shown ?? null;
    const put = (next: ShownAchievement[] | null) => setRoom((saved) => saved && { ...saved, shown: next });
    setMessage('');
    put(shown);
    try {
      const { ok, message } = await bridge.showInRoom!(shown);
      if (!ok) put(before);
      setMessage(message);
    } catch {
      put(before);
      setMessage('Aether couldn’t change that. Try again.');
    }
  };

  // Asked for each minute too, because a game can be open.
  const weekShows = inProfile && showsRow(layout.profile, 'week');
  useEffect(() => {
    if (!weekShows || !scannedAt || !bridge.getWeek) return;
    let current = true;
    bridge.getWeek().then(
      (found) => current && setWeek(found),
      () => current && setMessage('Aether couldn’t add up your last 7 days. Open your profile again.'),
    );
    return () => {
      current = false;
    };
  }, [weekShows, scannedAt, now, bridge]);

  const yearShows = inProfile && showsRow(layout.profile, 'year');
  useEffect(() => {
    if (!yearShows || !scannedAt || !bridge.getPlayYear) return;
    let current = true;
    bridge.getPlayYear().then(
      (found) => current && setYear(found),
      () => current && setMessage('Aether couldn’t fill in your play calendar. Open your profile again.'),
    );
    return () => {
      current = false;
    };
  }, [yearShows, scannedAt, now, bridge]);

  /** False if it didn't work. */
  const changeProfile = async (change: () => Promise<ActionResult>): Promise<boolean> => {
    setMessage('');
    try {
      const result = await change();
      await loadProfile();
      setMessage(result.message);
      return result.ok;
    } catch {
      setMessage('Aether couldn’t change your profile. Try again.');
      return false;
    }
  };

  const addPicture = async (file: File) => {
    setMessage('');
    try {
      const read = await readPicture(file);
      if ('problem' in read) return setMessage(read.problem);
      await changeProfile(() => bridge.addPicture!(read.picture));
    } catch {
      setMessage('Aether couldn’t use that picture. Try again.');
    }
  };

  // A scan can change which copy of a game comes first, and so its id.
  useEffect(() => {
    if (!scannedAt || !bridge.getShelves) return;
    let current = true;
    const ask = shelving.current.then(() => bridge.getShelves!());
    shelving.current = ask.catch(() => {});
    ask.then(
      (saved) => current && setShelves(saved),
      () => current && setMessage('Aether couldn’t load your favourites and collections. Close Aether and open it again.'),
    );
    return () => {
      current = false;
    };
  }, [scannedAt, bridge]);

  const showReviews = (found: Review[] | null) => {
    // Without them, what was there before is still right.
    if (!found) return;
    latestReviews.current = found;
    setReviews(found);
  };

  // The same for reviews.
  useEffect(() => {
    if (!scannedAt || !bridge.getReviews) return;
    let current = true;
    const ask = reviewing.current.then(() => bridge.getReviews!());
    reviewing.current = ask.catch(() => {});
    ask.then(
      (found) => current && showReviews(found),
      () => current && setMessage('Aether couldn’t load your reviews. Close Aether and open it again.'),
    );
    return () => {
      current = false;
    };
  }, [scannedAt, bridge]);

  /** Null if it didn't work. Each waits for the one before, as for favourites. */
  const changeReviews = (change: () => Promise<ReviewChange>): Promise<ReviewChange | null> => {
    setMessage('');
    const next = reviewing.current.then(async () => {
      try {
        const result = await change();
        showReviews(result.reviews);
        setMessage(result.message);
        return result.ok ? result : null;
      } catch {
        setMessage('Aether couldn’t change that. Try again.');
        return null;
      }
    });
    reviewing.current = next;
    return next;
  };

  const offerReviewBack = ({ name, words, rating }: Review, id: number) =>
    setSaid({ text: words || rating === null ? `Your review of ${name} is deleted.` : `Your rating of ${name}, ${ratingLine(rating)}, is deleted.`, undo: () => void changeReviews(() => bridge.restoreReview!(id)) });

  const saveReview = async (game: LibraryGame, change: ReviewEdit): Promise<boolean> => {
    let before: Review | undefined;
    const result = await changeReviews(() => {
      // Looked up now, because a rating pressed a moment ago may only just have been saved.
      before = reviewOf(latestReviews.current ?? [], game.id);
      const { rating, words } = { rating: null, words: '', ...before, ...change };
      return bridge.saveReview!(game.id, rating, words);
    });
    if (result?.deleted != null && before) offerReviewBack(before, result.deleted);
    return result !== null;
  };

  const removeReview = async (review: Review) => {
    if (await changeReviews(() => bridge.deleteReview!(review.id))) offerReviewBack(review, review.id);
  };

  /** Null if it didn't work. */
  const changeShelves = (change: () => Promise<ShelfChange>): Promise<ShelfChange | null> => {
    setMessage('');
    const next = shelving.current.then(async () => {
      try {
        const result = await change();
        setShelves(result.shelves);
        setMessage(result.message);
        return result.ok ? result : null;
      } catch {
        setMessage('Aether couldn’t change that. Try again.');
        return null;
      }
    });
    shelving.current = next;
    return next;
  };

  const restoreCollection = async (id: number) => {
    const back = await changeShelves(() => bridge.restoreCollection!(id));
    if (back?.collection != null) setView((before) => ({ ...before, shelf: back.collection! }));
  };

  const setHidden = async (games: LibraryGame[], on: boolean, undo = false): Promise<boolean> => {
    const worked = (await changeShelves(() => bridge.setHidden!(games.map(({ id }) => id), on))) !== null;
    if (worked && undo) {
      const what = games.length === 1 ? games[0]!.name : `${games.length} games`;
      setSaid({ text: on ? `${what} hidden. Look under Hidden in your library to show ${games.length === 1 ? 'it' : 'them'} again.` : `${what} is back in your library.`, undo: () => void setHidden(games, !on) });
    }
    return worked;
  };

  /** Joins or separates cards. The game that is open can get a new id, so its page follows it. */
  const changeJoins = async (change: () => Promise<LibraryChange>, words: string | null): Promise<boolean> => {
    setMessage('');
    try {
      const { ok, message, library, game } = await change();
      setScan(library);
      if (!ok) {
        setMessage(message);
        return false;
      }
      if (game) {
        setOpenGame((before) => before && { ...before, id: game, card: cardId(game) });
        if (words) setSaid({ text: words, undo: () => void changeJoins(() => bridge.undoJoining!(game), null) });
      }
      return true;
    } catch {
      setMessage('Aether couldn’t change that. Try again.');
      return false;
    }
  };

  const openAdding = (game: string | null, found = NO_PICK) => {
    if (!adding) beforeAdding.current = document.activeElement;
    setMessage('');
    setAdding({ game, found });
  };

  const pickFile = async () => {
    setPicking(true);
    try {
      const found = await bridge.pickFile!();
      // Cancelling leaves everything as it was.
      if (found.picked || found.problem) setAdding((before) => before && { ...before, found });
    } catch {
      setAdding((before) => before && { ...before, found: { picked: null, problem: 'Windows’ file picker didn’t open. Drop the .exe on Aether instead.' } });
    }
    setPicking(false);
  };

  /** Gives what went wrong, or nothing if it worked. */
  const saveOwn = async (pick: number | null, choice: OwnChoice): Promise<string> => {
    const editing = adding?.game ?? null;
    if (editing === null && pick === null) return 'Choose the file again.';
    const { ok, message, library, game } = await (editing === null ? bridge.addOwn!(pick!, choice) : bridge.changeOwn!(editing, pick, choice));
    setScan(library);
    if (!ok) return message;
    setAdding(null);
    if (!game) return '';
    if (editing !== null) setOpenGame((before) => (before?.id === editing ? { ...before, id: game, card: cardId(game) } : before));
    else {
      beforeAdding.current = null;
      showInLibrary(game, choice.kind);
      setMessage(`${choice.name.trim()} is in your library.`);
    }
    return '';
  };

  /** Everything is showing, so that Back returns to its card. */
  const showInLibrary = (id: string, kind: GameKind) => {
    go('library');
    setQuery('');
    setView({ shelf: kind === 'app' ? 'apps' : 'all', installed: 'any', played: 'any', stores: [], owners: [] });
    setOpenGame({ id, card: cardId(id), scrollTop: 0 });
  };

  const removeOwn = async (game: LibraryGame) => {
    setMessage('');
    try {
      const [id, { ok, message, library }] = await bridge.removeOwn!(game.id);
      setScan(library);
      if (!ok || id === null) return setMessage(message);
      // A joined card stays if a store has the game too, perhaps with another id.
      if (openGame?.id === game.id && !library.games.some((one) => one.id === game.id)) back();
      setSaid({ text: `${game.name} is out of Aether. Its file is still on your PC.`, undo: () => void restoreOwn(id, game.name) });
    } catch {
      setMessage('Aether couldn’t remove that. Try again.');
    }
  };

  const restoreOwn = async (id: number, name: string) => {
    setMessage('');
    try {
      const { ok, message, library } = await bridge.restoreOwn!(id);
      setScan(library);
      setMessage(ok ? `${name} is back in your library.` : message);
    } catch {
      setMessage(`Aether couldn’t put ${name} back. Try again.`);
    }
  };

  const ownActions: OwnActions | undefined = bridge.addOwn && { add: () => openAdding(null), edit: (game) => openAdding(game.id), remove: (game) => void removeOwn(game) };

  const onDrag = (drag: FileDrag) => {
    setDragging(drag.step === 'over');
    if (drag.step !== 'dropped' || (!drag.result.picked && !drag.result.problem)) return;
    // It belongs in front of whatever is open.
    setRecap(null);
    setOfferId(null);
    setUninstalling(null);
    openAdding(adding?.game ?? null, drag.result);
  };
  const latestDrag = useRef(onDrag);
  useEffect(() => {
    latestDrag.current = onDrag;
  });
  // Each answer is for one step of a drag, so this asks again straight away.
  useEffect(() => {
    if (!bridge.nextDrag) return;
    let current = true;
    const listen = async () => {
      while (current) {
        const drag = await bridge.nextDrag!();
        if (!current || !drag) return;
        latestDrag.current(drag);
      }
    };
    // Without it, choosing a file still works.
    listen().catch(() => {});
    return () => {
      current = false;
    };
  }, [bridge]);

  const openAsked = (next: AskedPage) => {
    // The owner asked for it from outside the window, so it comes in front of whatever is open.
    setRecap(null);
    setAdding(null);
    setUninstalling(null);
    closePlayed();
    go(next);
  };
  const latestAsked = useRef(openAsked);
  useEffect(() => {
    latestAsked.current = openAsked;
  });
  useEffect(() => {
    if (!bridge.nextPage) return;
    let current = true;
    const listen = async () => {
      while (current) {
        const next = await bridge.nextPage!();
        if (!current || !next) return;
        latestAsked.current(next);
      }
    };
    // Without it, Aether still opens on the page it was on.
    listen().catch(() => {});
    return () => {
      current = false;
    };
  }, [bridge]);

  // Closing the panel returns to what opened it.
  const toUninstall = scan?.games.find(({ id }) => id === uninstalling);
  const showsUninstall = toUninstall !== undefined;
  useEffect(() => {
    if (showsUninstall) return;
    (beforeUninstalling.current as HTMLElement | null)?.focus({ preventScroll: true });
    beforeUninstalling.current = null;
  }, [showsUninstall]);

  const showsAdding = adding !== null;
  useLayoutEffect(() => {
    if (showsAdding) return;
    (beforeAdding.current as HTMLElement | null)?.focus({ preventScroll: true });
    beforeAdding.current = null;
  }, [showsAdding]);

  const shelfActions: ShelfActions | undefined = bridge.getShelves && {
    setFavourite: async (game, on) => (await changeShelves(() => bridge.setFavourite!(game.id, on))) !== null,
    setHidden,
    create: async (name, game) => (await changeShelves(() => bridge.createCollection!(name, game?.id ?? null)))?.collection ?? null,
    createSmart: async (name) => (await changeShelves(() => bridge.createSmartCollection!(name)))?.collection ?? null,
    setRules: async (id, rules) => (await changeShelves(() => bridge.setCollectionRules!(id, rules))) !== null,
    rename: async (id, name) => (await changeShelves(() => bridge.renameCollection!(id, name))) !== null,
    mark: async (id, colour, icon) => (await changeShelves(() => bridge.markCollection!(id, colour, icon))) !== null,
    remove: async (id) => {
      const name = shelves.collections.find((one) => one.id === id)?.name ?? 'The collection';
      const worked = (await changeShelves(() => bridge.deleteCollection!(id))) !== null;
      if (worked) setSaid({ text: `${name} deleted. Its games are still in your library.`, undo: () => void restoreCollection(id) });
      return worked;
    },
    put: async (id, game, on) => (await changeShelves(() => bridge.setInCollection!(id, game.id, on))) !== null,
    setPinned: async (game, on) => {
      const worked = (await changeShelves(() => bridge.setPinned!(game.id, on))) !== null;
      if (worked) setMessage(on ? `${game.name} is pinned to Home.` : `${game.name} is no longer pinned to Home.`);
      return worked;
    },
    place: async (list, game, at) => {
      const before = shelves[list].indexOf(game.id);
      const worked = (await changeShelves(() => bridge.placeGame!(list, game.id, at))) !== null;
      if (worked && at === null) setSaid({ text: `${game.name} is off ${list === 'next' ? 'Play next' : 'your top 10'}.`, undo: () => void changeShelves(() => bridge.placeGame!(list, game.id, before)) });
      return worked;
    },
    setNext: async (game, on) => {
      if (!on) return shelfActions!.place('next', game, null);
      const worked = await shelfActions!.place('next', game, shelves.next.length);
      if (worked) setMessage(`${game.name} is in Play next, on Home.`);
      return worked;
    },
    drop: (game, onto) => {
      const collection = shelves.collections.find(({ id }) => id === onto);
      const name = onto === 'favourites' ? 'Favourites' : collection?.name;
      if (!name) return;
      if ((onto === 'favourites' ? shelves.favourites : collection!.games).includes(game.id)) return setMessage(`${game.name} is already in ${name}.`);
      const put = (on: boolean) => changeShelves(() => (onto === 'favourites' ? bridge.setFavourite!(game.id, on) : bridge.setInCollection!(onto, game.id, on)));
      void put(true).then((worked) => worked && setSaid({ text: `${game.name} added to ${name}.`, undo: () => void put(false) }));
    },
  };

  // Keeps it up to date if Aether is left open on Home. Aether only asks about a game again after a few hours.
  useEffect(() => {
    if (!online || !newsInHome || !bridge.loadGameNews) return;
    const timer = setInterval(() => void loadGameNews(false), 30 * 60_000);
    return () => clearInterval(timer);
  }, [online, newsInHome, bridge, loadGameNews]);

  // Shows what was saved straight away, then asks the stores if that was a while ago. Nothing is asked until News is opened.
  const inNews = page === 'news';
  useEffect(() => {
    if (!inNews) return;
    let current = true;
    bridge.getNews().then(
      (saved) => {
        if (!current) return;
        setNews(saved);
        if (online) void loadNews(false);
      },
      () => current && setMessage('Aether couldn’t load the news. Close Aether and open it again.'),
    );
    return () => {
      current = false;
    };
  }, [online, inNews, bridge, loadNews]);

  const openInBrowser = async (from: StoreId, open: () => Promise<ActionResult>) => {
    setMessage('');
    try {
      setMessage((await open()).message);
    } catch {
      setMessage(`${STORE_NAMES[from]}’s page didn’t open. Try again.`);
    }
  };

  const buy = async (game: StoreGame, from: StoreId) => {
    setMessage('');
    try {
      const result = await bridge.buy(game.id, from);
      setMessage(result.message);
      if (result.ok) lookForBought(from);
    } catch {
      setMessage(`The page for ${game.name} didn’t open. Try again.`);
    }
  };

  /** Once a store's window closes, asks that store's account for its games again, so that anything bought shows as owned. */
  const lookForBought = async (from: StoreId) => {
    if (!bridge.storeClosed || shopping.current.has(from)) return;
    shopping.current.add(from);
    try {
      await bridge.storeClosed(from);
      if (accountIn(await bridge.getSettings(), from)?.state === 'connected') await bridge.refreshAccounts(true);
      await reload();
    } catch {
      // The list is checked again every few hours anyway.
    } finally {
      shopping.current.delete(from);
    }
  };

  const startScan = async () => {
    setScanning(true);
    setMessage('');
    try {
      const result = await bridge.scan();
      setScan(result);
      setNow(clock());
      setMessage(`Scan finished: ${foundLine(result)}.`);
    } catch {
      setMessage('The scan didn’t finish. Try again.');
    } finally {
      setScanning(false);
    }
  };

  const changeTheme = async (theme: ThemeChoice) => {
    setSettings((saved) => saved && { ...saved, theme });
    setMessage('');
    try {
      setMessage((await bridge.saveTheme(theme)).message);
    } catch {
      setMessage('Aether couldn’t save your theme. Try choosing it again.');
    }
  };

  const setSeasonal = async (on: boolean) => {
    setMessage('');
    try {
      const result = await bridge.setSeasonal!(on);
      setSettings((saved) => saved && { ...saved, seasonal: on });
      setMessage(result.message);
    } catch {
      setMessage('Aether couldn’t change that. Try again.');
    }
  };

  const setGameColours = async (on: boolean) => {
    setMessage('');
    try {
      const result = await bridge.setGameColours!(on);
      setSettings((saved) => saved && { ...saved, gameColours: on });
      setMessage(result.message);
    } catch {
      setMessage('Aether couldn’t change that. Try again.');
    }
  };

  const today = settings?.seasonal ? seasonOn(now) : null;
  const wasOn = useRef<string | undefined>(undefined);
  // The page changes colour by itself, but the window's own bar has to be asked.
  useEffect(() => {
    if (!settings) return;
    const on = today?.season.id ?? 'none';
    if (wasOn.current && wasOn.current !== on) bridge.repaint?.().catch(() => {});
    wasOn.current = on;
  }, [settings, today?.season.id, bridge]);

  const setLayout = async (changed: Layout) => {
    setSettings((saved) => saved && { ...saved, layout: changed });
    if (!bridge.saveLayout) return;
    try {
      const result = await bridge.saveLayout(changed);
      if (!result.ok) setMessage(result.message);
    } catch {
      setMessage('Aether couldn’t save that. Try changing it again.');
    }
  };

  const zoomTo = async (zoom: number) => {
    if (zoom === settings?.zoom) return;
    setSettings((saved) => saved && { ...saved, zoom });
    try {
      const result = await bridge.setZoom(zoom);
      if (!result.ok) setMessage(result.message);
    } catch {
      setMessage('Aether couldn’t change the zoom. Try again.');
    }
  };

  useZoomControls((change) => settings && zoomTo(change === 'reset' ? DEFAULT_ZOOM : stepZoom(settings.zoom, change)));

  const setOnline = async (online: boolean) => {
    setMessage('');
    try {
      const result = await bridge.setOnline(online);
      if (result.ok) setSettings((saved) => saved && { ...saved, online });
      setMessage(result.message);
    } catch {
      setMessage(online ? 'Aether couldn’t go online. Try again.' : 'Aether couldn’t go offline. Close Aether to stop every connection.');
    }
  };

  /** Shows what changed after something was done to a store. */
  const reload = useCallback(async () => {
    const [saved, library, offers] = await Promise.all([bridge.getSettings(), bridge.getLibrary(), bridge.getStore()]);
    setSettings((before) => before && { ...before, activity: saved.activity, accounts: saved.accounts });
    setScan(library);
    setStore(offers);
    setNow(clock());
  }, [bridge, clock]);

  const connectStore = async (from: StoreId, key: string, account: string | null): Promise<ActionResult> => {
    setMessage('');
    try {
      const result = await bridge.connectStore(from, key, account);
      await reload();
      // A problem is shown next to the key instead.
      if (result.ok) setMessage(result.message);
      return result;
    } catch {
      return { ok: false, message: `${STORE_NAMES[from]} couldn’t be connected. Try again.` };
    }
  };

  const changeStore = async (from: StoreId, change: () => Promise<ActionResult>) => {
    setMessage('');
    try {
      const result = await change();
      await reload();
      setMessage(result.message);
    } catch {
      setMessage(`That didn’t work for ${STORE_NAMES[from]}. Try again.`);
    }
  };

  const signOut = async () => {
    setMessage('');
    try {
      setMessage((await bridge.signOutOfStores!()).message);
    } catch {
      setMessage('Aether couldn’t sign out of the store windows. Try again.');
    }
  };

  const refreshStores = async () => {
    setMessage('');
    if (!online) {
      setMessage('Aether is Offline. Switch it to Online at the top, then refresh.');
      return;
    }
    try {
      const result = await bridge.refreshAccounts(true);
      await reload();
      // A problem is shown next to its store instead.
      if (result.ok) setMessage('Your games are up to date.');
    } catch {
      setMessage('Aether couldn’t check your games. Try again.');
    }
  };

  // Keeps the list of owned games fresh. Aether only asks again after a few hours.
  useEffect(() => {
    if (!online) return;
    const check = () => {
      bridge.refreshAccounts(false).then(({ checked, ok }) => (checked || !ok ? reload() : undefined)).catch(() => {});
    };
    check();
    window.addEventListener('focus', check);
    return () => window.removeEventListener('focus', check);
  }, [online, bridge, reload]);

  const checkForUpdate = useCallback(
    async (force: boolean) => {
      if (!updates) return;
      if (force) setCheckingUpdate(true);
      try {
        setUpdate(await updates.checkForUpdate(force));
        const { activity } = await bridge.getSettings();
        setSettings((saved) => saved && { ...saved, activity });
      } catch {
        if (force) setMessage('Aether couldn’t check for updates. Try again.');
      }
      if (force) setCheckingUpdate(false);
      setNow(clock());
    },
    [bridge, updates, clock],
  );

  // Makes the Update button appear by itself. This looks every minute, but the engine asks GitHub at most every 10, and never while Offline.
  useEffect(() => {
    void checkForUpdate(false);
    if (!online) return;
    const check = () => void checkForUpdate(false);
    const timer = setInterval(check, 60_000);
    window.addEventListener('focus', check);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', check);
    };
  }, [online, checkForUpdate]);

  const startUpdate = async () => {
    setMessage('');
    try {
      await updates?.startUpdate();
    } catch {
      setMessage('The update window didn’t open. Close Aether, open it again, then press Update.');
    }
  };

  const setUpdateOnOpening = async (on: boolean) => {
    setMessage('');
    try {
      const result = await updates?.setUpdateOnOpening(on);
      setUpdate((saved) => saved && { ...saved, onOpening: on });
      if (result) setMessage(result.message);
    } catch {
      setMessage('Aether couldn’t change that. Try again.');
    }
  };

  const setStayInTray = async (on: boolean) => {
    setMessage('');
    try {
      const { message } = await bridge.setStayInTray!(on);
      // Asks what it is now, because Windows may not have shown the icon.
      const { stayInTray } = await bridge.getSettings();
      setSettings((saved) => saved && { ...saved, stayInTray });
      setMessage(message);
    } catch {
      setMessage('Aether couldn’t change that. Try again.');
    }
  };

  const setMenuSounds = async (on: boolean) => {
    setMessage('');
    try {
      const result = await bridge.setMenuSounds!(on);
      setSettings((saved) => saved && { ...saved, menuSounds: on });
      // So that they hear what they turned on.
      if (on) playMenuSound('press');
      setMessage(result.message);
    } catch {
      setMessage('Aether couldn’t change that. Try again.');
    }
  };
  useMenuSounds(settings?.menuSounds ?? false);

  const loadGuessing = useCallback(() => bridge.getGuessing!(), [bridge]);
  const saveGuessing = useCallback(
    async (guessing: Guessing) => {
      const { message } = await bridge.saveGuessing!(guessing).catch(() => ({ message: 'Aether couldn’t save your guess, so today’s puzzle may start again next time.' }));
      if (message) setMessage(message);
    },
    [bridge, setMessage],
  );
  const placeIn = (list: OrderedList) => bridge.placeGame && shelfActions && ((game: LibraryGame, at: number | null) => shelfActions.place(list, game, at));

  const setShowAccounts = async (on: boolean) => {
    setMessage('');
    try {
      const result = await bridge.setShowAccounts!(on);
      setSettings((saved) => saved && { ...saved, showAccounts: on });
      setMessage(result.message);
    } catch {
      setMessage('Aether couldn’t change that. Try again.');
    }
  };

  const setPopups = async (choice: PopupChoice) => {
    setMessage('');
    try {
      const result = await popups?.setPopups(choice);
      setSettings((saved) => saved && { ...saved, popups: choice });
      if (result) setMessage(result.message);
    } catch {
      setMessage('Aether couldn’t change that. Try again.');
    }
  };

  const changeSound = async (change: Promise<ActionResult> | undefined) => {
    setMessage('');
    try {
      const result = await change;
      if (result) setMessage(result.message);
      setSettings(await bridge.getSettings());
    } catch {
      setMessage('Aether couldn’t change that. Try again.');
    }
  };

  const addSound = async (file: File) => {
    setMessage('');
    try {
      const sound = await readSound(file);
      if ('problem' in sound) return setMessage(sound.problem);
      await changeSound(popups?.addSound(sound.name, sound.samples));
    } catch {
      setMessage('Aether couldn’t use that sound. Try again.');
    }
  };

  const testPopup = () => {
    setMessage('');
    popups?.testPopup().catch(() => setMessage('The pop-up didn’t open. Close Aether, open it again, then try once more.'));
  };

  const setOverlay = async (choice: OverlayChoice) => {
    setMessage('');
    try {
      const result = await overlay?.setOverlay(choice);
      const { overlay: state } = await bridge.getSettings();
      setSettings((saved) => saved && { ...saved, overlay: state });
      if (result) setMessage(result.message);
    } catch {
      setMessage('Aether couldn’t change that. Try again.');
    }
  };

  const tryOverlay = () => {
    setMessage('');
    overlay?.tryOverlay().catch(() => setMessage('The overlay didn’t open. If a Riot game is open, close it first. Otherwise, close Aether, open it again and try once more.'));
  };

  const loading = useLoading(settings !== null, loaded);

  const showRecap = (found: Recap) => {
    beforeRecap.current = document.activeElement;
    setMessage('');
    setRecap(found);
  };

  const openRecap = async (id: string) => {
    try {
      const found = await bridge.getRecap?.(id);
      if (found) showRecap(found);
      else setMessage('That recap isn’t there any more.');
    } catch {
      setMessage('Aether couldn’t open that recap. Try again.');
    }
  };

  /** Nimbus and recaps never get in the way of a game. */
  const gameIsOpen = async () => ((await bridge.getRunning?.()) ?? []).some(({ id }) => scan?.games.find((game) => game.id === id)?.kind !== 'app');

  const showStep = (steps: Step[], at: number) => {
    const { page: next, settings: part = null } = steps[at]!;
    if (next === 'settings') openSettings(part);
    else if (next) go(next);
    setShowcase({ steps, at });
  };

  const sawShowcase = () => {
    const newest = versions.at(-1)!;
    setSettings((saved) => saved && { ...saved, showcased: (newest.fixes?.at(-1) ?? newest).version });
    // If this fails, Nimbus only shows it again next time.
    bridge.showcaseSeen?.().catch(() => {});
  };

  /** Whether Nimbus has something to show, now or once a game closes. */
  const lookForUpdate = async (): Promise<boolean> => {
    if (showcase) return true;
    if (!settings || settings.showcased === undefined) return false;
    if (settings.showcased === null) {
      // Everything is new to someone who has just installed Aether.
      sawShowcase();
      return false;
    }
    const steps = showcaseSince(settings.showcased, versions);
    if (!steps) return false;
    if (!recap && !offerId && !justPlayed && !adding && !(await gameIsOpen())) setShowcase((before) => before ?? { steps, at: 0 });
    return true;
  };

  const lookForRecaps = async (canTakeOver: boolean) => {
    if (!bridge.getRecaps || !bridge.getRecap) return;
    const found = await bridge.getRecaps();
    setRecaps(found);
    if (!canTakeOver || !found.due || recapTookOver.current || recap || offerId || justPlayed || adding) return;
    // The next look tries again.
    if (await gameIsOpen()) return;
    const due = await bridge.getRecap(found.due);
    if (!due || recapTookOver.current) return;
    recapTookOver.current = true;
    showRecap(due);
    await bridge.recapShown?.(found.due);
  };
  // A recap waits until the next look after Nimbus has finished.
  const lookForNew = async () => lookForRecaps(!(await lookForUpdate()));
  const latestLook = useRef(lookForNew);
  useEffect(() => {
    latestLook.current = lookForNew;
  });

  // Looks as Aether opens, and each time it comes back to the front, because it can be open for days.
  useEffect(() => {
    if (loading) return;
    // Without them, everything else still works.
    const look = () => void latestLook.current().catch(() => {});
    look();
    window.addEventListener('focus', look);
    return () => window.removeEventListener('focus', look);
  }, [loading]);

  const playedGame = justPlayed && scan?.games.find(({ id }) => id === justPlayed.game);
  /** The card waits for Nimbus, a recap, a game for sale, and adding a file. */
  const playedCard = justPlayed && playedGame && !loading && !recap && !offerId && !showcase && !adding ? { played: justPlayed, game: playedGame } : null;
  const showsPlayed = playedCard !== null;
  useLayoutEffect(() => {
    if (!showsPlayed) return;
    beforePlayed.current = document.activeElement;
    // It belongs in front of Home, wherever the game was started from.
    go('home');
    return () => (beforePlayed.current as HTMLElement | null)?.focus({ preventScroll: true });
  }, [showsPlayed, go]);

  const closePlayed = () => {
    if (!justPlayed) return;
    seenPlayed.current = justPlayed;
    setJustPlayed(null);
    // If this fails, `seenPlayed` still keeps it away.
    bridge.justPlayedSeen?.(justPlayed.ended).catch(() => {});
  };

  // Looks as Aether opens, once the card about a game is closed, and while the profile is open. It reads a file or two for each game, so not more often.
  const inFront = loading || recap !== null || showcase !== null || justPlayed !== null || adding !== null;
  const whenScanned = inProfile || inRoom ? scannedAt : scannedAt !== undefined;
  useEffect(() => {
    if (inFront || !whenScanned) return;
    const lookAt = async <Found,>(get: (() => Promise<Found>) | undefined, keep: (found: Found) => void, news: (found: Found) => string | null, problem: string): Promise<string | null> => {
      if (!get) return null;
      try {
        const found = await get();
        keep(found);
        return news(found);
      } catch {
        if (inProfile || inRoom) setMessage(problem);
        return null;
      }
    };
    void Promise.all([
      lookAt(bridge.getBadges, setBadges, freshLine, 'Aether couldn’t look at your badges. Open your profile again.'),
      lookAt(bridge.getStardust, setStardust, stardustLine, 'Aether couldn’t count your stardust. Go back, then open this page again.'),
    ]).then((news) => {
      const said = news.filter(Boolean).join(' ');
      if (said) setEarnedNews(said);
    });
  }, [inFront, whenScanned, inProfile, inRoom, bridge]);
  useEffect(() => {
    if (inFront || !earnedNews) return;
    setMessage(earnedNews);
    setEarnedNews(null);
  }, [inFront, earnedNews]);

  const changeStardust = async (change: () => Promise<StardustChange>, done?: Said) => {
    setMessage('');
    try {
      const { ok, message, stardust: changed } = await change();
      setStardust(changed);
      if (ok && done) setSaid(done);
      else setMessage(message);
    } catch {
      setMessage('Aether couldn’t change that. Try again.');
    }
  };
  /** Until it has been counted, the settings say what he had on last. */
  const savedWearing = settings?.wearing;
  const wearing = useMemo(() => (stardust ? usedIn(stardust) : (savedWearing ?? [])), [stardust, savedWearing]);

  useScrolling(scroller, settings !== null && !loading);

  useMoving({
    openPage: (next) => {
      if (loading || recap || showsPlayed || showsAdding || showsUninstall || (next === 'wishlist' && !wishlist)) return;
      // A game for sale closes with it, and the button can't have the keyboard before then.
      flushSync(() => go(next));
      document.getElementById(navId(next))?.focus({ preventScroll: true });
    },
    // In the same order as `renderPage` shows them.
    back: (mouse) => {
      if (loading || recap || showsAdding || showsUninstall) return;
      if (offerId || showsPlayed) {
        if (mouse) (offerId ? closeOffer : closePlayed)();
        return;
      }
      if (closePanel(scroller.current)) return;
      if (page === 'changelog') returnToMenu();
      else if (page === 'recaps') leaveRecaps();
      else if (page === 'downloads') leaveDownloads();
      else if (makers.length) leaveMaker();
      else if (openGame && openGuides) leaveGuides();
      else if (openGame) back();
      else if (openPost) leavePost();
      else if (page === 'settings' && settingsPage) openSettings(null);
      else if (page === 'settings' || page === 'profile') returnToMenu();
      else if (page === 'room') leaveRoom();
      else if (page === 'reviews') leaveReviews();
      else if (page === 'suggest') leaveSuggest();
      else if (page === 'compare') leaveCompare();
    },
  });

  const matchesGames = settings?.gameColours ?? false;
  /** The game whose page, or guides, are showing. */
  const gameShown = openGame && !makers.length && !['changelog', 'recaps', 'downloads'].includes(page) ? scan?.games.find(({ id }) => id === openGame.id) : undefined;
  const gameColours = useGameColours(matchesGames && gameShown ? [gameShown.cover, gameShown.hero] : null);

  // The window already has the right background, so nothing flashes while this loads.
  if (!settings) return null;
  const theme = themeToday(settings, windowsIsDark, now);
  const ownTheme = themeInUse(settings.theme, windowsIsDark);
  if (loading) {
    return (
      <SeasonNow value={today?.season ?? null}>
        <Wearing value={wearing}>
          <div className="app" {...dressIn(theme)}>
            {titleBar && <TitleBar />}
            <Loading loaded={loaded} now={now} season={today?.season} />
          </div>
        </Wearing>
      </SeasonNow>
    );
  }

  const openNow: OpenNow[] = running.flatMap((one) => {
    const game = scan?.games.find(({ id }) => id === one.id);
    if (!game) return [];
    const progress = progressIn(game, people, whose);
    return [{ ...progress, player: named.length ? progress.player : undefined, running: one }];
  });
  // An app can stay open all day, so only games get the bar and the ring round the owner's picture.
  const playing = openNow.filter(({ game }) => game.kind === 'game');
  const [latest, ...others] = playing;
  /** Nimbus rides along the first download's bar, and leaves Home for it. If nothing is moving he stays at home. */
  const helping = downloads[0] !== undefined && isMoving(downloads[0].status);
  const atHome = (page === 'home' || page === 'room') && !openGame && !openPost && !makers.length;
  /** The game's own page and the profile already say so. */
  const saysPlaying = openGame ? openGame.id === latest?.game.id : page === 'profile' && !openPost && !makers.length;

  const showsPlaying = latest !== undefined && !saysPlaying;
  /** While a game is open Nimbus sits on its bar, unless he is on a download's. He stays in his own room when the owner visits. */
  const inBar = showcase === null && showsPlaying && !helping && page !== 'room' && !(page === 'downloads' && downloads.length > 0);

  /** Some pages show in front of an open game, so those are left first. */
  const openPlaying = (game: LibraryGame) => {
    if (openGame || openPost || makers.length || page === 'downloads' || page === 'changelog' || page === 'recaps') go('library');
    open(game);
  };

  const finishedOpener = (download: FinishedDownload) => {
    const game = scan?.games.find((game) => isFor(askedFor(game), download));
    return game ? () => openPlaying(game) : null;
  };

  /** The older version has neither quick looks nor Compare. */
  const canCompare = bridge.getAchievementProgress !== undefined;
  const askProgress = () => setLookedFor(scannedAt ?? null);

  const offer = offerId === null ? undefined : store?.games.find(({ id }) => id === offerId);

  const renderPage = () => {
    if (page === 'changelog') return <Changelog showMe={(version) => showStep(replayOf(version), 0)} />;
    if (page === 'recaps') {
      return <PastRecaps past={recaps.past} open={openRecap} back={leaveRecaps} />;
    }
    if (page === 'downloads') return <Downloads bridge={bridge} downloads={downloads} asked={asked} askAgain={askAgain} forget={(id) => setAsked((before) => before.filter((one) => one.id !== id))} now={now} nimbus={showcase === null} busy={playing.length > 0} back={leaveDownloads} openStore={openStoreDownloads} opener={finishedOpener} />;
    if (!scan) return null;
    const maker = makers.at(-1);
    if (maker) return <Maker key={`${makers.length} ${maker.name}`} name={maker.name} store={store} online={settings.online} load={bridge.getMaker!} find={findMaker} loads={loads} back={leaveMaker} open={openOffer} />;
    const game = openGame && scan.games.find(({ id }) => id === openGame.id);
    if (game && openGuides) {
      const { reading } = openGuides;
      const shared = { game, now, online: settings.online, back: leaveGuides };
      return reading ? (
        <ReadGuide
          {...shared}
          key={reading.id}
          guide={reading}
          load={bridge.readGuide!}
          openOnSteam={() => openInBrowser('steam', () => bridge.openGuide!(reading.id))}
          openLink={(link) => openInBrowser('steam', () => bridge.openGuideLink!(reading.id, link))}
        />
      ) : (
        <Guides
          {...shared}
          words={openGuides.words}
          look={(words) => setOpenGuides({ ...openGuides, words, last: null })}
          load={bridge.getGuides!}
          read={(guide) => setOpenGuides({ ...openGuides, reading: guide, last: { id: guide.id, scrollTop: scroller.current?.scrollTop ?? 0 } })}
          ready={returnToGuide}
          connect={() => openSettings('stores')}
          openOnSteam={() => openInBrowser('steam', () => bridge.openCommunity!(game.id, 'guides'))}
        />
      );
    }
    if (game) return <Game community={bridge.getGuides && { guides: showGuides, discussions: () => openInBrowser('steam', () => bridge.openCommunity!(game.id, 'discussions')) }} game={game} now={now} people={people} nameOwners={named.length > 0} running={running.find(({ id }) => id === game.id)} shelves={shelves} change={shelfActions} yours={reviews ? { review: reviewOf(reviews, game.id), save: (change) => saveReview(game, change), remove: (review) => void removeReview(review) } : undefined} others={joinable(game, scan.games, shelves)} join={bridge.joinGames && ((other) => changeJoins(() => bridge.joinGames!(game.id, other.id), `${game.name} and ${other.name} are now one card.`))} separate={bridge.separateGame && (() => changeJoins(() => bridge.separateGame!(game.id), `${game.name} is back to separate cards.`))} scannedAt={scan.scannedAt} load={bridge.getDetails} loadDays={bridge.getPlayDays} loadDrives={bridge.getDrives} whose={whose} setWhose={setWhose} back={back} play={(from) => play(game, from)} install={() => install(game)} uninstall={askToUninstall && (() => askToUninstall(game))} compare={canCompare ? () => openCompare(game) : undefined} showTag={showTag} showMaker={bridge.findMaker && showMaker} own={ownActions} />;
    const postGame = openPost && scan.games.find(({ id }) => id === openPost.post.gameId);
    if (openPost && postGame) {
      const { post } = openPost;
      return (
        <Post
          post={post}
          game={postGame}
          now={now}
          online={settings.online}
          load={bridge.getGamePost!}
          back={leavePost}
          openGame={() => open(postGame)}
          openOnSteam={() => openInBrowser('steam', () => bridge.openGamePost!(post.id))}
          openLink={(link) => openInBrowser('steam', () => bridge.openPostLink!(post.id, link))}
        />
      );
    }
    if (page === 'settings') {
      return (
        <Settings
          page={settingsPage}
          show={openSettings}
          settings={settings}
          scan={scan}
          scanning={scanning}
          now={now}
          themeName={settings.theme.matchWindows && theme.id === ownTheme.id ? `${theme.name}, matching Windows` : theme.name}
          season={theme.id === ownTheme.id ? null : today}
          setSeasonal={bridge.setSeasonal && setSeasonal}
          setGameColours={bridge.setGameColours && setGameColours}
          startScan={startScan}
          zoomTo={zoomTo}
          connectStore={connectStore}
          disconnectStore={(from, account) => changeStore(from, () => bridge.disconnectStore(from, account))}
          refreshStores={refreshStores}
          showInstalled={(from) => changeStore(from, () => bridge.showInstalled(from))}
          openKeyPage={(from) => changeStore(from, () => bridge.openKeyPage(from))}
          signOut={bridge.signOutOfStores && signOut}
          setShowAccounts={bridge.setShowAccounts && setShowAccounts}
          setStayInTray={bridge.setStayInTray && setStayInTray}
          setMenuSounds={bridge.setMenuSounds && setMenuSounds}
          windowsIsDark={windowsIsDark}
          changeTheme={changeTheme}
          update={update}
          checkingUpdate={checkingUpdate}
          checkForUpdate={() => checkForUpdate(true)}
          startUpdate={startUpdate}
          setUpdateOnOpening={setUpdateOnOpening}
          setPopups={setPopups}
          chooseSound={(sound) => changeSound(popups?.chooseSound(sound))}
          setSoundVolume={(volume) => changeSound(popups?.setSoundVolume(volume))}
          addSound={addSound}
          testPopup={testPopup}
          setOverlay={setOverlay}
          tryOverlay={tryOverlay}
        />
      );
    }
    if (page === 'profile') {
      return (
        <ProfilePage
          profile={profile}
          achievements={unlocked}
          week={week}
          year={year}
          badges={badges}
          layout={layout.profile}
          setLayout={bridge.saveLayout && ((profile) => setLayout({ ...layout, profile }))}
          scan={scan}
          accounts={settings.accounts}
          people={named}
          running={running}
          openNow={[...playing, ...openNow.filter(({ game }) => game.kind === 'app')]}
          load={bridge.getDetails}
          loadDays={bridge.getPlayDays}
          shelves={shelves}
          now={now}
          rename={(name) => changeProfile(() => bridge.renameProfile!(name))}
          setStatus={bridge.setStatus && ((status) => changeProfile(() => bridge.setStatus!(status)))}
          choosePicture={(picture) => void changeProfile(() => bridge.choosePicture!(picture))}
          addPicture={addPicture}
          setFavourite={shelfActions?.setFavourite}
          placeTop={placeIn('top')}
          goToSettings={() => openSettings('stores')}
          stardust={stardust?.balance}
          openRoom={bridge.getRoom && (() => go('room'))}
          open={openSteady}
          play={playSteady}
          install={installSteady}
        />
      );
    }
    if (page === 'room') {
      return <NimbusRoom room={room} library={scan.games} shelves={shelves} now={now} busy={playing.length > 0} away={showcase !== null ? 'showing' : helping ? 'downloading' : null} stardust={bridge.unlockItem ? stardust : null} unlock={({ id }) => void changeStardust(() => bridge.unlockItem!(id), { text: `${ITEMS[id]} unlocked.`, undo: () => void changeStardust(() => bridge.undoUnlock!()) })} use={({ id }, on) => void changeStardust(() => bridge.useItem!(id, on))} show={(shown) => void showInRoom(shown)} back={leaveRoom} open={openSteady} />;
    }
    if (page === 'reviews') {
      return <Reviews reviews={reviews} library={scan.games} now={now} order={reviewOrder} setOrder={setReviewOrder} open={openSteady} remove={(review) => void removeReview(review)} back={leaveReviews} />;
    }
    if (page === 'suggest') {
      return <Suggest library={scan.games} tags={gameTags} shelves={shelves} setFavourite={shelfActions?.setFavourite} people={named} running={running} now={now} view={suggestView} setView={setSuggestView} from={PAGES[beforeSuggest.current].title} back={leaveSuggest} open={openSteady} play={playSteady} install={installSteady} />;
    }
    if (page === 'compare') {
      const before = beforeCompare.current.game;
      const shown = notHidden(scan.games, shelves).filter(({ kind }) => kind === 'game');
      // One that is hidden can still be compared, from its own page.
      const library = [...shown, ...scan.games.filter((game) => comparing.includes(game.id) && !shown.includes(game))];
      return <Compare library={library} pair={comparing} choose={setComparing} now={now} scannedAt={scan.scannedAt} load={bridge.getDetails} from={scan.games.find(({ id }) => id === before?.id)?.name ?? PAGES[beforeCompare.current.page].title} back={leaveCompare} open={openSteady} />;
    }
    if (page === 'library') {
      return (
        <Library
          scan={scan}
          accounts={settings.accounts}
          people={named}
          running={running}
          now={now}
          query={query}
          clearQuery={() => setQuery('')}
          shelves={shelves}
          tags={gameTags}
          progress={bridge.getAchievementProgress && progress}
          ratings={bridge.getReviews && ratings}
          openReviews={bridge.getReviews && (() => go('reviews'))}
          makers={bridge.getMakers && gameMakers}
          change={shelfActions}
          view={view}
          setView={setView}
          layout={layout.library}
          setLayout={(library) => setLayout({ ...layout, library })}
          canCustomise={bridge.saveLayout !== undefined}
          open={openSteady}
          play={playSteady}
          install={installSteady}
          uninstall={askToUninstall}
          goToSettings={() => openSettings('stores')}
          pastRecaps={recaps.past.length}
          openRecaps={() => go('recaps')}
          openDownloads={showDownloads}
          suggest={bridge.getTags && (() => openSuggest('library'))}
          compare={canCompare ? openCompare : undefined}
          own={ownActions}
        />
      );
    }
    if (page === 'store') {
      return (
        <Store
          library={scan.games}
          store={store}
          now={now}
          query={query}
          clearQuery={() => setQuery('')}
          view={storeView}
          setView={setStoreView}
          online={settings.online}
          asking={asking > 0}
          problem={storeProblem}
          load={loadStore}
          more={moreFromStore}
          search={searchStores}
          findTagged={bridge.findTagged && findTagged}
          taggedMore={taggedMore}
          loads={loads}
          open={openOfferSteady}
          forgetViewed={bridge.forgetViewed && forgetViewed}
        />
      );
    }
    if (page === 'wishlist' && wishlist) {
      return (
        <WishlistPage
          wishlist={wishlist}
          justCheaper={justCheaper}
          now={now}
          online={settings.online}
          checking={checkingWishes}
          check={checkWishes}
          open={openWish}
          setAlert={(id, alert: WishAlert) => changeWishes(() => bridge.setWishAlert!(id, alert))}
          remove={removeWish}
          setPopups={(on) => void changeWishes(() => bridge.setWishPopups!(on))}
          setFreePopups={(on) => void changeWishes(() => bridge.setFreePopups!(on))}
          goToStore={() => go('store')}
        />
      );
    }
    if (page === 'news') {
      return (
        <News
          news={news}
          now={now}
          online={settings.online}
          asking={askingNews}
          refresh={() => loadNews(true)}
          openChangelog={() => go('changelog')}
          showMe={() => showStep(replayOf(CURRENT_VERSION), 0)}
          openSale={(from) => openInBrowser(from, () => bridge.openSale(from))}
          openGame={(from, id) => openInBrowser(from, () => bridge.openSaleGame(from, id))}
        />
      );
    }
    const homeNews = bridge.getGameNews && { found: gameNews, online: settings.online, asking: askingGameNews, refresh: () => void loadGameNews(true), open: readPost };
    return <Home nimbusAway={showcase !== null || helping || inBar} data={{ library: scan.games, store }} now={now} name={profile.name} people={named} running={running} news={homeNews} shelves={shelves} setFavourite={shelfActions?.setFavourite} placeNext={placeIn('next')} miniGames={{ view: mini, setView: setMini, guessing: bridge.getGuessing && { load: loadGuessing, save: saveGuessing } }} miniGamesHidden={() => setMessage('Mini games are hidden. To bring them back, press Customise at the top of Home.')} layout={layout.home} setLayout={bridge.saveLayout && ((home) => setLayout({ ...layout, home }))} go={go} suggest={bridge.getTags && (() => openSuggest('home'))} open={openSteady} openInStore={openOfferSteady} play={playSteady} install={installSteady} />;
  };

  return (
    <SeasonNow value={today?.season ?? null}>
      <UpdatesNow value={waiting}>
        <Wearing value={wearing}>
          <div className="app" {...dressIn(theme)}>
            {titleBar && <TitleBar />}
            <div className="behind" inert={offer !== undefined || recap !== null || showsPlayed || showsAdding || showsUninstall}>
              <TopBar page={page} go={go} wishNews={wishlist && wishNews} query={query} search={search} online={settings.online} setOnline={setOnline} recaps={recaps.open} openRecap={openRecap} update={update?.available ? startUpdate : undefined} profile={bridge.getProfile && { picture: pictureOf(profile), name: profile.name }} playing={latest?.game.name} />
              <div className="scroller" ref={scroller} style={dressGame(theme, gameColours)}>
                {renderPage()}
              </div>
              {showsPlaying && <PlayingBar key={`${latest.game.id} ${latest.account}`} {...latest} others={others.length} place="bar" now={now} load={bridge.getDetails} loadDays={bridge.getPlayDays} nimbus={inBar} open={() => openPlaying(latest.game)} />}
              {page !== 'downloads' && downloads.length > 0 && <DownloadBar downloads={downloads} nimbus={showcase === null && !inBar && (helping || !atHome)} busy={playing.length > 0} now={now} open={showDownloads} />}
            </div>
            {canCompare && layout.library.look && scan && !showcase && !offer && !recap && !showsPlayed && !showsAdding && !showsUninstall && <QuickLook games={scan.games} progress={progress} ask={askProgress} now={now} />}
            {store && offer && (
              <StoreGamePage
                key={offer.id}
                game={offer}
                dress={(colours) => (matchesGames ? dressGame(theme, colours) : undefined)}
                checkedAt={store.checkedAt}
                now={now}
                online={settings.online}
                asking={asking > 0}
                problem={storeProblem}
                load={bridge.getStorePage}
                compare={compare}
                close={closeOffer}
                buy={(from) => buy(offer, from)}
                inBrowser={bridge.buyInBrowser && ((from) => openInBrowser(from, () => bridge.buyInBrowser!(offer.id, from)))}
                toConnect={bridge.buyInBrowser ? notConnected(settings.accounts) : []}
                connect={() => openSettings('stores')}
                showTag={showTag}
                showMaker={bridge.findMaker && showMaker}
                wished={wishlist?.games.some((wish) => wish.game === offer.id) ?? false}
                setWished={wishlist ? (on) => void setWished(offer, on) : undefined}
              />
            )}
            {playedCard && (
              <PlayedCard
                key={playedCard.played.ended}
                {...playedCard}
                now={now}
                close={closePlayed}
                openGame={() => {
                  closePlayed();
                  open(playedCard.game);
                }}
              />
            )}
            {adding && scan && (
              <AddGame
                key={adding.game ?? 'new'}
                game={scan.games.find(({ id }) => id === adding.game)}
                found={adding.found}
                picking={picking}
                pick={pickFile}
                save={saveOwn}
                open={(id) => {
                  beforeAdding.current = null;
                  setAdding(null);
                  showInLibrary(id, scan.games.find((game) => game.id === id)?.kind ?? 'game');
                }}
                nameOf={(id) => scan.games.find((game) => game.id === id)?.name ?? 'another game'}
                close={() => setAdding(null)}
              />
            )}
            {toUninstall && <UninstallGame key={toUninstall.id} game={toUninstall} uninstall={(from) => void uninstall(toUninstall, from)} close={() => setUninstalling(null)} />}
            {dragging && (
              <div className="drop-hint" role="status">
                <p>Drop the .exe to {adding?.game ? 'use it for this game' : 'add it to Aether'}</p>
              </div>
            )}
            {recap && <RecapView key={recap.id} recap={recap} open={recaps.open.includes(recap.id)} close={() => setRecap(null)} />}
            <div role="status" className="message">
              {said && <Message said={said} dismiss={dismiss} />}
            </div>
            {/* Waits behind a game for sale or a recap, which fill the window. */}
            {showcase && !offer && !recap && !adding && !showsUninstall && (
              <Showcase
                {...showcase}
                now={now}
                busy={playing.length > 0}
                go={(at) => showStep(showcase.steps, at)}
                close={() => {
                  setShowcase(null);
                  sawShowcase();
                }}
              />
            )}
          </div>
        </Wearing>
      </UpdatesNow>
    </SeasonNow>
  );
}
