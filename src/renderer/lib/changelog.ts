import type { PageId } from '../pages/pages';
import type { SettingsPage } from './settings';
import v10 from '../assets/changelog/v1.0.png';
import v11 from '../assets/changelog/v1.1.png';
import v12 from '../assets/changelog/v1.2.png';
import v13 from '../assets/changelog/v1.3.png';
import v14 from '../assets/changelog/v1.4.png';
import v15 from '../assets/changelog/v1.5.png';
import v17 from '../assets/changelog/v1.7.png';
import v18 from '../assets/changelog/v1.8.png';
import v19 from '../assets/changelog/v1.9.png';
import v110 from '../assets/changelog/v1.10.png';
import v111 from '../assets/changelog/v1.11.png';
import v112 from '../assets/changelog/v1.12.png';
import v113 from '../assets/changelog/v1.13.png';
import v114 from '../assets/changelog/v1.14.png';
import v115 from '../assets/changelog/v1.15.png';
import v116 from '../assets/changelog/v1.16.png';
import v117 from '../assets/changelog/v1.17.png';
import v118 from '../assets/changelog/v1.18.png';
import v119 from '../assets/changelog/v1.19.png';
import v120 from '../assets/changelog/v1.20.png';
import v121 from '../assets/changelog/v1.21.png';
import v122 from '../assets/changelog/v1.22.png';
import v123 from '../assets/changelog/v1.23.png';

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

/** An update that changes only the last part of the number, such as v1.0.2. */
export interface Fix {
  version: string;
  date: string;
  kind: ChangeKind;
  summary: string;
}

/** Every finished version since v1.0, oldest first. v1.0 sums up all the ones before it. News shows the last one. Keep CHANGELOG.md and package.json in step: a test checks both. */
export const VERSIONS: Version[] = [
  {
    version: 'v1.0',
    name: 'Grand Opening',
    date: '2026-12-31',
    summary: 'The first full version of Aether, with everything built up to this point. GOG and Xbox haven’t been tried with real games yet.',
    changes: {
      new: [
        'Your games from Steam, Epic, GOG and Xbox in one library, with search, sorting and filters. Play or install them from there',
        'Every game in your Steam and Epic libraries, even ones you haven’t installed. You can connect more than one Steam account',
        'Add any .exe as a game or an app, with its own name and cover',
        'The same game from two stores shares one card, and you choose which copy to play. You can join cards yourself if their names differ',
        'Favourites, your own collections, and Tidy up for hiding games you don’t play',
        'A page for each game, with your playtime, a chart of the last 14 days, its size and who made it. Steam games show your achievements too',
        'What to play suggests a game that suits what you feel like',
        'Home has the game you played last, rows you can choose and order, and news from the makers of your games',
        'A Store page compares UK prices from Steam, Epic, GOG and Xbox, with tags, and opens the store’s own page when you want to buy',
        'A Wishlist that tells you when a game gets cheaper, and when Epic gives one away',
        'A News page with the sales on now and Aether’s latest update',
        'Steam and Epic downloads, with the amount done, speed and time left',
        'A bar for the game you’re playing, and a summary of your session when you close it',
        'Press Alt+O in a game for the time, how long you’ve played and your downloads',
        'A pop-up and a sound when you unlock a Steam achievement',
        'A recap of each month and year, with your top games and longest session',
        'A profile with your name, picture, playtime and achievements, kept only on this PC',
        'Nimbus, who lives on Home, rides along on downloads and shows you what’s new. He has his own room, with a trophy for each Steam game you’ve completed',
        '12 themes, seasonal ones for days such as Halloween and Christmas, and zoom from 50% to 200%',
        'An Offline switch that blocks every connection Aether makes, and a list of each one it has made',
        'Aether stays in the tray by the clock when you close it, so it can keep timing your games',
        'Aether updates itself, and every update is tested to make sure it keeps what you’ve saved',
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
    fixes: [{ version: 'v1.4.1', date: '2027-01-01', kind: 'improved', summary: 'The Changelog now starts at v1.0, which sums up everything Aether could do by then.' }],
  },
  {
    version: 'v1.5',
    name: 'Cheat Sheet',
    date: '2027-01-01',
    summary: 'Every shortcut in one place, in case you forget one.',
    changes: {
      new: [
        'Settings has a Shortcuts page, with everything you can do with the keyboard or mouse',
        'It shows the keys you chose for the in-game overlay, and Change takes you to where you choose them',
      ],
    },
    screenshot: { src: v15, caption: 'The Shortcuts page in Settings' },
    tour: [{ title: 'Forgot a shortcut?', say: 'They’re all in here, in Settings. Open it whenever you forget one.', page: 'settings', settings: 'shortcuts', point: 'settings' }],
  },
  {
    version: 'v1.7',
    name: 'Long Haul',
    date: '2027-01-01',
    summary: 'Nimbus welcomes you back after a game, and long sessions get a Marathon badge.',
    changes: {
      new: [
        'Nimbus is on the card that opens when you close a game. He waves, dances if you unlocked an achievement, and plays with his star after a marathon',
        'Play for 3 hours or more in one go and the card says Marathon',
      ],
    },
    screenshot: { src: v17, caption: 'The card after a marathon, with an invented game' },
    tour: [{ title: 'I’ll be waiting', say: 'Close a game and I’ll be on the card that opens here. Play for 3 hours or more in one go and you get a Marathon badge.', page: 'home' }],
  },
  {
    version: 'v1.8',
    name: 'Almost There',
    date: '2027-01-01',
    summary: 'The games you’ve nearly finished, first in your library.',
    changes: {
      new: [
        'Sort your library by Closest to 100%, to see which game you could finish next',
        'While it’s sorted that way, each game says how many of its achievements you’ve unlocked',
        'Games you’ve already finished come after the ones still to do. Games with no achievements, or none that Aether can read, go last',
      ],
    },
    screenshot: { src: v18, caption: 'A library sorted by closest to 100%, with invented games' },
    tour: [{ title: 'So close!', say: 'Pick Closest to 100% here and I’ll put the games you’ve nearly finished at the front.', page: 'library', point: 'sort' }],
  },
  {
    version: 'v1.9',
    name: 'Dance Break',
    date: '2027-01-01',
    summary: 'Skip songs without leaving your game, with Nimbus dancing along.',
    changes: {
      new: [
        'The song that’s playing in Spotify is in the in-game overlay, with its picture and buttons to pause, skip or go back',
        'It works with Apple Music, a browser and most other players too. There’s no account to connect, and it works while Aether is Offline',
        'Nimbus stands on top of the overlay, and puts on headphones and dances while music plays',
      ],
      improved: ['Back to game and Go to Aether stay in reach when the overlay is too tall for your screen'],
    },
    screenshot: { src: v19, caption: 'The overlay with a song playing, with an invented game and song' },
    tour: [{ title: 'Skip a song mid-game', say: 'Play something in Spotify, then press Show overlay to see its buttons here. I’ll bring my headphones!', page: 'settings', settings: 'overlay', point: 'overlay' }],
  },
  {
    version: 'v1.10',
    name: 'Kind Strangers',
    date: '2027-01-01',
    summary: 'Stuck in a game? Read guides from other players, right here.',
    changes: {
      new: [
        'Press Guides on a Steam game’s page to read guides other players have written, with their pictures, without leaving Aether',
        'The best-rated ones come first. Search for an achievement, a boss or anything else you’re stuck on',
        'Long guides start with a list of their parts, so you can jump to the one you need',
        'Discussions on Steam opens the game’s discussions in your browser. Steam doesn’t let apps show those',
        'Guides need Steam connected in Settings. Aether only asks for them when you press Guides, and never while Offline',
      ],
    },
    screenshot: { src: v110, caption: 'Guides for a game, with invented games and guides' },
    tour: [{ title: 'Stuck? Ask around', say: 'Open one of your Steam games and press Guides. Other players have written down how they did it, and you can read it right here.', page: 'library' }],
  },
  {
    version: 'v1.11',
    name: 'Riot Act',
    date: '2027-01-01',
    summary: 'Valorant and Riot’s other games join your library.',
    changes: {
      new: [
        'Games from the Riot Client now show in your library: Valorant, League of Legends, Legends of Runeterra and 2XKO',
        'If a game is in your Epic library too, both share one card. It plays the one that’s installed',
        'Play opens the game in the Riot Client, where you press Play. Aether then times it, but Riot’s own hours aren’t on this PC to show',
        'Filter your library by Riot, or use it as a rule in a smart collection',
      ],
      improved: ['The in-game overlay and its shortcut stay off while a Riot game is open, to keep away from Riot’s anti-cheat'],
    },
    screenshot: { src: v111, caption: 'A game from the Riot Client that is also on Epic, with invented games' },
    tour: [{ title: 'Room for Riot', say: 'Open Filter and press Riot to see games like Valorant. Press Play on one and I’ll open the Riot Client for you.', page: 'library', point: 'stores' }],
  },
  {
    version: 'v1.12',
    name: 'Home Comforts',
    date: '2027-01-01',
    summary: 'Four small things that save you a few clicks.',
    changes: {
      new: [
        'Drag a game’s cover onto Favourites or one of your collections to add it. The collections stay in view while you drag, and Esc cancels',
        'Pin up to five games to the top of Home. Right-click a game in your library, or use the button on its page',
        'A game’s page lists when you last played it, and for how long each time. It has only the times Aether was there to see',
        'A game you haven’t installed shows the free space on each of your drives beside Install, and says if it won’t fit',
      ],
    },
    screenshot: { src: v112, caption: 'A game dragged onto a collection in v1.12, with invented games' },
    tour: [
      { title: 'Drag it over', say: 'Hold the mouse on a game’s cover, drag it up to a collection here and let go. I’ll make sure you can undo it.', page: 'library', point: 'shelves' },
      { title: 'Keep it close', say: 'Right-click a game and choose Pin to Home. Up to five stay at the top of Home, whatever you played last.', page: 'library', point: 'game' },
      { title: 'Look back, and look for room', say: 'Press a game to open its page. It lists when you last played, or the space on your drives if it isn’t installed.', page: 'library', point: 'game' },
    ],
  },
  {
    version: 'v1.13',
    name: 'Fresh Delivery',
    date: '2027-01-01',
    summary: 'See everything that finished downloading today.',
    changes: {
      new: [
        'The Downloads page lists every game and update that finished today, with its size, the time and the total',
        'It includes ones from Steam and Epic that finished while Aether was closed. The list starts again at midnight',
        'Press Open beside one to go to its page',
      ],
      improved: ['Downloads is in the Library under More, so you can open it when nothing is downloading'],
    },
    screenshot: { src: v113, caption: 'The downloads that finished today, with invented games' },
    tour: [{ title: 'What arrived today', say: 'Press More, then Downloads. I keep a list there of everything that finished today, even while I was asleep.', page: 'library', point: 'tidy-up' }],
  },
  {
    version: 'v1.14',
    name: 'Green Squares',
    date: '2027-01-01',
    summary: 'A calendar of your year in games, and a button to uninstall one.',
    changes: {
      new: [
        'Your profile has a calendar of the last year, with a green square for each day you played. Darker means you played for longer. Point at a day for its time and the game you played most',
        'Uninstall a game from its page or the right-click menu. Aether checks with you first, then asks the store to remove it',
        'With your library sorted from A to Z or Z to A, press a letter to go to the games that start with it',
        'Home has a row called New in your library, with games you’ve added in the last 30 days. It starts with this update',
      ],
    },
    screenshot: { src: v114, caption: 'The play calendar on the profile, with invented games' },
    tour: [
      { title: 'Your year in squares', say: 'Each square is a day, and a darker green means you played for longer. Point at one and I’ll tell you what you played most.', page: 'profile', point: 'play-calendar' },
      { title: 'Jump to a letter', say: 'Sort by A to Z, then press a letter on your keyboard. I’ll go to the first game that starts with it, and to the next if you press it again.', page: 'library', point: 'sort' },
      { title: 'Make some room', say: 'Right-click a game on this PC and choose Uninstall. I check with you first, then its store takes it away.', page: 'library', point: 'game' },
    ],
  },
  {
    version: 'v1.15',
    name: 'Colour Code',
    date: '2027-01-01',
    summary: 'Colours for your collections, headings for your library, and a closer look at your games.',
    changes: {
      new: [
        'Give a collection its own colour and a small icon. Press Edit collection to choose from 8 colours and 10 icons',
        'Split your library under headings by store, maker or collection, with the new menu beside the order. Makers with one game share a heading',
        'Rest the mouse on a game’s cover for its time, size and achievements. You can turn it off under More, then Customise',
        'Compare two games side by side: your time, when you last played, their size and your achievements. Right-click a game, or press More in the Library',
      ],
    },
    screenshot: { src: v115, caption: 'The library split by collection, with a quick look at a game, with invented games' },
    tour: [
      { title: 'Headings for your games', say: 'Press this to split your library by store, by maker or by collection. Choose No headings to put it all back together.', page: 'library', point: 'headings' },
      { title: 'A splash of colour', say: 'Open one of your collections and press Edit collection. Pick a colour and a little icon, so you can spot it straight away.', page: 'library', point: 'shelves' },
      { title: 'A closer look', say: 'Rest your mouse on a cover and I’ll tell you more about the game. To compare it with another, right-click it.', page: 'library', point: 'game' },
    ],
  },
  {
    version: 'v1.16',
    name: 'Paint Box',
    date: '2027-01-01',
    summary: 'A theme in your own colours, badges to earn, and the time of day you like to play.',
    changes: {
      new: [
        'Make a theme of your own in Settings, under Themes. Choose its five colours and see how they look first. Aether warns you if anything would be hard to read, and one button fixes it',
        'Earn badges for how you play, such as 7 days in a row or 10 different games. All 17 are on your profile, with how far you’ve got. What you’ve already played counts',
        'A game’s page shows whether you mostly play it in the morning, afternoon, evening or at night, once Aether has timed it for an hour over at least 3 plays',
        'The Store has a row of the last 12 games you looked at there. It starts with this update, and Clear empties it',
      ],
    },
    screenshot: { src: v116, caption: 'Choosing the colours of a theme, with invented games' },
    tour: [
      { title: 'Paint me a theme', say: 'Press Make a theme and pick your own colours. I’ll warn you if the words would be hard to read.', page: 'settings', settings: 'themes', point: 'own-theme' },
      { title: 'Badges!', say: 'You earn these for how you play, like a whole week in a row. Each one shows how far you’ve got.', page: 'profile', point: 'badges' },
      { title: 'Where was that game?', say: 'Open a game in the Store and it waits in a row at the top, so you can find it again. Press Clear to empty it.', page: 'store', point: 'viewed' },
    ],
  },
  {
    version: 'v1.17',
    name: 'Lucky Spin',
    date: '2027-01-01',
    summary: 'Two optional mini games at the bottom of Home, lists for what to play next and your all-time top 10, and soft menu sounds.',
    changes: {
      new: [
        'Spin the wheel puts a few of your games on a wheel and lets it choose one. It’s at the very bottom of Home, and stays closed until you press it',
        'Guess the game is a daily puzzle beside it, with a blurred cover from your own library. It gets clearer with each wrong guess, and counts your days in a row',
        'Don’t want the mini games? Press Hide beside them, and bring them back from Customise whenever you like',
        'Play next is a row on Home with up to 10 games in the order you want to play them. Right-click a game in your library to add it',
        'Put your 10 favourite games of all time in order on your profile',
        'Menu sounds makes a soft click as you move around Aether. It’s off unless you turn it on in Settings',
      ],
    },
    screenshot: { src: v117, caption: 'The wheel at the bottom of Home, with invented games' },
    tour: [
      { title: 'Fancy a little game?', say: 'Right at the bottom of Home, spin the wheel to choose what to play, or guess today’s blurred cover. Press Hide if you’d rather not have them.', page: 'home', point: 'mini-games' },
      { title: 'What’s next?', say: 'Right-click a game in your library and press Add to Play next. They wait on Home in the order you choose.', page: 'library', point: 'game' },
      { title: 'Your top 10', say: 'Press the button here to choose your favourite games of all time and put them in order.', page: 'profile', point: 'top' },
    ],
  },
  {
    version: 'v1.18',
    name: 'Dressing Room',
    date: '2027-01-01',
    summary: 'Outfits for Nimbus and things for his room, unlocked with stardust from your achievements.',
    changes: {
      new: [
        'Nimbus gets stardust for every Steam achievement you unlock: 10 for most, and up to 80 for the rarest. There’s no other way to get it, and it can’t be bought',
        'Spend it in his room on 15 outfits: hats, glasses, capes and things to wear round his neck. He wears them everywhere, even in the overlay',
        'There are 11 things for the room too, such as an arcade machine, a fish tank, wallpaper, rugs and a cloud to sleep on',
        'Achievements you already had count, so you may have some to spend straight away',
        'Once something is unlocked it stays his. If you unlock the wrong thing, press Undo',
      ],
    },
    screenshot: { src: v118, caption: 'Nimbus in a few things from his wardrobe, with invented games' },
    tour: [
      { title: 'A wardrobe of my own!', say: 'I get stardust each time you unlock an achievement. Press Spend stardust to pick an outfit for me, or something for my room.', page: 'room', point: 'stardust' },
    ],
  },
  {
    version: 'v1.19',
    name: 'Heads Up',
    date: '2027-01-01',
    summary: 'See which games need an update before you press Play.',
    changes: {
      new: [
        'A game says “Update needed” on its card when Steam or Epic has an update for it, and “Updating now” while it goes in. It shows on Home, in your Library and in What to play',
        'The game’s page explains it: when you press Play, the game is updated first, so it can take a while to start. You get a reminder when you press Play too',
        'This comes from what Steam and Epic have written on this PC, so it works Offline. They only look for updates while they’re open. GOG, Xbox and Riot games aren’t covered',
      ],
    },
    screenshot: { src: v119, caption: 'A game that needs an update, with invented games' },
    tour: [
      { title: 'No more surprise updates!', say: 'If Steam or Epic has an update for a game, its card says Update needed. Open the game to see what that means for playing it.', page: 'library', point: 'game' },
    ],
  },
  {
    version: 'v1.20',
    name: 'Small Talk',
    date: '2027-01-01',
    summary: 'A status on your profile, for whatever you’re up to.',
    changes: {
      new: [
        'Write a status on your profile, under your name, like the ones Roblox profiles used to have. Press “What are you up to?” to write one, and press it again to change it',
        'It can be up to 150 letters, and it stays until you change it. To take it away, empty the box and press Save',
        'Like the rest of your profile, it’s only on this PC. Nobody else can see it',
      ],
    },
    screenshot: { src: v120, caption: 'A status on the profile, with invented games' },
    tour: [
      { title: 'So, what are you up to?', say: 'There’s a place for a status under your name now. Press it, write anything you like, then press Save. I won’t tell anyone.', page: 'profile', point: 'status' },
    ],
  },
  {
    version: 'v1.21',
    name: 'Local Colour',
    date: '2027-01-01',
    summary: 'Each game’s page takes its colours from the game itself.',
    changes: {
      new: [
        'Open a game in your library or the Store, and its page takes on the game’s own colours. They come from its cover and wide picture, and in the Store from its screenshots too',
        'The page stays as light or dark as your theme, and Aether checks that everything is still easy to read. Games with black and white pictures keep your theme’s colours, and so does High contrast',
        'To turn it off, open Settings, then Themes and zoom, and switch off “Match each game’s colours”',
      ],
      fixed: [
        'Making your own theme while using Light or High contrast. The form didn’t understand their white, so it couldn’t check or save those colours',
      ],
    },
    screenshot: { src: v121, caption: 'A game’s page in the game’s own colours, with invented games' },
    tour: [
      { title: 'Every game in its own colours!', say: 'Open a game and its page changes to match its pictures. It works in the Store too. I think I’d be purple.', page: 'library', point: 'game' },
    ],
  },
  {
    version: 'v1.22',
    name: 'Right Click',
    date: '2027-01-01',
    summary: 'Go straight to Home, your Library or the Store from the taskbar.',
    changes: {
      new: [
        'Right-click Aether on the taskbar and choose Home, Library or Store. Aether goes straight there, whether it’s open, in the tray or closed',
        'If you’ve pinned Aether to the taskbar, the three pages are there even before you open it',
        'The icon by the clock has the same three pages when you right-click it',
      ],
    },
    screenshot: { src: v122, caption: 'Right-clicking Aether on the taskbar, in a drawing with invented games' },
    tour: [
      { title: 'There’s a quicker way in!', say: 'Right-click Aether on the taskbar at the bottom of your screen, then pick Home, Library or Store. I’ll take you straight there.' },
    ],
  },
  {
    version: 'v1.23',
    name: 'Own Words',
    date: '2027-01-01',
    summary: 'Rate and review your games, just for yourself.',
    changes: {
      new: [
        'Give any game a rating out of 10, and write what you thought of it. Open the game in your library and look for Your review. You can do one or both, and change them whenever you like',
        'Look back at everything you’ve rated or reviewed on one page. In the Library, press More, then Your reviews. They stay there even if you no longer have the game',
        'Sort your library by Your highest rated',
        'Your reviews are only in Aether, on this PC. No store sees them, and if you delete one by mistake you can press Undo',
      ],
    },
    screenshot: { src: v123, caption: 'Looking back at your reviews, with invented games' },
    tour: [
      { title: 'What did you think?', say: 'Open a game and scroll down to Your review. Give it a score out of 10, write a few words, or do both. I won’t tell the stores.', page: 'library', point: 'game' },
      { title: 'Remember this one?', say: 'Press More, then Your reviews, to look back at everything you’ve said about your games.', page: 'library', point: 'tidy-up' },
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
