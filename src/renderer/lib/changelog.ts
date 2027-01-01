import type { PageId } from '../pages/pages';
import type { SettingsPage } from './settings';
import v01 from '../assets/changelog/v0.1.png';
import v02 from '../assets/changelog/v0.2.png';
import v03 from '../assets/changelog/v0.3.png';
import v04 from '../assets/changelog/v0.4.png';
import v05 from '../assets/changelog/v0.5.png';
import v06 from '../assets/changelog/v0.6.png';
import v07 from '../assets/changelog/v0.7.png';
import v08 from '../assets/changelog/v0.8.png';
import v09 from '../assets/changelog/v0.9.png';
import v010 from '../assets/changelog/v0.10.png';
import v011 from '../assets/changelog/v0.11.png';
import v012 from '../assets/changelog/v0.12.png';
import v013 from '../assets/changelog/v0.13.png';
import v014 from '../assets/changelog/v0.14.png';
import v015 from '../assets/changelog/v0.15.png';
import v016 from '../assets/changelog/v0.16.png';
import v017 from '../assets/changelog/v0.17.png';
import v018 from '../assets/changelog/v0.18.png';
import v019 from '../assets/changelog/v0.19.png';
import v020 from '../assets/changelog/v0.20.png';
import v021 from '../assets/changelog/v0.21.png';
import v022 from '../assets/changelog/v0.22.png';
import v023 from '../assets/changelog/v0.23.png';
import v024 from '../assets/changelog/v0.24.png';
import v025 from '../assets/changelog/v0.25.png';
import v026 from '../assets/changelog/v0.26.png';
import v027 from '../assets/changelog/v0.27.png';
import v028 from '../assets/changelog/v0.28.png';
import v029 from '../assets/changelog/v0.29.png';
import v030 from '../assets/changelog/v0.30.png';
import v031 from '../assets/changelog/v0.31.png';
import v032 from '../assets/changelog/v0.32.png';
import v033 from '../assets/changelog/v0.33.png';
import v034 from '../assets/changelog/v0.34.png';
import v035 from '../assets/changelog/v0.35.png';
import v036 from '../assets/changelog/v0.36.png';
import v037 from '../assets/changelog/v0.37.png';
import v038 from '../assets/changelog/v0.38.png';
import v039 from '../assets/changelog/v0.39.png';
import v040 from '../assets/changelog/v0.40.png';
import v041 from '../assets/changelog/v0.41.png';
import v042 from '../assets/changelog/v0.42.png';
import v043 from '../assets/changelog/v0.43.png';
import v044 from '../assets/changelog/v0.44.png';
import v045 from '../assets/changelog/v0.45.png';
import v046 from '../assets/changelog/v0.46.png';
import v047 from '../assets/changelog/v0.47.png';
import v048 from '../assets/changelog/v0.48.png';
import v049 from '../assets/changelog/v0.49.png';
import v050 from '../assets/changelog/v0.50.png';
import v052 from '../assets/changelog/v0.52.png';
import v053 from '../assets/changelog/v0.53.png';
import v054 from '../assets/changelog/v0.54.png';
import v055 from '../assets/changelog/v0.55.png';
import v056 from '../assets/changelog/v0.56.png';
import v057 from '../assets/changelog/v0.57.png';
import v058 from '../assets/changelog/v0.58.png';
import v059 from '../assets/changelog/v0.59.png';
import v060 from '../assets/changelog/v0.60.png';
import v061 from '../assets/changelog/v0.61.png';
import v062 from '../assets/changelog/v0.62.png';
import v063 from '../assets/changelog/v0.63.png';
import v064 from '../assets/changelog/v0.64.png';
import v10 from '../assets/changelog/v1.0.png';
import v11 from '../assets/changelog/v1.1.png';
import v12 from '../assets/changelog/v1.2.png';
import v13 from '../assets/changelog/v1.3.png';
import v14 from '../assets/changelog/v1.4.png';

/** In the order they are shown. */
export const CHANGE_KINDS = { new: 'New', improved: 'Improved', fixed: 'Fixed' };

export type ChangeKind = keyof typeof CHANGE_KINDS;

export interface Version {
  version: string;
  name: string;
  /** Such as 2026-12-24. */
  date: string;
  summary: string;
  /** What was added, what works better than before, and what was broken and now works. */
  changes: Partial<Record<ChangeKind, string[]>>;
  screenshot: { src: string; caption: string };
  /** What Nimbus shows after an update to this version: how to use what is new, in one to three steps. */
  tour?: TourStep[];
  /** Small updates to it since, oldest first. */
  fixes?: Fix[];
}

/** One thing Nimbus shows, in Nimbus's own words. */
export interface TourStep {
  title: string;
  /** What to press and what it does, in a sentence or two. It has to make sense even if `point` isn't there, such as with no games. */
  say: string;
  /** The page to open first. */
  page?: PageId;
  /** Which page of Settings, with `page: 'settings'`. The menu without it. */
  settings?: SettingsPage;
  /** Puts a ring round the part of the page with this in its `data-show`. */
  point?: string;
}

/** An update that changes only the last part of the number, such as v0.18.2. */
export interface Fix {
  version: string;
  date: string;
  kind: ChangeKind;
  summary: string;
}

/** Every finished version, oldest first. News shows the last one. Keep CHANGELOG.md and package.json in step: a test checks both. */
export const VERSIONS: Version[] = [
  {
    version: 'v0.1',
    name: 'Solid Ground',
    date: '2026-12-24',
    summary: 'The first version of Aether, with every main page in place.',
    changes: {
      new: [
        'A home page with a greeting and the games you played last',
        'Your installed Steam games in one library, with search, sorting and Play',
        'A Store page for Steam, Epic, GOG and Xbox, ready for prices later',
        '12 themes, or Match Windows, remembered after closing',
        'An Offline switch that blocks every connection, and a list of any that Aether makes',
        'This changelog',
      ],
    },
    screenshot: { src: v01, caption: 'The Themes page' },
  },
  {
    version: 'v0.2',
    name: 'Close Look',
    date: '2026-12-24',
    summary: 'Aether has its own icon, and you can make everything bigger or smaller.',
    changes: {
      new: [
        'An icon for Aether: the letter A with the sun rising inside it',
        'Zoom from 50% to 200% in Settings, remembered after closing',
        'Ctrl with +, − or the mouse wheel zooms from any page, and Ctrl with 0 resets it',
      ],
    },
    screenshot: { src: v02, caption: 'Settings at 125%' },
  },
  {
    version: 'v0.3',
    name: 'Market Street',
    date: '2026-12-24',
    summary: 'The Store page now shows real games from the stores.',
    changes: {
      new: [
        'Real games and UK prices from Steam, Epic, GOG and Xbox, in Aether’s own Store page',
        'Search the stores by name, and see one game’s price at each store that sells it',
        'Buy opens the store’s own page in your browser',
        'Aether only connects when you ask it to check, and lists every connection in Settings',
      ],
    },
    screenshot: { src: v03, caption: 'The Store page' },
  },
  {
    version: 'v0.4',
    name: 'Window Shopping',
    date: '2026-12-24',
    summary: 'The Store fills itself with games, and Aether starts Online.',
    changes: {
      new: [
        'Games and prices fill the Store by themselves, with more as you scroll',
      ],
      improved: [
        'Xbox games now have a full list, as Steam and GOG do',
        'Four games to a row, with bigger pictures',
        'Search the stores just by typing a name',
        'Aether starts Online, and stays Offline if you choose that',
        'The menu buttons light up softly as you move over them',
      ],
    },
    screenshot: { src: v04, caption: 'The Store page, before any games have loaded' },
  },
  {
    version: 'v0.5',
    name: 'Double Take',
    date: '2026-12-24',
    summary: 'You can see which games are on more than one store, and scroll the rows on Home with a scrollbar.',
    changes: {
      new: [
        'A filter for games on more than one store',
        'A scrollbar under each row on Home, as well as the arrows',
      ],
      fixed: [
        'Better matching, so “Standard Edition” no longer keeps the same game apart',
      ],
    },
    screenshot: { src: v05, caption: 'The new filter on the Store page' },
  },
  {
    version: 'v0.6',
    name: 'Easy Glide',
    date: '2026-12-24',
    summary: 'The menu and the rows on Home move more smoothly.',
    changes: {
      improved: [
        'The highlight slides between the menu buttons when you change page',
        'Scroll the rows on Home with the mouse wheel, or by dragging them',
      ],
    },
    screenshot: { src: v06, caption: 'The highlight on its way from Home to Store' },
  },
  {
    version: 'v0.7',
    name: 'Steady Stream',
    date: '2026-12-24',
    summary: 'Games that Steam is downloading show at the bottom of Aether.',
    changes: {
      new: [
        'A bar along the bottom of every page while Steam downloads or updates a game',
        'A Downloads page with the amount done, speed and time left, opened by clicking the bar',
        'A button that opens Steam’s own downloads, to pause or cancel',
        'A message when a game is ready to play',
      ],
    },
    screenshot: { src: v07, caption: 'The Downloads page, with invented games' },
  },
  {
    version: 'v0.8',
    name: 'Well Played',
    date: '2026-12-24',
    summary: 'Game and app pages now show your playtime and achievements from Steam.',
    changes: {
      new: [
        'Total time, the last 14 days and when you last played, as Steam has recorded them',
        'Achievements with their pictures, unlock dates, progress and how many players have them',
        'The latest you unlocked and the closest to unlocking come first, with all of them a click away',
        'Hidden achievements stay hidden until you press Reveal',
        'Apps have their own version of the page, without empty achievements',
        'All of it is read from files Steam keeps on this PC, so it works Offline and needs no sign-in',
      ],
    },
    screenshot: { src: v08, caption: 'A game page, with an invented game' },
  },
  {
    version: 'v0.9',
    name: 'Shop Floor',
    date: '2026-12-24',
    summary: 'Every game in the Store has its own page.',
    changes: {
      new: [
        'A page for each game in the Store, with its description, pictures and price at every store',
        'Games on more than one store now say so, in the Store and on Home',
        'Opening a game checks the other stores for it, so you can compare every price',
      ],
    },
    screenshot: { src: v09, caption: 'A game’s page, with invented games' },
  },
  {
    version: 'v0.10',
    name: 'Clear Focus',
    date: '2026-12-24',
    summary: 'Opening a game in the Store brings it to the front.',
    changes: {
      improved: [
        'Games in the Store and on Home open in a large panel, with Aether pushed back and blurred behind it',
        'Close it with the cross, Esc or a click outside, and you are back where you were',
      ],
    },
    screenshot: { src: v010, caption: 'A game open in front of Aether, with invented games' },
  },
  {
    version: 'v0.11',
    name: 'Key Ring',
    date: '2026-12-24',
    summary: 'Your library can show every Steam game you own, and games installed from Epic, GOG and Xbox.',
    changes: {
      new: [
        'Connect Steam with a free key, and games you own but haven’t installed join your library, with Install',
        'Aether encrypts the key on this PC, and Disconnect deletes it and hides Steam’s games',
        'Games installed from Epic, GOG and Xbox appear without signing in to anything',
        'A game installed from two stores is one card, and its page lets you pick which copy to play',
        'Filters in the library for installed and not installed games',
      ],
    },
    screenshot: { src: v011, caption: 'The library, with invented games' },
  },
  {
    version: 'v0.12',
    name: 'Short List',
    date: '2026-12-24',
    summary: 'You can filter your library by the store each game is from.',
    changes: {
      new: [
        'Filters for Steam, Epic, GOG and Xbox in the library, and you can choose more than one',
        'Store filters work together with Installed, Not installed and search, and each shows a live count',
        'Clear turns every filter off at once',
        'A note when a store can only show the games installed on this PC',
      ],
    },
    screenshot: { src: v012, caption: 'The library showing Epic and GOG games, with invented games' },
  },
  {
    version: 'v0.13',
    name: 'Town Crier',
    date: '2026-12-24',
    summary: 'A News page shows which sales are on at the stores.',
    changes: {
      new: [
        'A News page between Store and Settings, showing the sales on now at Steam, Epic, GOG and Xbox',
        'Each store shows some of its reduced games, with the old price, the new one and when it ends',
        'Steam’s big sales appear with their own name and picture',
        'Select a game, or See all, to open the store’s page in your browser',
        'If a store doesn’t share a sale’s name or end date, Aether leaves it out instead of guessing',
      ],
    },
    screenshot: { src: v013, caption: 'The News page, with invented games and sales' },
  },
  {
    version: 'v0.14',
    name: 'New Engine',
    date: '2026-12-25',
    summary: 'Aether is now a proper Windows app, rebuilt in Rust, with its own installer.',
    changes: {
      new: [
        'A setup program that adds Aether to the Start menu and to Installed apps, without needing an administrator',
      ],
      improved: [
        'Aether’s engine is now written in Rust, and the pages look the same',
        'Your theme, zoom, saved prices and Steam connection come over from the older version by themselves',
        'A real Windows title bar in your theme’s colour, and the window opens where you left it',
      ],
      fixed: [
        'Right-clicking or dragging no longer brings up things meant for a web browser',
      ],
    },
    screenshot: { src: v014, caption: 'The library in v0.14, with invented games' },
    fixes: [
      { version: 'v0.14.1', date: '2026-12-25', kind: 'fixed', summary: 'Aether’s window opens again. In v0.14 it didn’t appear on some PCs.' },
    ],
  },
  {
    version: 'v0.15',
    name: 'Fresh Coat',
    date: '2026-12-25',
    summary: 'Aether can update itself.',
    changes: {
      new: [
        'When a change is merged on GitHub, GitHub builds the new version by itself, and an Update button appears in Aether',
        'Pressing Update closes Aether, shows a small window while it downloads and installs, then opens Aether again',
        'An Updates section in Settings, with a switch to install updates as Aether opens',
        'Aether asks GitHub about once an hour, only while Online, and lists each time under Activity',
        'Each download is checked against what GitHub published before Aether runs it',
      ],
    },
    screenshot: { src: v015, caption: 'The small window shown while Aether updates' },
  },
  {
    version: 'v0.16',
    name: 'Stay Put',
    date: '2026-12-25',
    summary: 'Install a game without leaving Aether for its store.',
    changes: {
      new: [
        'Pressing Install takes you to Aether’s Downloads page, and Steam’s main window stays closed if it wasn’t already open',
        'Steam still asks where to put the game. Once you press Install there, Aether comes back to the front and shows the progress',
      ],
      improved: [
        'The Downloads page and the bar now follow Epic’s downloads and updates too',
        'For Epic, Aether works out the amount, speed and time left from the game’s folder, and says they are estimates',
        'For an Epic update, Aether shows only the download size, because Epic doesn’t say how much is done',
      ],
    },
    screenshot: { src: v016, caption: 'The Downloads page after pressing Install, with invented games' },
  },
  {
    version: 'v0.17',
    name: 'Fair Measure',
    date: '2026-12-25',
    summary: 'See how big a game is before you install it.',
    changes: {
      new: [
        'A game you haven’t installed now shows about how much space it needs, and how big the download is',
        'The sizes come from records Steam already keeps on your PC, so they work Offline and Aether asks nobody',
        'Only the parts for Windows and English are counted, and extras sold separately are left out',
        'If Steam hasn’t saved a game’s size yet, Aether says so instead of guessing',
      ],
    },
    screenshot: { src: v017, caption: 'The page of a game that isn’t installed, with an invented game' },
    fixes: [
      { version: 'v0.17.2', date: '2026-12-25', kind: 'fixed', summary: 'Aether follows Steam’s downloads from the start, and puts Steam’s window away once one begins.' },
    ],
  },
  {
    version: 'v0.18',
    name: 'Kindred Games',
    date: '2026-12-25',
    summary: 'Find games in the Store by what kind they are.',
    changes: {
      new: [
        'A Tags button on the Store page, with 56 to choose from, such as Multiplayer, FPS, Roguelike and Cosy',
        'Choose several to see only games that have them all, and Aether asks the stores for more as you scroll',
        'Typing a tag in the Store’s search works too, such as “co-op roguelike”',
        'Each game’s page shows its tags, and pressing one shows more games like it',
        'The tags come from the stores. Steam and GOG give the most, Xbox gives broad types and Epic gives none',
      ],
    },
    screenshot: { src: v018, caption: 'Choosing Roguelike on the Store page, with invented games' },
    fixes: [
      { version: 'v0.18.1', date: '2026-12-25', kind: 'fixed', summary: 'Steam goes to the tray once a download starts, even if it was already open.' },
      { version: 'v0.18.2', date: '2026-12-25', kind: 'improved', summary: 'Games and buttons pop up a little under the pointer.' },
    ],
  },
  {
    version: 'v0.19',
    name: 'Front Page',
    date: '2026-12-25',
    summary: 'News now shows what changed in Aether’s latest update.',
    changes: {
      new: [
        'Aether’s newest update is at the top of the News page, with its number, date and what changed',
        'It changes by itself each time Aether updates, and only the newest one shows',
        'It comes with Aether, so it works Offline',
      ],
      improved: [
        'Small updates, such as v0.18.2, are now listed in the Changelog too',
      ],
    },
    screenshot: { src: v019, caption: 'The News page showing an earlier update, with invented sales' },
    fixes: [
      { version: 'v0.19.2', date: '2026-12-25', kind: 'fixed', summary: 'Pressing “Check for updates” many times no longer stops the checks from working. If GitHub asks Aether to wait, Settings says when it will check again.' },
      { version: 'v0.19.3', date: '2026-12-25', kind: 'improved', summary: 'Settings is now a gear to the right of Changelog, and the Aether name pops up and glows under the pointer.' },
    ],
  },
  {
    version: 'v0.20',
    name: 'Front Counter',
    date: '2026-12-26',
    summary: 'Buy games without leaving Aether.',
    changes: {
      new: [
        'Buy opens the store’s own page in a separate window, where you sign in and pay as you would on its website',
        'Buying from Steam needs your Steam account connected in Settings, and what you buy then shows in your library once you close the window',
        'The window’s title always shows which site you’re on, and Aether can’t see what you type',
        'Each store’s window is kept apart from Aether and the other stores, and closes when you go Offline',
        'Settings has a button that signs you out of every store window',
        'You can still open any store’s page in your browser instead',
      ],
    },
    screenshot: { src: v020, caption: 'A game’s prices in the Store, with an invented game' },
  },
  {
    version: 'v0.21',
    name: 'Both Shelves',
    date: '2026-12-27',
    summary: 'All your Steam accounts in one library.',
    changes: {
      new: [
        'Connect more than one Steam account in Settings, each with its own name and picture',
        'With two or more connected, each game shows which accounts have it',
        'Buttons in the Library show only the games on one account',
        'Playtime adds up across your accounts',
        'If Steam is using an account without the game, Aether says which one to switch to',
        'You can disconnect one account and keep the other',
      ],
    },
    screenshot: { src: v021, caption: 'The Library with two invented Steam accounts' },
    fixes: [
      { version: 'v0.21.1', date: '2026-12-27', kind: 'improved', summary: 'The Changelog and News now label each change as New, Improved or Fixed.' },
      { version: 'v0.21.2', date: '2026-12-27', kind: 'fixed', summary: 'The progress of a Steam download no longer goes blank when Aether updates or closes in the middle of it.' },
    ],
  },
  {
    version: 'v0.22',
    name: 'Small Fanfare',
    date: '2026-12-27',
    summary: 'See and hear each achievement as you unlock it.',
    changes: {
      new: [
        'A pop-up in the bottom right of the screen when you unlock a Steam achievement, with its name, picture and game',
        'A chime made for Aether plays with it',
        'Settings can turn off the pop-ups, or just the sound, and show you an example',
        'It stays out of the way: clicks go through it to your game, and several at once take turns',
        'It reads Steam’s files on this PC, so it works Offline',
      ],
    },
    screenshot: { src: v022, caption: 'An achievement pop-up, shown over Aether with an invented game' },
  },
  {
    version: 'v0.23',
    name: 'Own Pace',
    date: '2026-12-27',
    summary: 'Choose which account’s progress to see.',
    changes: {
      new: [
        'A game or app that more than one of your Steam accounts has now lets you choose whose progress to see, on its own page',
        'Choose one account for its own playtime, last played date and achievements, or see every account together',
        'Together, an achievement counts as unlocked if any of your accounts has it',
        'Aether keeps your choice from one game to the next until you close it',
      ],
    },
    screenshot: { src: v023, caption: 'A game’s page with one of two invented Steam accounts chosen' },
    fixes: [
      { version: 'v0.23.1', date: '2026-12-27', kind: 'improved', summary: 'If Windows Security or another antivirus blocks an update, Aether now says so instead of telling you to try again.' },
      { version: 'v0.23.2', date: '2026-12-27', kind: 'new', summary: 'A game’s page now says which of your Steam accounts you’ll be playing as, under Play. Aether is also better at telling when you’ve switched account in Steam.' },
    ],
  },
  {
    version: 'v0.24',
    name: 'Quick Glance',
    date: '2026-12-27',
    summary: 'See the time, your playtime and your downloads over a game.',
    changes: {
      new: [
        'Press Alt+O in a game to see the time, how long you’ve been playing and your downloads, without leaving the game',
        'A button in it takes you to Aether, and another takes you back to the game. The same shortcut or Esc closes it too',
        'Settings can turn it off, change the shortcut or show you what it looks like, and says if another program already uses the shortcut',
        'It is a see-through window in front of the game. Aether never puts anything into the game itself',
        'It works with games from your library while Aether is open. A game in exclusive full screen may shrink to the taskbar while it shows',
      ],
    },
    screenshot: { src: v024, caption: 'The overlay, shown over Aether with an invented game' },
    fixes: [
      { version: 'v0.24.1', date: '2026-12-28', kind: 'improved', summary: 'Games that several of your Steam accounts have now show the progress of the account Steam is using. Switch account in Steam and they all change with it. You can still choose another account, or all of them, on a game’s page.' },
    ],
  },
  {
    version: 'v0.25',
    name: 'Proper Credit',
    date: '2026-12-28',
    summary: 'See who made a game, and what else they made.',
    changes: {
      new: [
        'A game’s page now says who developed it and who published it, in the Store and in your library',
        'Press a name to see more of their games, with prices, and which ones you own',
        'If Steam has a picture and description of them, those show too',
        'Games you have already seen from them stay there while Aether is Offline',
      ],
    },
    screenshot: { src: v025, caption: 'A developer’s page, with invented games' },
  },
  {
    version: 'v0.26',
    name: 'Now Playing',
    date: '2026-12-28',
    summary: 'See which game you’re playing, anywhere in Aether.',
    changes: {
      new: [
        'While a game is running, a bar at the bottom of every page shows it and how long you’ve been playing',
        'Press the bar to go to the game’s page',
        'The game’s card and page say so too, and Play becomes Playing until you close it',
        'It works however you started the game: from Aether, its store or a shortcut',
        'It only looks at which programs are open on this PC, so it works Offline and tells no one',
      ],
    },
    screenshot: { src: v026, caption: 'A running game’s card and bar in the library, with invented games' },
  },
  {
    version: 'v0.27',
    name: 'Soft Touch',
    date: '2026-12-28',
    summary: 'Choose the sound an achievement makes and how loud it is, or use your own.',
    changes: {
      new: [
        'Settings has four sounds for achievement pop-ups: Tap, Glass, Velvet and Dawn. Choose one to hear it',
        'You can use a sound file of your own. Aether keeps its own copy, and makes it about as loud as the others',
        'A slider changes how loud the sound is',
      ],
      improved: ['The sound to begin with is now Tap, which is shorter, softer and quieter than the old one'],
    },
    screenshot: { src: v027, caption: 'Choosing a sound in Settings' },
  },
  {
    version: 'v0.28',
    name: 'Morning Post',
    date: '2026-12-29',
    summary: 'See what’s new with the games in your library, on Home.',
    changes: {
      new: [
        'Home has a new row, News about your games, with update notes, videos and other posts from the people who make them',
        'It covers up to 20 games: the ones you have installed, then the ones you played last',
        'Labels say which posts are updates and which have a video. Choosing one opens it on Steam’s site in your browser',
        'A game from another store is covered too, once Aether has seen it on Steam. Epic, GOG and Xbox don’t have news like this that Aether can use',
        'It checks every 6 hours at most, only while Online, and each check is in your activity list',
      ],
    },
    screenshot: { src: v028, caption: 'News about your games on Home, with invented games and posts' },
    fixes: [{ version: 'v0.28.1', date: '2026-12-29', kind: 'fixed', summary: 'Updating could now and then open the old version again, if Windows was slow to let go of it. The setup now waits for it.' }],
  },
  {
    version: 'v0.29',
    name: 'Reading Chair',
    date: '2026-12-29',
    summary: 'Read news about your games without leaving Aether.',
    changes: {
      new: [
        'Choosing a post on Home opens the whole thing in Aether, with its pictures, lists and links',
        'Videos and livestreams still open in your browser, because Aether’s window is blocked from every website. So do links, and each one says where it goes',
        'Posts are saved on this PC, so you can read them while Offline. Once a post leaves the news, Aether deletes it and its pictures',
      ],
      improved: ['News about your games now keeps itself up to date while Aether is left open on Home'],
    },
    screenshot: { src: v029, caption: 'Reading a post in Aether, with an invented game and post' },
  },
  {
    version: 'v0.30',
    name: 'Your Way',
    date: '2026-12-29',
    summary: 'Arrange Home and the Library the way you like them.',
    changes: {
      new: [
        'Customise, at the top right of Home, chooses which rows show and in what order. The greeting can be hidden too',
        'Home has three more rows to choose from: Most played, Not played yet and Your apps',
        'Customise in the Library shows your games as covers or as a list, with small, medium or large covers',
        'You can also choose whether each game says its playtime, its stores and whose account it’s on',
        'The Library can be sorted by most played',
      ],
      improved: [
        'The Library now remembers how you sorted it after Aether closes',
        'While News about your games is hidden, Aether doesn’t ask Steam for it',
      ],
    },
    screenshot: { src: v030, caption: 'Choosing what Home shows, with invented games' },
  },
  {
    version: 'v0.31',
    name: 'Folded Corner',
    date: '2026-12-29',
    summary: 'Home shows the game you played last, with its banner and how long you played.',
    changes: {
      new: [
        'Home starts with the game you played last: its banner from the game page, how long you played it, when you stopped and your total time, with Play beside it. A game without a banner uses its cover',
        'While a game is open, it shows there instead, with how long you’ve been playing',
        'Aether now times each game while it’s open, because stores only give totals. It leaves out time your PC was asleep, and the times stay on this PC',
        'If Aether wasn’t open for the whole session, Home shows the day you last played and your total time instead',
        'Customise can move or hide it, like the other rows',
      ],
      improved: ['Games from stores that don’t say when you last played, such as Epic, now have a day once Aether has seen you play them'],
    },
    screenshot: { src: v031, caption: 'The game played last at the top of Home, with invented games' },
  },
  {
    version: 'v0.32',
    name: 'Warm Welcome',
    date: '2026-12-29',
    summary: 'Aether opens with a loading screen, instead of an empty window.',
    changes: {
      new: [
        'Each time Aether opens, including after an update, a loading screen shows its icon, its version and a bar',
        'The bar fills as your settings, your games and the Store’s saved prices load, with a soft light moving along it. It stays still if Windows is set to show fewer animations',
        'It shows for about a second, or longer if your games take longer to load. After 15 seconds Aether opens anyway, so you can always reach Settings',
      ],
      improved: ['If the Store’s saved prices can’t be read, Aether still shows your library'],
    },
    screenshot: { src: v032, caption: 'The loading screen' },
  },
  {
    version: 'v0.33',
    name: 'Instant Replay',
    date: '2026-12-30',
    summary: 'A recap of your games each month and each year, that you go through in stages.',
    changes: {
      new: [
        'At the end of each month, Aether fills its window with a recap you go through in stages: total time, top 5 games, game of the month, time on each platform, longest session and achievements',
        'It opens 3 days before the month ends and stays until the 3rd. It fills the window once, never during a game, and a button in the top bar opens it again. The first is on 29 January 2027',
        'A recap of the whole year from 25 December to 7 January, with your busiest month too. The first is in December 2027',
        'Past recaps are in your Library, kept as they were. Everything stays on this PC',
        'If you play a Steam game while Aether is closed, its recap adds the time Steam counted',
      ],
      improved: ['Aether now notes which store’s copy of a game you played, and splits a session that goes past midnight between the two days'],
    },
    screenshot: { src: v033, caption: 'A stage of a monthly recap, with invented games' },
  },
  {
    version: 'v0.34',
    name: 'Wide Open',
    date: '2026-12-30',
    summary: 'Aether fills the whole window at 100% zoom, however wide your screen is.',
    changes: {
      improved: [
        'Every page now reaches both edges of the window. Before, they stopped at 1,440 pixels wide or less, which left empty space at the sides on a large screen',
        'A wide window fits more games side by side on Home, in the Library, in the Store and in News, with larger pictures. A row of five or more always fills the width',
        'Settings and the Changelog sit in columns when there’s room, and an open version shows its picture beside its words',
        'Pictures at the top of a game’s page and for Last played are taller in a large window, and recaps are larger',
        'A post still has a narrower column of words, because very long lines are hard to read',
      ],
    },
    screenshot: { src: v034, caption: 'Home in a wide window, with invented games' },
    fixes: [
      { version: 'v0.34.1', date: '2026-12-30', kind: 'improved', summary: 'Short messages at the bottom of the window, such as “Your games are up to date”, now go away by themselves after 12 seconds. They stay while your pointer is on them.' },
    ],
  },
  {
    version: 'v0.35',
    name: 'Name Tags',
    date: '2026-12-30',
    summary: 'See which account owns each game, even with only one connected.',
    changes: {
      new: ['“Accounts on games” in Settings, under Stores, turns this off'],
      improved: [
        'Each game says which of your Steam accounts has it, by name and picture, even if you’ve only connected one. Before, you needed two',
        'Under Play, a game’s page says which account you’ll be playing as with one connected too',
      ],
    },
    screenshot: { src: v035, caption: 'The Library with one invented Steam account connected' },
  },
  {
    version: 'v0.36',
    name: 'Gold Star',
    date: '2026-12-30',
    summary: 'Star your favourite games and put any game into collections of your own.',
    changes: {
      new: [
        'Press the star on any game to make it a favourite. Favourites has its own button in the Library',
        'Make your own collections, such as “Play with friends”, and choose the games in each. A game can be in as many as you like',
        'Rename or delete a collection at any time. Deleting one never touches its games, and Undo puts it back',
        'A game’s page has its star and its collections too',
        'Home can show a row of your favourites. Turn it on under Customise',
        'Favourites and collections stay in Aether. It never reads or changes the ones in Steam or any other store',
      ],
    },
    screenshot: { src: v036, caption: 'A collection in the Library, with invented games' },
    fixes: [{ version: 'v0.36.1', date: '2026-12-30', kind: 'fixed', summary: 'Settings has no large gaps between its sections in a wide window, and its columns stay put when you open a list. In Activity, each line’s words start at the same place, and long addresses no longer squeeze them.' }],
  },
  {
    version: 'v0.37',
    name: 'Price Watch',
    date: '2026-12-30',
    summary: 'Keep a list of games you want, and hear when one gets cheaper.',
    changes: {
      new: [
        'A Wishlist page, from the new button at the top. Open a game in the Store and press “Add to wishlist”',
        'Choose when to hear about each game: each time it gets cheaper, or once it’s at your price or less',
        'A pop-up says when that happens, but never while you’re playing. The Wishlist button also shows how many games got cheaper since you last looked',
        'Each game shows its price at Steam, GOG and Xbox, how much is off, and how much less it is than when you added it',
        'Aether checks these prices every 6 hours while it’s open and Online, or when you press “Check prices”',
        'Epic doesn’t share the prices of games it sells, so you’ll only hear from Epic when it gives a game away',
        'Your wishlist stays in Aether. It never reads or changes the ones in Steam or any other store',
      ],
    },
    screenshot: { src: v037, caption: 'The Wishlist page, with invented games and prices' },
    fixes: [{ version: 'v0.37.1', date: '2026-12-30', kind: 'improved', summary: 'Pages scroll more smoothly, most of all a big Library. Pictures no longer pop up as they pass under your pointer, only the cards that change are drawn again, and the Store loads more games sooner in a tall window.' }],
  },
  {
    version: 'v0.38',
    name: 'Next Up',
    date: '2026-12-30',
    summary: 'Aether can suggest what to play next, from the games you already have.',
    changes: {
      new: [
        'A What to play page. Open it from the button on Home or in the Library',
        'It suggests one game and says why, such as being like one you’ve played a lot. Up to five more are underneath, and “Suggest others” gives you different ones',
        'Choose what you feel like: games you haven’t played yet, have played for under 2 hours or haven’t played in 3 months, installed ones, a store, an account, your favourites or a collection',
        'Choose tags too, such as Co-op or Roguelike. Each button shows how many of your games would fit',
        'It all happens on your PC, so it works Offline and nobody is told what you’re looking for',
      ],
    },
    screenshot: { src: v038, caption: 'What to play, with invented games' },
  },
  {
    version: 'v0.39',
    name: 'Friendly Face',
    date: '2026-12-30',
    summary: 'Aether has a mascot, a little hooded cat, and a new icon with him on it.',
    changes: {
      new: [
        'A mascot. On Home he looks over the top of the game you played last, or sits beside the greeting when that isn’t at the top. Turning off the greeting under Customise hides him too',
        'He keeps you company on pages with nothing to show, such as an empty wishlist or a search that finds nothing',
      ],
      improved: [
        'A new icon for Aether, in the taskbar, the Start menu, the title bar and the setup. At small sizes it shows only his face, so you can still make him out',
        'The loading and updating screens show him holding on to the A',
      ],
    },
    screenshot: { src: v039, caption: 'Home, with the mascot and invented games' },
    fixes: [
      { version: 'v0.39.1', date: '2026-12-30', kind: 'fixed', summary: 'Updating no longer sometimes reopens the old version. If something is using Aether’s program, the update now waits up to 15 seconds for it and moves the old one out of the way first.' },
      { version: 'v0.39.2', date: '2026-12-30', kind: 'improved', summary: 'While Aether opens or updates, the mascot runs along filling the bar, then leaps onto the A. The ring sweeps round and the star appears as he lands. Aether waits for him to land, so opening takes a little longer.' },
    ],
  },
  {
    version: 'v0.40',
    name: 'Name Tag',
    date: '2026-12-30',
    summary: 'You have a profile, with a name, a picture, and everything you’ve played in one place.',
    changes: {
      new: [
        'A Profile page. Open it from your picture at the top right',
        'Give yourself a name, and Home greets you with it. There’s no email, password or account',
        'Choose a picture of your own, or one of 21 that come with Aether: characters drawn by an artist, famous paintings and museum pieces, and the mascot. None are AI-generated',
        'See your total playtime, how many games you have on each platform, and which platforms and accounts are connected',
        'See how many achievements you’ve unlocked, your latest and rarest ones, and the games where you have them all',
        'Your favourites and most played games are there too',
        'It all stays on this PC, and nobody else can see it',
      ],
    },
    screenshot: { src: v040, caption: 'A profile, with invented games and accounts' },
  },
  {
    version: 'v0.41',
    name: 'Good Week',
    date: '2026-12-30',
    summary: 'Arrange your profile the way you like, and see how much you’ve played this week.',
    changes: {
      new: [
        'Customise, at the top right of your profile, chooses which sections show and in what order. Your name and picture always stay at the top',
        'See how long you’ve played in the last 7 days, with a column for each day and the game you played most',
        'The last 7 days count what Aether timed while it was open, and what Steam counted while it was closed. The page says if anything could be missing',
      ],
      fixed: ['The top bar stays on one line in a smaller window when a recap’s button is showing'],
    },
    screenshot: { src: v041, caption: 'Customising a profile, with invented games' },
  },
  {
    version: 'v0.42',
    name: 'Cat Nap',
    date: '2026-12-30',
    summary: 'The mascot now has a life of his own on Home. He runs about by day and sleeps at night.',
    changes: {
      new: [
        'By day the mascot waves hello, runs along the top of the game you played last, and stops for breaks. He sits down, looks over the edge, looks around or plays with his star',
        'He takes it easier from 8 in the evening, and sleeps from 11 at night until 7 in the morning',
        'Click him and he hops. If he’s asleep, he only looks up',
        'He wears a party hat on New Year’s Eve, New Year’s Day and Aether’s birthday, 24 December',
        'He keeps still while a game is open, when you can’t see him, and if you’ve turned animations off in Windows',
      ],
    },
    screenshot: { src: v042, caption: 'Home at night, with invented games' },
  },
  {
    version: 'v0.43',
    name: 'Lucky Dip',
    date: '2026-12-30',
    summary: 'Aether tells you when Epic gives a game away, so you don’t miss it.',
    changes: {
      new: [
        'A pop-up when Epic gives a game away, even if it isn’t on your wishlist. It says when you need to get it by',
        'The Wishlist page shows what’s free on Epic now. Press Get it to open the game, then claim it on Epic’s own page',
        'A switch there turns these pop-ups off, apart from the ones for your wishlist',
      ],
      improved: [
        'Aether looks again soon after a giveaway starts or ends, so you hear about one that only lasts a day',
        'The number on the Wishlist button also counts new free games',
      ],
    },
    screenshot: { src: v043, caption: 'A free game on the Wishlist page, with invented games' },
  },
  {
    version: 'v0.44',
    name: 'Spring Clean',
    date: '2026-12-30',
    summary: 'Tidy up your library by hiding the games you don’t play.',
    changes: {
      new: [
        'Tidy up, at the top right of the Library, lets you hide games one by one. It can list the ones you haven’t played yet, have played for under 2 hours or haven’t played in 3 months, and hide them all at once',
        'Hide a single game from the top of its page',
        'Hidden games leave your Library, collections, What to play, Home and its news, and the rows on your profile',
        'Find them under Hidden in the Library, and press Show again to bring one back. It returns to the same collections',
        'Hiding never uninstalls anything or changes your stores. Your total playtime, achievements and recaps still count hidden games',
      ],
    },
    screenshot: { src: v044, caption: 'Tidying up the Library, with invented games' },
    tour: [{ title: 'Tidy up your library', say: 'Open More and press Tidy up to hide games you don’t play. I won’t uninstall anything, and you can bring them back from Hidden whenever you like.', page: 'library', point: 'tidy-up' }],
  },
  {
    version: 'v0.45',
    name: 'Side Doors',
    date: '2026-12-30',
    summary: 'Settings is now a menu with six pages, instead of one long list.',
    changes: {
      new: [
        'The gear opens a menu of big buttons: Stores and games, Appearance, Achievements, In-game overlay, Updates and Activity. Each says how it’s set now',
        'Arrows beside a page’s name go to the one before or after it. The ← and → keys do the same, and Esc goes back to the menu',
      ],
      improved: [
        'Buttons elsewhere that open Settings, such as Connect, go straight to the right page',
        'Activity has room to show every connection in its list, without pressing an arrow first',
      ],
    },
    screenshot: { src: v045, caption: 'The menu in Settings, with invented games' },
    tour: [{ title: 'Settings has pages now', say: 'The gear up here opens this menu. Pick a page, then go to the next one with the arrows beside its name, or ← and → on your keyboard.', page: 'settings', point: 'settings' }],
  },
  {
    version: 'v0.46',
    name: 'Perfect Match',
    date: '2026-12-30',
    summary: 'Join two cards that are really the same game.',
    changes: {
      new: [
        'Join duplicate, at the top of a game’s page, puts two cards together when stores call the same game by different names. Aether suggests cards with a similar name, and you can search for any other',
        'The joined card adds up the playtime from both, and Play from chooses which store’s copy to start',
        'Undo it straight away, or press Separate cards on the game’s page later',
        'Only cards from different stores can be joined, and nothing changes in your stores',
      ],
    },
    screenshot: { src: v046, caption: 'Joining two cards, with invented games' },
    tour: [{ title: 'One game, two cards?', say: 'Open one of the cards, then press Join duplicate at the top of its page. I’ll add up the playtime from both, and you can separate them later.', page: 'library' }],
  },
  {
    version: 'v0.47',
    name: 'Guided Tour',
    date: '2026-12-30',
    summary: 'The mascot is now called Nimbus, and shows you what’s new after each update.',
    changes: {
      new: [
        'After an update, Nimbus says hello, then shows you what’s new. For a new feature, Nimbus opens the right page and points to what to press. For a small update, it’s a short list of what changed',
        'If you skipped a few updates, Nimbus covers those too, and keeps it short',
        'You can carry on using Aether meanwhile, or press Skip. Nimbus waits until you’ve closed your game',
        'Press Show me in News, or under a version in the Changelog, to see it again',
      ],
      fixed: ['The News button is no longer cut off when Wishlist has a number on it'],
    },
    screenshot: { src: v047, caption: 'Nimbus pointing out Tidy up in the Library, with invented games' },
    tour: [{ title: 'See this again', say: 'I’ll be here after every update. If you skip me or forget something, press Show me and I’ll come back.', page: 'news', point: 'show-me' }],
    fixes: [{ version: 'v0.47.1', date: '2026-12-30', kind: 'improved', summary: 'The page in Settings called Appearance is now Themes and zoom, and shows every theme straight away instead of behind a Change button. The one you’re using has a ring round it again.' }],
  },
  {
    version: 'v0.48',
    name: 'Best Foot',
    date: '2026-12-30',
    summary: 'Nimbus now runs and jumps around Aether to show you what’s new, and talks in a speech bubble.',
    changes: {
      improved: [
        'Nimbus runs and jumps to what he’s showing you, then points at it. The box he used to sit on has gone',
        'He talks to you in a speech bubble, and he’s bigger, so he’s easy to follow',
        'He sets off from his place on Home, and runs off when he’s done',
      ],
    },
    screenshot: { src: v048, caption: 'Nimbus showing Tidy up, with invented games' },
    tour: [{ title: 'I can get about now', say: 'I run and jump to whatever I’m showing you, like this. Next time there’s something new, I’ll take you to it.', page: 'settings', point: 'settings' }],
    fixes: [{ version: 'v0.48.1', date: '2026-12-30', kind: 'fixed', summary: 'The taskbar no longer keeps showing the old logo after an update changes it.' }],
  },
  {
    version: 'v0.49',
    name: 'Midnight Sparks',
    date: '2026-12-30',
    summary: 'Aether dresses up for New Year by itself, with its own colours and fireworks as it opens.',
    changes: {
      new: [
        'On 31 December and 1 January, Aether changes to midnight blue and gold, or cream and indigo if you use a light theme. Your own theme comes back by itself on 2 January',
        'Fireworks go off behind Nimbus on the loading screen, and he wears his party hat. Aether doesn’t take any longer to open',
        'Turn this off with Seasonal themes, in Settings under Themes and zoom',
        'High contrast keeps its own colours, so it stays easy to read',
      ],
    },
    screenshot: { src: v049, caption: 'The loading screen on New Year’s Eve' },
    tour: [{ title: 'Happy New Year!', say: 'I’ve got fireworks and new colours for New Year’s Eve and New Year’s Day. Your own theme comes back afterwards, or turn this off with Seasonal themes here.', page: 'settings', settings: 'themes', point: 'seasonal' }],
  },
  {
    version: 'v0.50',
    name: 'Soft Spot',
    date: '2026-12-31',
    summary: 'Nimbus now reacts when you rest the pointer on him.',
    changes: {
      improved: [
        'Rest the pointer on Nimbus and he might show you hearts, hide his eyes, hold up his star, spin round or duck behind the edge',
        'At night he snuggles down or has a nice dream, without waking up',
        'If you click or catch him while he’s running, he stops where he is instead of skipping ahead',
      ],
    },
    screenshot: { src: v050, caption: 'Nimbus with hearts, with invented games' },
  },
  {
    version: 'v0.52',
    name: 'Star Catcher',
    date: '2026-12-30',
    summary: 'Nimbus keeps you company while a game downloads.',
    changes: {
      new: [
        'Nimbus sits on the end of the bar while a game downloads, and it carries him along. You’ll see him at the bottom of every page, and bigger on the Downloads page',
        'When another 1% has downloaded, he catches a falling star and drops it into the bar. In between, he waves or looks around',
        'He plays with his star while a game installs, waits while it’s in a queue, and sleeps while it’s paused',
        'He keeps still most of the time, and all of the time while a game is open or if animations are off in Windows, so he doesn’t keep your PC busy',
      ],
    },
    screenshot: { src: v052, caption: 'Nimbus catching a star on the Downloads page, with invented games' },
    tour: [{ title: 'I’ll watch your downloads', say: 'While a game downloads, I ride along its bar at the bottom of the window and catch falling stars as it fills. Press the bar to see more.' }],
  },
  {
    version: 'v0.53',
    name: 'Fancy Dress',
    date: '2026-12-31',
    summary: 'Aether now dresses up for Halloween, Christmas, Easter and Valentine’s Day too.',
    changes: {
      new: [
        'Halloween is pumpkins, bats and a moon, from 1 October to the end of the month',
        'Christmas is snow and a string of lights, from 1 to 30 December. New Year follows it',
        'Easter is hopping eggs and petals, from Good Friday to Easter Monday. Valentine’s Day is floating hearts, on 14 February only',
        'Each has its own colours, dark or light to suit your own theme, and its own loading screen',
        'Nimbus dresses up for each one too: a witch’s hat, a Santa hat, bunny ears or a heart headband',
      ],
    },
    screenshot: { src: v053, caption: 'The loading screen on Halloween' },
    tour: [{ title: 'More dressing up', say: 'I’ve got outfits for Valentine’s Day, Easter, Halloween and Christmas now. Each one starts by itself, and Seasonal themes here turns them all off.', page: 'settings', settings: 'themes', point: 'seasonal' }],
  },
  {
    version: 'v0.54',
    name: 'Happy Feet',
    date: '2026-12-31',
    summary: 'Nimbus does more than run back and forth on Home, and is easier to catch.',
    changes: {
      improved: [
        'He carries on from where he was when you go back to Home, instead of waving and running again',
        'He runs less, and has a different break each time: he dances, spins round, has a short nap, sits, looks over the edge, looks around or plays with his star',
        'All of him notices your pointer now, not only his head, so it’s easier to rest on him. You don’t need to click',
      ],
    },
    screenshot: { src: v054, caption: 'Nimbus dancing on Home, with invented games' },
  },
  {
    version: 'v0.55',
    name: 'Full House',
    date: '2026-12-31',
    summary: 'Your whole Epic library is in Aether, including games you haven’t installed.',
    changes: {
      new: [
        'Aether now shows every game in your Epic library, not only the ones you’ve installed. There’s no Epic sign-in: it reads the list that Epic’s launcher keeps on this PC',
        'Press Install on one and Epic opens to install it',
      ],
      improved: [
        'The Epic filter, Settings and your profile now count your whole Epic library',
      ],
    },
    screenshot: { src: v055, caption: 'The library showing games from Epic, with invented games' },
    tour: [{ title: 'All your Epic games', say: 'Every game you own on Epic is in your library now, even ones you haven’t installed. Open Filter and press Epic to see just those.', page: 'library', point: 'stores' }],
  },
  {
    version: 'v0.56',
    name: 'Quick Click',
    date: '2026-12-31',
    summary: 'Right-click a game in your library to do more with it.',
    changes: {
      new: [
        'Right-click any game or app in your library for a menu. It can play or install it, open its page, add it to favourites and collections, or hide it',
        'If a game is installed from more than one store, the menu lets you choose which one to play from',
        'The Menu key and Shift with F10 open it too, and the arrow keys move through it',
      ],
    },
    screenshot: { src: v056, caption: 'The menu for a game in the library, with invented games' },
    tour: [{ title: 'Right-click your games', say: 'Right-click any game in your library and a menu opens. You can play it, add it to favourites or a collection, or hide it from there.', page: 'library', point: 'game' }],
  },
  {
    version: 'v0.57',
    name: 'After Hours',
    date: '2026-12-31',
    summary: 'A card shows how each game went once you close it.',
    changes: {
      new: [
        'When you close a game, a card opens on Home with how long you played and the achievements you unlocked. Home blurs behind it',
        'Press Open game page to see more about it, or Done to close the card',
        'Achievements only show for Steam games, because Aether can’t read them from Epic, GOG or Xbox',
      ],
    },
    screenshot: { src: v057, caption: 'The card after a game, with an invented game' },
    tour: [{ title: 'How did it go?', say: 'Close a game and come back here. A card tells you how long you played, and what you unlocked if it’s on Steam. Press Done when you’ve seen it.', page: 'home' }],
  },
  {
    version: 'v0.58',
    name: 'Green Light',
    date: '2026-12-31',
    summary: 'See more about the game you’re playing, and see it on your profile too.',
    changes: {
      new: [
        'A green ring goes round your profile picture while you’re playing a game',
        'Your profile shows the game you’re playing or the app you have open, with how long it’s been. Press it to go to its page',
      ],
      improved: [
        'The bar for the game you’re playing is bigger and takes on the game’s colours. It also shows your playtime and achievements in that game',
      ],
    },
    screenshot: { src: v058, caption: 'The new playing bar and the ring round the profile picture, with invented games' },
    tour: [{ title: 'Playing something?', say: 'When you’re in a game, your picture up here gets a green ring. Press it and your profile shows what you’re playing.', page: 'home', point: 'profile' }],
  },
  {
    version: 'v0.59',
    name: 'Top Shelf',
    date: '2026-12-31',
    summary: 'The top of your library is one tidy line instead of two rows of buttons.',
    changes: {
      improved: [
        'Installed, Not installed, your stores and your accounts are now inside one Filter button. It shows how many filters are on, and each one is listed underneath so that you can remove it with a click',
        'What to play, Past recaps, Tidy up and Customise are together under More',
        'Your collections stand out from the other buttons, and the + beside them makes a new one',
      ],
    },
    screenshot: { src: v059, caption: 'The new line at the top of the library with Filter open, with invented games' },
    tour: [
      { title: 'Your library is tidier', say: 'Your stores and Installed are in Filter now. Choose as many as you like, then press one under the line to remove it.', page: 'library', point: 'stores' },
      { title: 'The rest is in here', say: 'Open More for What to play, Tidy up and Customise. They all work as they did before.', page: 'library', point: 'tidy-up' },
    ],
  },
  {
    version: 'v0.60',
    name: 'Golden Paws',
    date: '2026-12-31',
    summary: 'Nimbus has a room of his own, with a trophy for each game you finish.',
    changes: {
      new: [
        'Nimbus has his own room. Open it from your profile, where he runs about, plays and sleeps in his bed at night',
        'He gets a trophy for each game you’ve unlocked every achievement in, including ones you finished before this update. The more there was to unlock, the bigger the trophy',
        'He keeps a trophy even if the game gets more achievements later, and an outline on the shelf shows which game is closest to the next one',
        'Your 6 rarest achievements hang on his wall. Press Choose achievements to pick your own',
        'Trophies are only for Steam games, because Aether can’t read achievements from Epic, GOG or Xbox',
      ],
    },
    screenshot: { src: v060, caption: 'Nimbus’s room, with invented games' },
    tour: [
      { title: 'I have my own room!', say: 'It’s on your profile. Press here to come in. I get a trophy for each Steam game you unlock everything in.', page: 'profile', point: 'room' },
      { title: 'Show off your best', say: 'Your rarest achievements are on my wall. Press Choose achievements to pick which ones hang there.', page: 'room', point: 'wall' },
    ],
    fixes: [{ version: 'v0.60.1', date: '2026-12-31', kind: 'fixed', summary: 'While a game downloads, the stars in your library no longer change between sharp and soft, and the window no longer shifts as you reach the end of a page. The Wishlist no longer slides up and leaves the bottom of the window empty. Clearing a search keeps you on the page you’re on.' }],
  },
  {
    version: 'v0.61',
    name: 'Night Watch',
    date: '2026-12-31',
    summary: 'Aether keeps running in the tray when you close it.',
    changes: {
      new: [
        'Closing Aether leaves it running in the tray by the clock. It carries on timing your games, and pop-ups still show',
        'Click its icon to open Aether again. Right-click it and choose Quit Aether to stop it completely',
        'A Tray page in Settings turns this off, so that closing Aether stops it as before',
        'If Update when Aether opens is on, a new version also installs when you open Aether from the tray. It waits if you’re in a game or have a store’s window open',
      ],
    },
    screenshot: { src: v061, caption: 'The new Tray page in Settings' },
    tour: [{ title: 'I’ll keep watch', say: 'Close Aether and it stays by the clock, still timing your games. Click its icon to come back, or right-click it to quit. This switch turns that off.', page: 'settings', settings: 'tray', point: 'tray' }],
    fixes: [{ version: 'v0.61.1', date: '2026-12-31', kind: 'fixed', summary: 'In Nimbus’s room, the floor no longer hides most of the trophies in shorter windows or when a game or download bar is showing. Long names on his wall are cut short instead of making the frames uneven, and his rug no longer slides under his bed.' }],
  },
  {
    version: 'v0.62',
    name: 'Fair Count',
    date: '2026-12-31',
    summary: 'Every store’s games show how long you’ve played, with a chart of the last 14 days.',
    changes: {
      new: [
        'Epic, GOG and Xbox games show how long you’ve played them while Aether was open, instead of Not recorded. It says Timed by Aether, because you may have played more before that or while Aether was closed',
        'Each game’s page has a chart of the last 14 days, for every store. It keeps up while you play',
      ],
      improved: [
        'Your profile’s total, Most played and What to play count the time Aether timed on Epic, GOG and Xbox. Steam’s own totals stay as they are, so nothing is counted twice',
      ],
    },
    screenshot: { src: v062, caption: 'The last 14 days of an Epic game, with invented games' },
    tour: [{ title: 'Every game counts now', say: 'Open any game and scroll down to Day by day to see your last 14 days. I time Epic, GOG and Xbox games too, as long as Aether is running.', page: 'library' }],
    fixes: [{ version: 'v0.62.1', date: '2026-12-31', kind: 'fixed', summary: 'Home no longer gets a scrollbar along the bottom of the window as Nimbus moves about.' }],
  },
  {
    version: 'v0.63',
    name: 'Home Grown',
    date: '2026-12-31',
    summary: 'Add your own games and apps, from anywhere on your PC.',
    changes: {
      new: [
        'Add any .exe to your library as a game or an app, such as something you downloaded from itch.io. Choose Add a game or app under More in the Library, or drop the file on Aether',
        'Give it a name, one of six covers or your own picture, and launch options if it needs any',
        'Games you add are timed while Aether is running, and work with favourites, collections, your profile and recaps like any other. Apps go under Apps',
        'If the file looks like an installer, Aether says so first',
        'Edit and Remove from Aether are on its page and in its right-click menu. Removing it never touches the file, and Undo brings it back',
        'Filter has Added by you once you’ve added something',
      ],
    },
    screenshot: { src: v063, caption: 'Adding a game, with invented games' },
    tour: [{ title: 'Bring your own games', say: 'Got something from itch.io? Open More and choose Add a game or app, or just drop its .exe on me. I’ll time it like the rest.', page: 'library', point: 'tidy-up' }],
  },
  {
    version: 'v0.64',
    name: 'Good Company',
    date: '2026-12-31',
    summary: 'Nimbus keeps you company in the playing bar, with what to unlock next.',
    changes: {
      improved: [
        'The middle of the playing bar isn’t empty any more. It shows how many achievements you have in the game and which one to go for next',
        'Nimbus sits on the bar while you play, and catches a star when you unlock something. He only moves while you’re looking at Aether, so it stays light while you’re in the game',
      ],
      fixed: [
        'A game you’re playing for the first time shows how long you’ve played it straight away. Steam only says once you close it, so Aether uses its own timing until then',
      ],
    },
    screenshot: { src: v064, caption: 'Nimbus on the playing bar, with invented games' },
    fixes: [{ version: 'v0.64.1', date: '2026-12-31', kind: 'fixed', summary: 'In a low or zoomed-in window, Done on Home’s Customise panel no longer hides behind a download, and Home and Settings fit without scrolling sideways. Closing a store’s window the moment it opens always works.' }],
  },
  {
    version: 'v1.0',
    name: 'Grand Opening',
    date: '2026-12-31',
    summary: 'The first full version of Aether. GOG and Xbox haven’t been tried with real games yet.',
    changes: {
      improved: [
        'Every update is now tested to make sure it keeps what you’ve saved, such as your playtime and collections',
        'Every update is checked on a Windows PC to make sure Aether connects to nothing while it’s Offline',
        'Aether stays quick with 1,000 games, and light in the tray',
      ],
    },
    screenshot: { src: v10, caption: 'Nimbus on Home in v1.0, with invented games' },
    tour: [{ title: 'This is 1.0!', say: 'From a few Steam games to everything you play, all in one place. Thank you for making a home for it, and for me.', page: 'home' }],
    fixes: [
      { version: 'v1.0.1', date: '2026-12-31', kind: 'fixed', summary: 'Switching to Offline closes every connection straight away. Before, one that Aether had just used could stay open, doing nothing, for up to 90 seconds.' },
      { version: 'v1.0.2', date: '2026-12-31', kind: 'fixed', summary: 'Achievements show the right share of players again. For secret ones you’d unlocked, such as Hogwarts Legacy’s, Steam also saves a 0 that Aether believed, so they said “Under 0.1% of players” and could wrongly count as your rarest.' },
    ],
  },
  {
    version: 'v1.1',
    name: 'Neat Rows',
    date: '2026-12-31',
    summary: 'More ways to sort your library, and a filter for how much you’ve played.',
    changes: {
      new: [
        'Sort your library from Z to A, by least played, by longest since played or by smallest first',
        'Filter by how much you’ve played: Not played yet, Under 2 hours or Not in 3 months. It works together with the other filters',
      ],
      improved: ['The order that was called Name is now A to Z, so it’s easier to spot'],
    },
    screenshot: { src: v11, caption: 'The new filter in a library sorted from A to Z, with invented games' },
    tour: [
      { title: 'Line them up your way', say: 'Pick an order here, like A to Z or Least played. I’ll remember it for next time.', page: 'library', point: 'sort' },
      { title: 'Find the ones you missed', say: 'Open Filter and press Not played yet to see the games still waiting for you.', page: 'library', point: 'stores' },
    ],
  },
  {
    version: 'v1.2',
    name: 'Small Change',
    date: '2026-12-31',
    summary: 'A price filter for the Store, handy when there’s a sale on.',
    changes: {
      new: [
        'Show only games under £5, £10 or £20 in the Store. Free games are included',
        'It works together with your chosen stores, tags and search, and goes by the price on each game’s card',
      ],
    },
    screenshot: { src: v12, caption: 'Games under £20 in the Store, with invented games and prices' },
    tour: [{ title: 'Shop by price', say: 'Press Under £5, £10 or £20 to see only games that cost less than that. Press it again to see them all.', page: 'store', point: 'price' }],
  },
  {
    version: 'v1.3',
    name: 'Clever Shelves',
    date: '2026-12-31',
    summary: 'Collections that fill themselves with the games that fit your rules.',
    changes: {
      new: [
        'Press + beside your collections, choose Smart and give it a name. Then set its rules: installed or not, how much you’ve played, which stores and which tags, such as Co-op',
        'A game has to fit every rule. Games go in and out by themselves as you install, play and buy them',
        'A small star marks a smart collection. Edit rules changes it, and you can rename it, delete it or pick from it in What to play',
        'The collections you already have stay as they are',
      ],
    },
    screenshot: { src: v13, caption: 'Choosing the rules of a smart collection, with invented games' },
    tour: [{ title: 'Shelves that fill themselves', say: 'Press +, then Smart, and tell me your rules, like Co-op and Installed. The games that fit go in by themselves.', page: 'library', point: 'new-collection' }],
  },
  {
    version: 'v1.4',
    name: 'Quick Steps',
    date: '2026-12-31',
    summary: 'Keyboard shortcuts for the pages, and a quicker way back.',
    changes: {
      new: [
        'Ctrl+1 to Ctrl+5 open Home, Library, Store, Wishlist and News. Rest the pointer on a page’s button to see its shortcut',
        'Esc, or the back button on your mouse, takes you back from a game, a post or any page with a Back button, to where you were',
        'They also leave Settings, the Changelog and your profile, back to the page you were on before',
        'If something is open on the page, such as Customise, that closes first',
      ],
    },
    screenshot: { src: v14, caption: 'Nimbus showing the page shortcuts, with invented games' },
    tour: [
      { title: 'Jump to any page', say: 'Hold Ctrl and press 1 to 5. 1 is Home, 2 is Library, and so on along the row.', page: 'home', point: 'pages' },
      { title: 'And hop back out', say: 'Press Esc, or the back button on the side of your mouse, to leave Settings, a game or a post.', page: 'settings', point: 'settings' },
    ],
  },
];

export const CURRENT_VERSION = VERSIONS.at(-1)!;

/** The newest update of any size, which is the one that is running. */
export const LATEST_UPDATE: Version | Fix = CURRENT_VERSION.fixes?.at(-1) ?? CURRENT_VERSION;

/** Such as 24 Dec 2026. */
export function versionDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}
