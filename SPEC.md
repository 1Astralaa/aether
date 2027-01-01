# Aether specification

Aether is a private game launcher for Windows, for one person. This file says what to build. `CLAUDE.md` says how to work. The approved design is in `reference/`.

**How sure is this?** The store details below come from general knowledge and community tools, not from testing on the owner's PC. Items marked **Check** must be confirmed from current documentation or the owner's real files at the start of their stage.

## Goals

1. One library for games from Steam, Epic, GOG, Xbox and the Riot Client, plus any .exe.
2. Nothing the owner does in Aether is reported to anyone.
3. A calm, minimal interface that is quick to use.

### What Aether can't promise

- Stores still see what happens in their own apps. Starting a Steam game starts Steam, which records playtime.
- Games can go online by themselves. Aether's Offline switch only controls Aether.
- Buying loads the store's own page, with its usual cookies and payment pages, in a window that connects by itself. Only its opening is in the activity list.

The interface must be honest about this. "Who can see you play" on each game page is there for that reason.

### Not included

Cloud sync, Aether accounts, friends or chat, mod management, emulators, downloading games itself, and moving achievements between groups by hand.

## Pages

Open the concept for exact layout and wording.

### Top bar

Home, Library, Store, Wishlist and News at the left. Search, the Online/Offline switch, Changelog, a gear for Settings and the owner's profile picture at the right. The Aether name pops up and glows under the pointer. The owner asked for the gear and the glow after the concept was made. Aether opens Online unless the owner last chose Offline, which it remembers. The highlight slides to the button that was pressed.

### Getting around

Not in the concept: the owner asked for it on 31 December 2026.

- Ctrl with 1 to 5 opens Home, Library, Store, Wishlist and News. Each button's tooltip says its shortcut.
- Right-clicking Aether on the taskbar offers Home, Library and Store, above what Windows puts there. The owner asked for it on 1 January 2027. Windows keeps the list, so it works while Aether is open, in the tray or closed, once Aether has opened one time. It closes a recap, a file being added or a question about uninstalling, and goes straight to the page. If an update is installed first, Aether opens on Home.
- Esc and the mouse's back button go back one step, to the same place, from anything with a Back button and from a page of Settings to its menu.
- Settings, the Changelog and the profile have no Back button, so from those they go to the page in the menu that was open last. The five pages in the menu are the top, so there they only close choices that are open, such as Customise.
- Open choices close before the page is left. Esc stays with a field that is being typed in, and with anything in front of the page. The mouse's back button closes a game for sale and the card after a game, but not a recap or a file being added.
- `lib/moving.ts` decides which keys count, and `App.tsx` what each does.

### Icon and mascot

Not in the concept: the owner drew them and asked for them on 30 December 2026.

- The mascot is called Nimbus, which the owner chose on 30 December 2026. Nimbus is a little cat in a hood and a purple scarf. Keep him as the owner drew him, with a dark edge when he isn't on the icon, so that he shows on light themes.
- **Icon:** `assets/icon.svg`. Up to 40 pixels, the taskbar and title bar use `assets/icon-small.svg`, which is only his face. `assets/icon.ico` holds both. Windows keeps showing the logo it saved until it's told to look again, so Aether's setup has Aether do that after each update.
- **Home:** he lives on the top edge of Last played when that is the first row, and otherwise beside the greeting, where he does everything but run and look over the edge. Hiding the greeting hides him. The owner asked for the rest on 30 December 2026.
  - By day he waves the first time Home opens, then runs along the right half of the edge. After one or two runs he has a break: he sits, looks over the edge, looks around, plays with the star, dances, spins round or has a short nap. He has each of these once before any of them again. Going back to Home within 10 minutes carries on from where he was with something new, instead of the wave and the run again, because the owner asked on 31 December 2026 whether running was all he did. In the evening, from 20:00, he runs once and rests for twice as long. From 23:00 to 07:00 he sleeps. It goes by the PC's clock.
  - Resting the pointer on him gets a small reaction, never the same one twice in a row. On his feet or sitting he leans over with hearts, hides his eyes or holds up his star, and on his feet he may also spin round. Looking over the edge, he may duck behind it. Asleep, he snuggles down or has a nice dream, and stays asleep. Then he carries on, even with a run. Passing over him or scrolling does nothing, and he waits a moment before he reacts again. The owner asked for these on 30 December 2026.
  - Clicking him makes him hop. At night he only looks up. The keyboard skips him, because he does nothing useful.
  - He wears a party hat on 24 December, the day Aether began, and on 31 December and 1 January.
  - While a game is open, or with animations turned off in Windows, he is a still picture. When Aether's window is hidden, or he is scrolled out of view, he stops where he is.
  - Only transforms move, so the page scrolls as smoothly as before.
- **Downloads:** he sits on the end of the first download's bar, at the bottom of every page and on the Downloads page. The owner asked for something there on 30 December 2026. `lib/riding.ts` decides what he does.
  - While a game downloads he catches a star when at least another 1% has arrived, and otherwise waves, looks around or swings his feet. He looks around while a store gets ready, plays with the star while it installs, sits and waits in a queue, and sleeps while it's paused. A store doesn't say when a download has failed, only that it has stopped, so then he looks around.
  - A download can take hours, so he does one thing for a few seconds, then nothing is animated for 6 to 12 seconds, or 20 to 40 if it isn't moving. The same rules as on Home keep him still.
  - He stays up at night for a download, and stays above the bar, clear of the words and numbers.
  - There is only ever one of him. While a download is moving he leaves Home for it. If it's paused, queued or stopped he is on Home there, and on the bar on other pages.
- **Elsewhere:** the loading and updating screens, and a whole page with nothing to show. Not on each empty row, so that he stays a nice surprise.
- He is only there to look at, so screen readers skip him and he never covers a button.

### Nimbus shows what's new

Not in the concept: the owner asked for it on 30 December 2026.

- After every update Nimbus says hello by name first, then shows what is new. The owner asked for the hello each time, so it stays short.
- **He is the main thing to look at,** which the owner asked for later the same day: no panel that moves about with him on it. He is big, runs and jumps around the window by himself, and talks in a speech bubble beside him.
- **Something new:** Nimbus opens the page it's on, goes to what to press, points at it and says how to use it. A ring goes round it. Neither he nor his bubble covers it. Each version has one to three of these, kept in `tour` in `lib/changelog.ts`.
- **How he moves:** `lib/travel.ts` plans it. He runs along the bottom of the page, crouches, leaps as gravity would take him, and lands with a squash. He stands on top of a button near the bottom, and on a small cloud under one near the top. He starts from his place on Home if he's there, and runs off when he's done.
- **Only small changes:** a short list of what was improved and fixed.
- **Several updates at once:** all of the newest one, then the main thing from each one missed, up to 5 features, ending with the newest. Then up to 4 smaller changes, and how many more are in the Changelog.
- **When:** as Aether opens or comes to the front, but never while a game is open. It counts as seen after Skip or Done, so closing Aether halfway shows it again next time. Someone who has just installed Aether doesn't get it, because everything is new to them.
- A recap that is due waits until the next time Aether comes to the front, so the two never follow straight on.
- The page can be used meanwhile. If what Nimbus points at goes away, he jumps down out of the way. Nimbus isn't on Home at the same time.
- Next, Back and Skip are buttons, ← and → do the same while the bubble has the keyboard, and Esc skips. Screen readers read each bubble at once, though the words appear one by one. With animations turned off in Windows, or a game open, he is just there, without running.
- **Again:** Show me, beside the latest update in News and under each version in the Changelog that has a `tour`.
- Which version was last seen is kept in the settings. Copies from before v0.47 didn't keep it, so they start from v0.43.

### Loading screen

Not in the concept: the owner asked for it on 29 December 2026.

- Shows each time Aether opens, including after an update: the mascot, a bar, the A, the name and the version. The bar fills as the settings, the games and the Store's saved prices load.
- The mascot runs to the A, filling the bar behind him. When it's full he crouches, leaps and lands on the A, then the ring sweeps round and the star appears, which makes the logo. He has a small body and feet for this, which tuck away as he lands. The owner asked for it on 30 December 2026. The small update window has the same.
- Aether opens once he has landed, 1.1 seconds after everything is ready. With animations turned off in Windows he is shown still, where the bar has got to, and nothing waits for him.
- It stays for at least 0.9 seconds, so that it never just flashes. After 15 seconds Aether opens anyway, so that the owner can always reach Settings and the Update button.

### Updates

Not in the concept: the owner asked for it afterwards.

- An Update button appears in the top bar when GitHub has a newer build. Pressing it closes Aether, shows a small window with the progress, installs the update and opens Aether again.
- Aether checks when it opens and every 10 minutes while it is open, only while Online.
- GitHub allows 60 requests an hour from one connection. Pressing "Check for updates" again within 2 minutes shows the answer Aether already has. If the limit is reached, Aether says when it will check again, and doesn't ask before then.
- If an update fails, the small window says why and has a button to open Aether. An update that didn't finish is never tried again by itself.

### Width

Not in the concept: the owner asked for it on 30 December 2026.

- Every page fills the window at 100% zoom, however wide it is. A wider window fits more side by side, with larger pictures, and never leaves empty edges.
- The pages of Settings and the Changelog go into columns when there's room. In Settings each column stands on its own, so opening a list never moves the other column.
- Only a post keeps a narrower column, because long lines are hard to read. A game in the Store opens in a panel, which isn't a page.

### Home

Not in the concept: the owner asked for it afterwards. Aether opens here.

- **Greeting:** good morning, afternoon or evening, with the name on the owner's profile if there is one, and a line on what was played in the last 7 days.
- **Last played:** the game played last, with the wide picture from its page or its cover, how long the last session was and when it ended, the total time, and Play. While a game is open, that one shows instead. The owner asked for it on 29 December 2026.
  - Stores only give totals, so Aether times each game itself. Every 3 seconds, even while its window is hidden, it looks at which games are open, as under Running games. Time asleep is left out, and up to 2 minutes without a window still counts as the same session. It is all kept on this PC.
  - If Aether wasn't open when the game closed, or the store says it was played again since, the length isn't known. Then it shows when the game was last played instead, never a guess.
  - **Check** how close it is with real games, and that Steam's last played time doesn't come more than 5 minutes after the window closes.
- **From the stores:** games the owner doesn't have, with the lowest price and its store. It uses the Store's saved prices and shows when they were checked. Selecting a game opens it as the Store does.
- **From your library:** installed games, last played first, with Play.
- **New in your library:** games that joined the library in the last 30 days, newest first. The owner asked for it on 1 January 2027. Everything already there when Aether first looks at an account or a PC doesn't count, nor does a game last played over 30 days before. GOG, Xbox and Riot have no list Aether can read without installing, so their games count from when they are installed. With none there is no row, except while customising.
- **News about your games:** what the makers of the owner's games have posted, newest first, with a picture, labels such as Update and Video, the title, the game, the day and how it starts. The owner asked for it on 29 December 2026.
  - It comes from the unofficial address Steam's own news pages use, with no sign-in or key. Steam has to be asked about each game on its own, so it covers 20: installed ones first, then the ones played last. Each game shows up to 3 posts from the last 90 days, and the row up to 20.
  - Selecting one opens the whole post in Aether, which the owner asked for the same day. Aether turns Steam's way of writing it into plain parts and never uses anything in it as code. Back returns to the same place on Home. A button opens the post on Steam's site.
  - Links open in the owner's browser. The page asks for one by its number, so it can only open a secure address that is in the post. Pictures come from Steam's sites alone, because asking another site would tell it what the owner reads. The page says when some are left out.
  - A post is deleted, with its pictures, the next time Aether checks after it leaves the news. Until then it can be read Offline.
  - Steam is asked when Home opens and while it stays open, at most every 6 hours for each game. Refresh asks again. If Steam doesn't answer, Aether stops and leaves it alone for at least 10 minutes. While Offline, Home shows what is saved.
  - Posts that Steam hides from its own library, such as requests for votes, are left out.
  - A game from another store is covered once the Store has loaded a Steam copy with the same name. Aether never asks Steam just to find out. Checked on 29 December 2026: Epic told developers that they can't post news on its store. GOG gives some games a list of changes, but as one text without separate dates. Nothing was found for Xbox.
  - Videos and livestreams open in the browser, because the window is blocked from every website.
- **Pinned:** up to five games or apps, in the order they were pinned, at the top until the owner moves the row. Pin to Home is in the Library's right-click menu and on a game's page. With nothing pinned there is no row, except while customising. The owner asked for it on 1 January 2027.
- **Play next:** up to 10 games in the order the owner wants to play them, with their numbers, under Last played. The owner asked for it on 1 January 2027. Add to Play next is in the Library's right-click menu and on a game's page. Edit list moves games up and down, adds and removes them, and removing offers Undo. A game stays until it's removed, even once it has been played. With none there is no row, except while customising.
- **Mini games:** the last row on Home, which the owner asked for on 1 January 2027. They must always be optional and out of the way. Each is closed until it's pressed, Hide takes the row off Home, and Customise brings it back. Neither ever connects, opens by itself or asks to be played.
  - **Spin the wheel:** 2 to 12 games, and each has the same chance. It starts with up to 8 from Play next, or else from Favourites, installed games or ones not played yet. The owner can fill it from any of those or a collection, and add or take off any game. It offers Play for the one it stops at, and never starts it. With animation turned off in Windows it stops straight away.
  - **Guess the game:** one blurred cover a day from the owner's own library, the same all day. There are 6 guesses. Each wrong one makes it clearer, and the second, third and fourth also give a hint: its store, how much it's been played and its first letter. It counts days solved in a row. Only games with a store's cover are used, never hidden ones, and it needs at least 5. Two cards with the same name both count as right.
- **Customise:** the owner chooses which rows show and in what order, and whether the greeting does. The owner asked for it on 29 December 2026. The rows above show to begin with. Four more start hidden: Favourites, Most played, Not played yet and Your apps. While the news row is hidden, Aether doesn't ask Steam for it.
- Each row of games holds up to 10 on one line, and arrows and a scrollbar appear when they don't all fit. The mouse wheel and dragging also move a row. The page scrolls instead once a row is at its end, or when the wheel was already moving the page. An empty row says why.

### After a game

Not in the concept: the owner asked for it on 31 December 2026.

- When a game closes, a card opens in front of Home, which blurs behind it. It shows how long the game was open, from when to when, and the achievements unlocked meanwhile. If Aether is on another page, it goes to Home first.
- Nimbus stands on the game's picture and says something, which the owner asked for on 1 January 2027. He waves, dances after an achievement, or plays with his star after a marathon.
- A session of 3 hours or more is a marathon, and gets a badge beside the time. The owner asked for it like Discord's, which doesn't say how long its own are.
- Done, the cross, Esc or a click outside closes it. Open game page goes to the game. Each session's card shows until it is closed, and at most 12 hours after the game was. Only the last game to close gets one.
- It never shows while a game is open, so if a launcher closes before its game opens, the card goes away again and covers both at the end. It also waits for Nimbus, a recap, a game for sale, and while the owner is typing. The window never comes to the front by itself.
- The time is the same as for Last played on Home. A session under a minute gets no card, and neither do apps or hidden games. A game that closed while Aether wasn't open gets none either.
- Achievements come from Steam's own files on this PC, so it works Offline. The card says so if Aether can't read them, as for Epic, GOG and Xbox, and leaves them out if the game has none. It looks again every 3 seconds while it's open, because Steam can write one down late. **Check** this with a real Steam game.

### Recaps

Not in the concept: the owner asked for them on 30 December 2026, like Spotify Wrapped and Steam Replay.

- **When:** a month's recap opens 3 days before the month ends and closes after the 3rd of the next. A year's opens on 25 December and closes after 7 January. Outside those days neither can be opened from the top bar, which the owner chose so that they feel like an event.
- **Taking over:** the first time Aether is opened or brought to the front in those days, the recap fills the window. It does so once for each recap, never while a game is open, and at most once each time Aether is open. A year goes before a month. After that, a button in the top bar opens it.
- **Stages,** which the owner approved: start, total time, top 5 games, game of the month, where you played, busiest month (a year only), longest session, achievements, summary. One with nothing to say is left out. Next, Back, Skip to the end and the arrow keys move between them. Esc goes to the end, then closes.
- **Before the month ends** it says "So far" and keeps adding up. It is final once the month is over.
- **Past recaps:** under More in the Library, lists them once there is one. Each is saved as it was when it closed, so it doesn't change when a game leaves the library.
- **Left out:** any month or year that had begun before Aether first timed a game, because most of it would be missing. The first are January 2027 and the year 2027. A month with nothing played has none.
- **Time Aether missed:** Steam keeps a total for each game. When it goes up by at least 5 minutes more than Aether timed, and Steam says the game was played since the last look, the difference is added to the recap. Steam doesn't say which days, so it never counts towards days, weekdays or the longest session, and is left out if it could belong to the month before or after. Time missed at other stores can't be known. **Check** this with a real Steam game played while Aether is closed.
- **Platforms** means the store whose copy was played, going by its folder. Time in a store's own app doesn't count.
- The longest session leaves out any that Aether didn't see end.
- It never connects, and stays on this PC.

### Downloads

Not in the concept: the owner asked for it afterwards.

- **Bar:** along the bottom of every page while a store's app is downloading or updating a game. It shows the game, what is happening and how much is done. Selecting it opens the Downloads page.
- **Page:** each download with its amount, speed, time left and store, and a button that opens the store's own downloads page to pause or cancel. Back returns to the page before.
- **Finished today:** under those, each game or update that has finished since midnight, newest first, with its size, the time and its store, and the total. The owner asked for this on 1 January 2027, like Steam's own list. Open goes to the game's page. One that has been uninstalled since stays in the list.
  - It comes from the stores' own logs each time, so it includes what finished while Aether was closed, and Aether saves nothing. Steam writes "finished update" and the download's size. Epic's log goes from Installing or Updating to CanLaunch once everything has arrived. Both were checked against the owner's real logs on 1 January 2027.
  - Left out: Steam's own tools, things from the Workshop, and updates that only tidied up files. GOG, Xbox and the Riot Client aren't covered.
  - The page is also in the Library's More menu, because the bar only shows during a download.
- **Updates waiting:** a game's card says "Update needed" when its store has an update that hasn't gone in, and "Updating now" while it does. The game's page and the message after pressing Play say that the store updates it first. The owner asked for this on 1 January 2027.
  - Steam marks the game "Update Required" in its log and in its own record of the game. Checked against the owner's real log, which shows one from 16 December 2026.
  - Epic's log says what each look for updates found, with the installed and the newest version. Only looks that found nothing were in the owner's real logs. What it says when there is one comes from [notes by someone else](https://github.com/Zyhloh/Unofficial-EGL-Documentation). **Check** this when Fortnite or Rocket League next has an update.
  - Steam and Epic only look while they're open, so Aether can be behind until they have been. Aether never asks online itself.
  - Left out: Steam's own tools. Aether knows of no record of a waiting update from GOG, Xbox, the Riot Client or Epic's older launcher.
- **After pressing Install:** Aether goes to this page and shows the game as waiting until its store starts. Then Aether comes back to the front, and the store's main window closes to the tray, even if it was already open. The store keeps running there. The owner asked for this on 25 December 2026.
- Aether asks a store to install a game, and otherwise only reads. It never pauses or cancels a download. Steam and Epic's newer launcher are covered so far.
- Steam's log says when a download starts and how large the finished files are, but not how much is done. Aether compares that with how much `steam.exe` has written since, which Windows counts, and with Steam's record of finished pieces when it can be read. If Aether wasn't open when the download started, or Steam is reusing old files for an update, only the pieces are used. The owner saw the bar move during a real install on 25 December 2026. How close it is to Steam's own figure hasn't been measured.
- Epic's log says what it is doing and the download's size, but not how much is done. Aether compares the size of the game's folder with the size of the finished game. In December 2026 this came within 1% of the figure Epic noted when a download was paused. For an update, only the size is known.
- Anything Aether works out itself is called an estimate. Anything it can't know is left out.

### Library

- **Week summary:** total for the last 7 days, a bar for each day and the most played games. Selecting a bar shows that day.
- **Collections row:** All games, Favourites, the owner's collections, Apps (only once an app is added), New collection, Add a game or app.
- **One line at the top:** collections at the left, then Filter, the headings, the order and More at the right. The owner asked on 31 December 2026 for the two rows of buttons to be tidied. More holds Add a game or app, What to play, Compare two games, Your reviews, Past recaps, Tidy up and Customise.
- **Filters:** inside Filter: All, Installed or Not installed, and how much a game has been played (not played yet, under 2 hours or not in 3 months), combined with any number of stores. Each shows a live count. "Added by you" appears once a file is added. Filter says how many are on, and each is listed under the line with a cross to remove it. Clear resets them. A note says when a chosen store can only show installed games.
- **Sort:** recently played, longest since played, closest to 100%, A to Z, Z to A, most played, least played, largest first, smallest first, your highest rated. Games with nothing recorded go last. The choice is remembered. The owner asked for more orders on 31 December 2026. Closest to 100% goes by achievements, and each card then says how many are unlocked. The nearest to finished come first, then finished games, then games with no achievements or none Aether can read. The owner asked for it on 1 January 2027.
- **Headings:** none, by store, by maker or by collection, which the owner asked for on 1 January 2027. The choice is remembered, and games under each heading keep the chosen order. A game from two stores or in two collections is under both. Games in no collection come last. A maker is a game's first developer, or its first publisher if that is all Aether knows, from what is saved on this PC. Makers go from A to Z, then ones with only one game together, then games whose maker isn't known. There are no headings while choosing games for a collection or tidying up.
- **Quick look:** resting the mouse on a game's cover for just over half a second, or going to it with Tab, shows its time, when it was last played, its size and its achievements. It works for the games on every page, never takes a click, and Escape closes it. Customise can turn it off. The owner asked for it on 1 January 2027.
- **Jump to a letter:** sorted by name, a letter or number goes to the first game that starts with it, and again to the next. It does nothing in any other order or while typing. The owner asked for it on 1 January 2027.
- **Customise:** covers or a list, small, medium or large covers, and whether each game says its playtime, stores and accounts. Remembered. Not in the concept: the owner asked for it on 29 December 2026.
- **Card:** art, star, name, playtime and last played, stores, achievement count, and Play, Stop or Install.
- **Owned twice:** a game owned in two stores is one card.
- Each empty result says why and what to do next.

### What to play

Not in the concept: the owner asked for it on 30 December 2026.

- A button on Home, and More in the Library, opens it, and Back returns there. It suggests one game from the library, says why, and shows up to 5 others. "Suggest others" moves on to the next ones, and goes round again at the end.
- **Filters:** not played yet, under 2 hours or not in 3 months; installed; stores; accounts, with more than one; Favourites or a collection; and tags. A game must have every chosen tag. Each button shows how many games would fit, and can't be pressed if none would. They are kept until Aether closes.
- **Order:** games like the ones played most come first, going by the tags they share. Rare tags count for more than common ones. Installed and unplayed games go up, ones played in the last 7 days go down, and some of it is luck.
- **Reason:** only what Aether knows, or that the game was picked by chance.
- A game with no record of play is left out by the first three filters, and one with no tags is left out by any tag. The page says how many. Tags come from Steam's files on this PC and what the Store has already loaded, so a game from Epic, GOG or Xbox may have none.
- Apps are never suggested. Nothing here connects.
- How long a game takes to finish isn't a filter, because no store Aether reads says so.

### Compare two games

Not in the concept: the owner asked for it on 1 January 2027.

- Right-clicking a game, its own page, and More in the Library each open it, and Back returns there. Each side has a search of the library, and Change chooses another game.
- It shows the time played, when it was last played, the size and the achievements, with bars that start from the middle. The larger time and size fill theirs, and achievements go by their share. A game that isn't installed says about how large it would be, if its store has said.
- With more than one account, each game's time and achievements are everyone's together, as in the Library. Apps can't be compared.

### Uninstall

Not in the concept: the owner asked for it on 1 January 2027.

- Uninstall is on an installed game's page and in the right-click menu. Aether asks first, and says what the store will do. It isn't there while the game is open, or if the store gives no way to do it.
- The store or the game's own uninstaller does the removing. Aether deletes nothing, and keeps the playtime, favourites and collections.
- **Steam and Epic:** an address that opens the store's own uninstall. Epic's works only with its newer launcher. **GOG:** the uninstaller that GOG's record names, only if it is in the game's folder. **Xbox:** the app's page in Windows Settings. **Riot:** Riot Client, with its own uninstall options.
- **Check** each of these with a real game.

### Right-click menu

Not in the concept: the owner asked for it on 31 December 2026.

- Right-clicking a game or app in the Library opens a menu beside the pointer: Play, Open or Install, About this game, Compare with another, favourites, Pin to Home, Add to Play next for a game, a tick for each collection, and Hide or Show again. One the owner added also has Edit and Remove from Aether. A game installed from more than one store has a Play for each.
- Ticking a collection leaves the menu open, so that more than one can be chosen. Everything else closes it. Hiding offers Undo.
- The Menu key and Shift with F10 open it on the first item. The arrow keys, Home, End and first letters move through it, and Escape closes it and goes back to the game.
- A click outside only closes it. A right-click on another game opens that one's menu instead.

### Collections

- Create, rename, edit and delete. Deleting offers Undo and never touches the games.
- A game can be in any number of collections.
- **Colour and icon:** each can have one of 8 colours, one of 10 icons, or both, which the owner asked for on 1 January 2027. They show beside its name in the Library, its heading, the right-click menu and a game's page. With only a colour it has a dot, or a star if it's smart. The colours are `--mark-red` to `--mark-pink` in `themes.css`, and can be seen in every theme.
- Editing shows every game with an Add or Added button.
- Dragging a cover in the Library onto Favourites or a collection adds it, with Undo, which the owner asked for on 1 January 2027. The collections stay in view while dragging, and Escape cancels. Smart collections can't be dropped on. The keyboard has the right-click menu instead. Aether follows the mouse itself, because Windows' own dragging is used for adding files.
- Favourites and collections are only Aether's own, which the owner asked for on 30 December 2026. Aether never reads a store's collections, such as Steam's, and never changes them.
- Apps can be favourites and in collections too.
- They follow a game's copies at each store, so they stay if a store is disconnected and come back with it.
- A name has up to 30 letters, and each is used once.
- **Smart collections,** which the owner asked for on 31 December 2026, fill themselves. Pressing + offers Smart. Its rules are installed or not, how much it has been played, any of some stores, and all of some tags. A game has to fit every rule, and with none nothing is in it.
  - Games go in and out by themselves, so none can be added or taken out by hand. The right-click menu leaves smart ones out, and a game's page says which it's in. Apps never go in.
  - Each rule's button says how many games would fit. The panel says how many games were left out because nothing is known about them, such as ones with no tags on this PC.
  - The rules are saved, not the games. A collection is smart from the start or not at all, so games the owner chose can't be lost.

### Hidden games

Not in the concept: the owner asked for it on 30 December 2026.

- **Tidy up**, under More in the Library, puts a Hide button on every game. It can narrow them to not played yet, under 2 hours or not in 3 months, and then hide all of those at once. A game stays in view until tidying is done, so that a slip is easy to put right.
- A game's own page can hide it too. Hiding one there, or many at once, offers Undo.
- **Hidden** is a button in the collections row while anything is hidden. Each game there has Show again. A search that only finds hidden games says so.
- Left out of the Library, favourites, collections, What to play, Home's rows and news, and the rows of games on the profile. Steam isn't asked for news about them.
- Still counted in total playtime, the last 7 days, achievements, completed games, platforms and recaps, because those are a record of what was played. A hidden game that is running still gets its bar, timing and pop-ups. The Store still knows the owner has it.
- It is only Aether's own. Nothing is uninstalled, and no store's own hidden list is read or changed.
- It follows a game's copies at each store, as collections do, and the game stays in its collections.

### Joined cards

Merging by name misses a game that two stores name differently, so the owner can join the cards by hand.

- **Join duplicate** on a game's page offers cards with a similar name, and a search for any other. Joining offers Undo, and **Separate cards** takes them apart later.
- Only cards from different stores can be joined, and only a game to a game or an app to an app.
- The store that comes first gives the name and picture, as it does for copies merged by name. Playtime is added up, and "Play from" chooses the copy.
- A favourite, a collection or being hidden applies to the joined game if it applied to either card.
- The Store still knows the owner has it under each name.
- It is only Aether's own. No store is told.

### Game page

- Art, name, playtime, star, and Play, Stop or Install.
- **Play from:** which store's copy to use, when there is more than one.
- **Size** and **Who can see you play**.
- Collections, as buttons that add or remove the game.
- **Day by day:** the last 14 days, with a column for each. Only what Aether timed, whichever store's copy or account was playing. Under it, the page says what could be missing, and what Steam counted while Aether was closed if that is certain to be from those days. Apps aren't timed, so they don't have it.
- **Favourite time to play:** whether it is mostly played in the morning (5:00 to 12:00), afternoon (to 18:00), evening (to 23:00) or at night, with the time in each. Only what Aether timed, and only once that is at least an hour over 3 plays. The owner asked for it on 1 January 2027.
- **Play history:** the last 50 times the game was played, with the day, when it started and how long it was. Five show at first. Only what Aether timed, without any under a minute. If Aether didn't see the game close, it says "At least". The owner asked for it on 1 January 2027.
- **Free space,** for a game that isn't installed: how much room each drive in the PC has, beside Install, and which it won't fit on, when its size is known. Install still works, because the store has the last word and chooses the drive. Pressing Install on a card warns only if it fits on none. The owner asked for it on 1 January 2027.
- **Your review:** the owner's own rating and words (below).
- Achievements (below).
- At the top: total time, the last 14 days and last played, as the store recorded them or as Aether timed them, then achievements unlocked. Not in the concept: the owner asked for it afterwards.
- An app's page says "used" and "opened" instead of "played", and leaves out achievements if it has none.
- For added files: the path, Edit, and Remove from Aether with Undo.

### Your reviews

Not in the concept: the owner asked for it on 1 January 2027, to look back on later.

- A game's page has a rating from 1 to 10 and a review of up to 5,000 letters. Either can be left out. A rating is saved as it's pressed, and pressing it again takes it away. Apps don't have them.
- It's a number and not stars, because a star already means a favourite.
- **Your reviews,** under More in the Library, lists them all with their dates: newest, highest rated or lowest rated first. Choosing a cover opens its game.
- Sorting the Library by Your highest rated also says each game's rating on its card.
- Deleting one offers Undo. A review that is half written is kept until Aether closes, even if the owner goes to another page.
- They are only Aether's own. No store is told, no store's reviews are read, and nothing here connects.
- They follow a game's copies at each store, as favourites do. One stays after its game leaves the library, under the name it had. Hidden games' reviews stay in the list too.
- Joining two cards that both have a review keeps both. The game shows the one changed last.

### Guides

Guides that other players have written on Steam, to read in Aether. The owner asked for them on 1 January 2027.

- A game with a copy from Steam has From the community on its page, with two buttons. Guides opens the list in Aether, and Discussions on Steam opens the browser.
- The list has up to 24, best rated first, each with its picture, writer, last update, the share of votes for it and how it starts. Searching asks Steam for the closest matches. It asks for ones in English first, then in any language if there are none.
- They come from Steam's official address for community files, `IPublishedFileService/QueryFiles`, which needs the owner's own key. Writers' names come from `ISteamUser/GetPlayerSummaries`. The words of a guide come from `GetSubSectionData` and its pictures from `GetDetails`, in the same service. Valve's documents don't describe those two. **Check** all of them with the owner's key, because they could only be tested with made-up answers.
- Nothing is asked until the owner presses Guides. An answer is used for an hour and forgotten when Aether closes, as are the pictures. While Offline, the page says so.
- Anyone can write a guide, so it is read the same careful way as a post. Each link shows the site it goes to, and opens in the browser by its number. Pictures come from Steam's sites alone, and the page says when some are left out.
- Guides that are banned, private or marked as adult are left out.
- Discussions, reviews, screenshots and artwork aren't shown. Checked on 1 January 2027: Valve's documents have no way for an app to read discussions, and Aether doesn't read Steam's web pages to get round that.

### Achievements

- Total unlocked, progress bar, and All, Unlocked or Locked.
- Groups: Single-player, Co-op, Versus, and each DLC by name. Show only groups the game has, and hide the group buttons if there is just one.
- Each achievement: name, description, unlock date or progress, and the share of players who have it.
- Hidden achievements stay hidden until Reveal is pressed.
- Each store's copy keeps its own achievements.
- Added files show that they have none.

### Achievement pop-ups

Not in the concept: the owner asked for them on 27 December 2026.

- When an achievement unlocks, a small pop-up shows its picture, name, description and game in the bottom right of the screen with the game on it. It lasts 6 seconds, with a sound.
- The owner chose Tap as the sound to begin with on 28 December 2026, and asked for it to be quiet. Settings also offers Glass, Velvet and Dawn, all made for Aether, or a sound file of the owner's own. A slider sets the volume, which is 40% to begin with.
- For the owner's own sound, the page reads the file they pick and turns it into plain samples: at most 6 seconds, without silence at the start, and about as loud as the others. Aether keeps that copy in its data folder and never changes the file. If the copy goes missing, Tap plays.
- It is a window of Aether's own in front of the game. Aether never puts anything into a game. Clicks go through it and it never takes the keyboard. A game in exclusive full screen can hide it.
- Several take turns. If more than 4 unlock at once in a game, the first 3 show and the last pop-up says how many more there are.
- Aether looks at Steam's record of unlocked achievements every second, only on this PC, so it works Offline. It only shows ones from the last 10 minutes, because Steam also rewrites those files with old ones. **Check** how soon Steam writes an unlock to its file during a real game.
- Steam's own pop-up still shows unless the owner turns off notifications in Steam. Aether never changes Steam's settings.
- Epic, GOG and Xbox aren't covered. Epic and Xbox need a sign-in, which the owner decided against, and Aether doesn't read GOG Galaxy's records.
- It only works while Aether is open.

### In-game overlay

Not in the concept: the owner asked for it on 27 December 2026, like the ones Steam and Discord have.

- A shortcut opens a see-through window over the screen with the game on it. It shows the time, the game and how long it has been open, and up to 3 downloads, with buttons to go back to the game or to Aether. The shortcut, Esc or a click outside also closes it.
- It shows the song that is playing in Spotify or another program, with its picture and buttons for the song before, pause and the next song. The owner asked for this on 1 January 2027. It uses the same part of Windows as the media keys, so it needs no account and Aether makes no request for it, even Offline. It shows what is playing first, then Spotify, and stays with that program until the overlay closes. Nothing about the song is saved, and Windows is only asked while the overlay is open. **Check** this with Spotify itself.
- Nimbus stands on the top edge of it. While a song plays he wears headphones and dances, even at night. He isn't shown on a screen too short for him.
- The shortcut is Alt+O to begin with. Settings offers Alt+Home, Shift+F8 and Ctrl+Shift+O too, and says if another program already has the one chosen. While Aether is open, no other program gets those keys.
- It is a window of Aether's own. Aether never puts anything into a game, reads its memory or listens to other keys. It asks Windows which program is in front, where that program is and when it started, and compares that with the folders of installed games.
- It takes the keyboard and mouse while it's open, then gives them back. The game carries on behind it. A game in exclusive full screen may shrink to the taskbar, and Aether opens it again afterwards. **Check** this with real games, and that games with anti-cheat accept it.
- The time is from when the game's program started, so it counts pauses and time asleep. It isn't saved. It is left out if Windows won't say, such as for some games with anti-cheat, and so is the game's name.
- It stays closed while a Riot game is open, and the shortcut is given up until the game closes. Riot's anti-cheat, Vanguard, has no list of apps it allows, and nobody outside Riot can say how it treats another program's window. Aether looks every 3 seconds, and again when the shortcut is pressed. **Check** this with Valorant.
- It is made when it opens and removed when it closes, so it uses nothing while a game is running. It only works while Aether is open.

### Tray

The owner asked for it on 31 December 2026, on to begin with and with a switch in Settings.

- Closing the window hides it. Aether's icon stays by the clock, games are still timed, and pop-ups, the overlay and update checks carry on. A store's window that is open stays open.
- Clicking the icon, or starting Aether again, brings the window back as it was. Right-clicking the icon offers Open Aether, Home, Library, Store and Quit Aether.
- While hidden, the page stops moving and WebView2 is asked to use less memory.
- **Updates:** coming back from the tray counts as Aether opening. So with "Update when Aether opens" on, an update that is ready is installed first, unless a game or a store's window is open.
- With the switch off there is no icon, and closing the window closes Aether. That is also what happens if Windows can't show the icon.
- Aether doesn't start with Windows.

### Running games

Not in the concept: the owner asked for it on 28 December 2026, like Steam does.

- While a game is open, a bar along the bottom of every page shows it and how long it has been open. Selecting the bar opens the game's page. With several, it shows the last one opened and how many more there are.
  - It takes on the colours of the game's picture, and shows its last 14 days, total time and achievements, all from what is saved on this PC. The owner asked for a better bar on 31 December 2026. It is left out on the game's own page and on the profile, which already say so.
  - The owner asked for its empty middle to be used, like the download's bar. It shows how many achievements are unlocked and the next one to go for, never a hidden one. Without achievements it says when the game was started.
  - Nimbus sits at the end of what's unlocked, or in the middle without achievements, and leaves Home for it. A download that is moving has him first, and he stays in his room when the owner visits. He catches a star for each new achievement. He only moves while Aether is the window in use, so that the game gets the PC.
  - Steam adds a play to its times once the game closes, so until then the last 14 days come from Aether's own timing if that is longer.
- A green ring goes round the owner's profile picture while a game is open, but not for apps. The profile shows each game and app that is open, games first. The owner asked for both on 31 December 2026. Only the owner can see it.
- The green is `--live` in every theme. It is never used for words, and there are always words beside it or in the label for screen readers.
- Its card and its page say so too, and Play becomes Playing, which does nothing. Stop isn't built yet.
- Every 3 seconds, while Aether can be seen, it asks Windows which programs have a window open and compares where they are with the folders of installed games. So it works however the game was started, and leaves out crash reporters and other things in the background. A launcher in the game's own folder counts, as it does in Steam.
- Apps say Open on their card and page, and can still be opened again. They don't get the bar, because some stay open all day.
- The time shown is from when the game's program started, the same as in the overlay. How long each game was open is saved, for Last played on Home. A game Windows won't say anything about can't be shown. **Check** this with games that have anti-cheat.
- When a game closes, Aether scans again, so that its playtime is up to date.

### Add a game or app

- Under More in the Library, and on an empty library. Windows file picker or drag and drop on any page, for .exe files. It opens in a panel in front of Aether, which a click outside doesn't close.
- Name (suggested from the file, or its folder if the file is called something like `game.exe`), Game or App, cover, launch options. The cover is one of six built-in ones, the owner's own picture or just its name. The page draws the picture again at a cover's size and Aether keeps that copy in its data folder.
- If the file looks like an installer (such as `setup` or `install` in its name or details), suggest opening it first and adding the game it installs. Allow "Add it anyway". Aether doesn't open the installer itself.
- Shortcuts, files that aren't programs, and files on another PC are refused, with what to do instead. One that is already in the library offers its page, and one in the folder of a store's game says so.
- State that Aether doesn't scan files. If Windows needs permission to start one, Windows asks for it as usual. **Check** this with a real one: it only works without launch options.
- Apps are listed separately and don't count towards weekly playtime.
- The page never names a file. The engine keeps the one that was picked or dropped, and gives the page a number to add it by.
- **On its page:** the file, its launch options, Edit, and Remove from Aether with Undo. If the file has gone it says so, and Edit can choose where it is now. It has no achievements, and no size, because Aether can't tell which files belong to it.
- **Removing** only takes it out of Aether. Its record stays, marked as removed, so that Undo or adding the same file again brings back its time, favourites and collections.
- **Timing:** by the file's own folder, so a game that starts another program there still counts. In a folder that many programs share, such as Downloads, only the file itself counts. **Check** this with a real itch.io game.
- It keeps its own card even if a store has a game with the same name. The owner can join them, as under Joined cards. The Store and Wishlist don't count it as owned.

### Store

Called Prices in the concept.

- Steam, Epic, GOG and Xbox at the top. Choosing one or more shows only games they sell.
- Each game with its lowest price. A game on more than one store says so, such as "On 3 stores".
- Opening a game shows it in a panel in front of Aether, which moves back and blurs. It has its price at each store, a description, pictures, who made it and when it came out. The cross, Esc or a click outside closes it, and the page behind stays where it was. Aether asks the stores that aren't known to sell it whether they do. The description comes from one store and is kept for 7 days.
- Say if the owner already has the game.
- **Recently viewed:** a row of the last 12 games the owner opened from the Store, Home, the Wishlist or a maker's page, newest first, above the others. It steps aside for a search or a filter, and Clear empties it. Aether keeps the list only on this PC. While Online it asks Steam, GOG and Xbox for these games' prices along with the wishlist's. Epic can't be asked for one game's price, so a game only on Epic goes from the row once Epic stops listing it. The owner asked for it on 1 January 2027.
- A filter shows only games on more than one store. It covers the games loaded so far, and more load only when asked.
- **Price:** Under £5, Under £10 or Under £20, one at a time. It goes by the price each card shows, so by the chosen stores, and includes free games. It works with the other filters. The stores aren't asked for a price, so more games load as the owner scrolls, then only when asked once few of them fit. Not in the concept: the owner asked for it on 31 December 2026.
- **Tags,** such as Multiplayer, FPS and Roguelike. Choosing several shows games that have them all, and Aether asks the stores for more of them. Typing a tag in the search does the same, alongside games with those words in their name. A game's page shows its tags, in the Store and in the library, and pressing one shows more games with it. Not in the concept: the owner asked for it afterwards.
- Tags come only from the stores, matched to one short list. Steam and GOG give the most, Xbox gives broad types and Epic gives none. A game in the library uses what Steam has saved on this PC and what the Store has already loaded.
- Games are shown four to a row, or fewer in a narrow window.
- While Online, games and prices load by themselves, with more as the owner scrolls. Each store's list is kept for 6 hours before Aether asks again. The page shows when prices were checked.
- Buy opens the store's own page in a separate window, where the owner signs in and pays. Its title shows which site it is on, because there is no address bar. Payment and bank pages can open more windows. Aether never reads the page or fills anything in.
- Buying from Steam needs the owner's Steam account connected in Settings first, which the owner asked for on 26 December 2026. That only lets Aether see their games. They still sign in on Steam's page. The other stores have no account to connect.
- When a store's window closes, Aether asks a connected account for its games again, so that a new one shows.
- Each page can also be opened in the owner's browser, because some sign-in buttons refuse to work inside another app.

### Wishlist

Not in the concept: the owner asked for it, with price alerts, on 30 December 2026.

- A game's page in the Store has a button to add it. The Wishlist page shows each one's lowest price, the usual price if the store says it is less, its price at the other stores, and how much less it is than when it was added. Selecting a name opens it as the Store does. Removing one offers Undo.
- **Alerts:** each game says when it gets cheaper, to begin with. The owner can choose a price instead, or no alerts. An alert comes once, then again if the price drops further, or goes back up and drops again. A game the owner already has gives none.
- An alert is a pop-up like the one for achievements, with the same sound. A switch on the page turns the pop-ups off. The Wishlist button shows how many games got cheaper since the page was last open. Nothing is said while a game is being played: it waits until the game closes.
- Aether asks the stores at most every 6 hours, only while it is open and Online, or when the owner presses "Check prices". It asks Steam, GOG and Xbox about just these games, so they are followed even when they aren't in the Store's own list. A store that doesn't answer is left alone for at least 10 minutes.
- Epic can't be asked what a game costs, as under Prices. Its list of free games is checked, so an alert comes when it gives one away. The page says so.
- **Free games,** which the owner asked for on 30 December 2026. A pop-up says when Epic gives any game away, on the wishlist or not, and when it ends. The page lists what is free now, with a switch for these pop-ups. Each giveaway is said once. One the owner already has at Epic gives none, and one on the wishlist gets a single pop-up. The owner claims the game on Epic's own page: Aether never does it for them.
- Epic's list has when each giveaway starts and ends, so Aether also asks 5 minutes and 1 hour after one does. Nothing is said until Epic's list shows it has really started.
- A game no store sells any more stays on the list, and Aether keeps looking.
- It is only Aether's own. Aether never reads a store's wishlist, such as Steam's, and never changes it.
- **Check** a real alert on the owner's PC.

### Developers and publishers

Not in the concept: the owner asked for it on 28 December 2026.

- A game's page says who developed it and who published it, in the Store and in the library. Pressing a name opens a page about them, and Back returns to the game.
- That page shows the games they developed, the ones they only published, and their picture and description if Steam has them. Opening a game there works as it does in the Store.
- While Online, opening it asks Steam, GOG and Xbox for their games. Each list is asked for once until the stores' lists are loaded again. More load only when asked. While Offline it shows what is saved.
- Steam and GOG can be asked by name. Microsoft can only be searched, so some may be missing. Epic can't be asked, so only its free games can show, and only once the Store has loaded them.
- Stores write names differently. "Capcom" and "CAPCOM Co., Ltd." count as one, but a company with two different names has two pages.
- Opening a game in the library never connects. Its names come from what Steam, Epic or Windows has saved on this PC, then from the Store's saved games. Some games from GOG may show none until the Store has seen them. **Check** that Epic's record has the developer, and Xbox's the publisher, on the owner's PC.

### News

Not in the concept: the owner asked for it afterwards.

- At the top, Aether's own latest update: its number, date and what changed. Only the newest one, and it changes with every update. It comes with the app, so it works Offline. A button opens the Changelog.
- The sale on now at each store, with some of its reduced games: the price, the usual price, the percentage off and when it ends.
- The sale's name, picture, dates and number of games are only shown if the store gives them. Aether never guesses one.
- Selecting a game opens its page on the store's site in the owner's browser, and "See all" opens the store's own sale page.
- The stores are only asked when News is open. Answers are kept for 6 hours, or until every price shown has ended. Refresh asks again.
- An answer more than 2 days old isn't shown, because it says nothing about what is on now.

### Settings

The gear opens a menu with a big button for each page. The owner asked for pages on 30 December 2026, with Geometry Dash's settings as the example. The menu, a page for each group and arrows to the next one come from there. The look is Aether's own.

- The pages are Stores and games, Themes and zoom, Achievements, Menu sounds, In-game overlay, Shortcuts, Tray, Updates and Activity. Each button also says how that page is set now.
- Arrows beside the page's name go to the page before or after, and round again after the last. The left and right keys do the same, and Esc goes back to the menu.
- A button elsewhere in Aether that needs a setting opens its page, not the menu.

What is on them:

- **Activity:** each connection with time, reason and address. The newest comes first.
- **Stores:** connect or disconnect each one. Disconnecting removes its games from view and deletes its saved key and list. It uninstalls nothing. "Show installed games" brings back the ones on this PC without connecting.
- **Accounts on games:** a switch, which starts on, for whether each game says which connected account has it. It shows once an account is connected. Not in the concept: the owner asked for it on 30 December 2026.
- **Store windows:** Sign out closes them and deletes the sign-ins they saved.
- **Games on this PC:** number of games found, Scan, and anything skipped. On the Stores and games page.
- **Themes:** every theme and Match Windows, on the page itself. The owner asked where they had gone on 30 December 2026, so they are never behind another button.
- **Seasonal themes:** a switch, which starts on. On the Themes and zoom page.
- **Match each game’s colours:** a switch, which starts on. On the same page.
- **Achievements:** switches for the pop-ups and their sound, both on to begin with, a choice of sounds or a file of the owner's own, its volume, and a button that shows an example.
- **Menu sounds:** a switch, which starts off, for a soft click when something in Aether is pressed and a quieter one as the keyboard moves. The owner asked for it on 1 January 2027. The page makes the sounds itself, so there are no files.
- **In-game overlay:** a switch, which starts on, the shortcut, and a button that shows it over Aether.
- **Shortcuts:** every key and mouse shortcut in Aether, in groups, with the overlay's own keys as they are set now. It only lists them, and Change opens the overlay's page. The owner asked for it on 1 January 2027, in case they forget. The list is in `lib/shortcuts.ts`, so a new shortcut needs a line there.
- **Tray:** a switch, which starts on, for whether Aether keeps running when its window is closed.
- **Updates:** the version in use, when Aether last checked, a button to check or update, and a switch to install updates as Aether opens, which starts off. Not in the concept: the owner asked for it afterwards.
- **Zoom:** 50% to 200%, remembered. Ctrl with +, −, 0 or the mouse wheel does the same on every page. Not in the concept: the owner asked for it afterwards.

### Profile

Not in the concept: the owner asked for it on 30 December 2026.

- The owner's picture at the far right of the top bar opens it. It is only on this PC. There is no account, email or password, and nobody else can see it.
- **Name:** up to 30 letters, or none. Home's greeting uses it.
- **Status:** up to 150 letters under the name, in quotation marks, or none. The owner asked for it on 1 January 2027, like the one Roblox profiles used to have. Pressing it turns it into a box to type in. It stays until they change it, and it is only saved on this PC.
- **Picture:** the mascot to begin with. The owner can choose another of the 21 that come with Aether, or a file of their own. The page draws that again as a small square, which leaves out anything hidden in it, such as where a photo was taken. Aether keeps that copy in its data folder and never changes the file. Moving pictures stay still.
- The pictures that come with Aether must be made by people and free to include. The owner asked for ones from sites such as pfp.gg, but those don't say who owns each picture, and Aether is a public download. `src/renderer/assets/profile/SOURCES.md` says where each came from.
- **Customise:** which sections show, and in what order, as on Home. The owner asked for it on 30 December 2026. The name, status and picture always show. The button is beside Edit profile, and Reset puts everything back.
- **Last 7 days:** today and the 6 days before, with the total, a column for each day and the game played most. The owner asked for the week's playtime on 30 December 2026. It adds up what Aether timed, and what Steam counted while Aether was closed if that is certain to be from those days, as in a recap. Steam doesn't say which day, so that part is only in the total. The page says what could be missing, and if Aether began timing during the week. Apps don't count.
- **Play calendar:** a square for each day of the last year, a column for each week, as on GitHub. The owner asked for it on 1 January 2027, in green, lighter for a little play and darker for a lot: under 1 hour, 1 to 2, 2 to 4, and 4 or more. Pointing at a day, or going to it with the arrow keys, says its time and the game played most. It has only what Aether timed, so it fills up from when Aether began timing. Apps don't count. The greens are `--play-1` to `--play-4` in `themes.css`.
- **Badges:** 17 to earn, which the owner asked for on 1 January 2027: 3, 7 and 30 days in a row; 10, 25 and 50 games tried; 100, 500 and 1,000 hours; 100 hours in one game; 50 and 250 achievements; every achievement in 1 and 5 games; games from 3 stores; and an hour played before 8:00 or after midnight. Each says how to earn it and how far there is to go. Days and times of day go by what Aether timed. Once earned, a badge is kept. Aether looks when it opens, after a game's card is closed and while the profile is open, and says when there is a new one.
- **Top 10:** the owner's favourite games of all time, in their own order, which they asked for on 1 January 2027. It works as Play next does on Home, and the two lists are separate.
- **Totals:** time played, games, achievements unlocked, and games with every achievement unlocked. Apps don't count.
- **Platforms:** each store, how many games are there, and which accounts are connected. Only a connected store, or one whose own list is on this PC as Epic's is, can say everything the owner has, so the others say that they only count installed games. Games the owner added have a box of their own, once there are any.
- **Games:** favourites, most played, and those with every achievement unlocked.
- **Achievements:** the latest 6 and the rarest 6, from every connected account together. They come from what Steam has saved on this PC, so a game can be missing until Steam has shown its page. Ones with no date can't be among the latest, and ones with no known share of players can't be among the rarest.
- It never connects. **Check** how long the achievements take to add up with the owner's real library.

### Nimbus's room

Not in the concept: the owner asked for it on 31 December 2026, opened from the profile and not from the main pages.

- A wide button under the name on the profile opens it, and Back returns there.
- **Trophies:** one for each game with every achievement unlocked, however long ago, the last one finished first. Each has the game's picture on it, its name and the day it was finished. It is bigger from 20 achievements, and again from 50. Selecting one opens the game.
- Aether remembers them once the profile or the room has been opened, so a game that gets more achievements later keeps its trophy, although it no longer counts under Completed games. A trophy goes out of view with its game, if that is hidden or its store is disconnected.
- **Next:** the outline of a cup for the unfinished game with the largest share unlocked.
- **Best achievements:** up to 6 in frames on the wall. They are the rarest until the owner chooses with Choose achievements, which can search all the unlocked ones. "Put up my rarest" goes back to that. An empty wall is allowed.
- **Nimbus** lives on the floor as he does on Home, except that he has no edge to look over. At night he sleeps in his bed. There is only one of him, so he is out while a download is moving or while he shows what's new, and the page says so.
- The lower wall and floor stay at the bottom of a tall window while the shelves scroll, so that he is always in view. In a shorter one, or when the bars for a game and a download take the space, they scroll with the shelves so that they never hide the trophies. The window shows day, evening or night, going by the PC's clock.
- The gold is `--trophy` in every theme, never used for words. Everything else that comes with the room is mixed from the theme's own colours.
- Only Steam's games can have one, because Aether can't read achievements from Epic, GOG or Xbox. The page says so. It never connects.

### Stardust

Not in the concept: the owner asked for it on 1 January 2027.

- Nimbus gets stardust when the owner unlocks an achievement in a game. That is the only way to get any. It can't be bought, and nothing else in Aether may ever give it.
- An achievement gives 10, or 20 if under 50% of players have it, 40 if under 20% and 80 if under 5%. It counts once, and what it gave never goes down or away. If its store hasn't said how rare it is, it gives 10, then the rest once it has. Only Steam's count so far.
- Achievements from before this version count too. `EARLY_COUNTS` in `stardust.rs` changes that, because Aether notes which ones they were.
- It unlocks 15 outfits and 11 things for his room, for 150 to 1,500 each. Undo gives back the last one. Everything unlocked is kept.
- He wears one thing in each place: head, face, neck and cape. His room has one wallpaper, rug and bed, and any number of things along the wall. They keep their own colours in every theme, as he does.
- A hat the owner has put on him comes before a seasonal one. Headphones for music come before both.
- Aether counts when it opens, after a game's card is closed, and while the profile or his room is open, and says how much is new.

### Themes

12 themes with previews, and Match Windows, which uses one dark and one light choice and follows the Windows setting. The choice is remembered.

| Theme | Kind | bg | panel | ink | mute | line | pri | onpri |
|---|---|---|---|---|---|---|---|---|
| Dark | dark | #181818 | #292929 | #f6f6f6 | #ababab | #353535 | #f6f6f6 | #181818 |
| Black | dark | #000000 | #1c1c1c | #f6f6f6 | #a6a6a6 | #2e2e2e | #f6f6f6 | #000000 |
| First Light | dark | #1b2559 | #2b3879 | #eef2ff | #b9c4ea | #3f4d90 | #ffb27a | #1b2559 |
| Ocean | dark | #0b2530 | #173a48 | #eaf7fa | #9fc3cd | #23495a | #74d6e4 | #0b2530 |
| Forest | dark | #13231b | #21392d | #eef7f0 | #a6c2b1 | #2f4a3b | #a2dc9c | #13231b |
| Plum | dark | #26142b | #3c2344 | #faeefc | #cbacd2 | #50325a | #f2a7d8 | #26142b |
| Ember | dark | #241511 | #3b251e | #fdf1ea | #d2b0a3 | #503429 | #ff9573 | #241511 |
| High contrast | dark | #000000 | #262626 | #ffffff | #ffffff | #ffffff | #ffe600 | #000000 |
| Light | light | #ffffff | #f0f0f0 | #141414 | #626262 | #e2e2e2 | #141414 | #ffffff |
| Paper | light | #f4ecdc | #e7dcc6 | #2b2118 | #645441 | #d6c8ae | #8a3b1e | #ffffff |
| Mist | light | #ecf2f8 | #d9e5ef | #14232f | #4a5d6e | #c5d5e2 | #1f5f8f | #ffffff |
| Rose | light | #fceef0 | #f4dce0 | #34161d | #754a54 | #e8c6cc | #a32a4b | #ffffff |
| Valentine's Day | dark | #2b0f1c | #481d31 | #fff0f4 | #dcb0c0 | #632b45 | #ff8fae | #2b0f1c |
| Valentine's Day, light | light | #fff0f3 | #fbdbe2 | #3a0f1f | #7c4457 | #f0c2cd | #c21f52 | #ffffff |
| Easter | dark | #262040 | #3b3363 | #f8f5ff | #c3bbe0 | #4f457e | #b9f0c0 | #1d1a33 |
| Easter, light | light | #f5fbf0 | #e1f0da | #1f2d24 | #51645a | #cbdfc6 | #7a3f9d | #ffffff |
| Halloween | dark | #1a1024 | #33214a | #fdf0e2 | #c5b2d6 | #49325f | #ff9a3c | #1a1024 |
| Halloween, light | light | #fdf3e7 | #f6e0c6 | #2a1636 | #6a5069 | #e8cba8 | #6b2fa0 | #ffffff |
| Christmas | dark | #0f241d | #1d3b30 | #fdf6ec | #b0cbbd | #2c5142 | #ff9b8f | #2a0c0c |
| Christmas, light | light | #fbf7f2 | #efe6dc | #1c2b23 | #56645b | #ddd0c2 | #b3262e | #ffffff |
| New Year | dark | #12142e | #232750 | #f8f4e8 | #b6b9d6 | #363b6b | #f2c960 | #12142e |
| New Year, light | light | #fbf6e9 | #f1e7cd | #1f1b38 | #5d5670 | #e0d3b2 | #3d3480 | #ffffff |

`bg` is the page, `panel` is buttons and fields, `ink` is text, `mute` is secondary text, `line` is dividers, `pri` is selected buttons, charts and progress, and `onpri` is text on `pri`.

**The owner's own theme,** which they asked for on 1 January 2027. There is one, made under Themes in Settings, and it can be changed or deleted.

- They choose `bg`, `panel`, `ink`, `mute` and `pri`, starting from the theme in use. Aether works out `line` and `onpri`, and keeps its own gold and greens for a dark or a light theme.
- It is dark if its text is brighter than its background, which decides where it goes when matching Windows.
- A sample shows it before it is saved. Aether warns when text has less than 4.5 to 1 against the background or panels, or main buttons less than 3 to 1, and offers to fix it. It won't save text under 2 to 1, because the owner couldn't read their way back.
- The seasonal themes still take its place while they are on.

### A game's own colours

Not in the concept: the owner asked for them on 1 January 2027.

- A game's page in the library, its guides, and its page in the Store take their colours from the game's pictures: its cover and wide picture, and in the Store the first three screenshots too.
- The colour that fills most of them goes on the background, panels and text. A second one that stands out goes on the main buttons and charts.
- Each part stays about as light or dark as it is in the theme, so a dark theme stays dark and Black stays black. Words still have at least 4.5 to 1. If that can't be done, or the pictures are almost all grey, the page keeps the theme's colours.
- High contrast always keeps its own colours. The bars at the top and bottom of the window keep the theme's.
- The page works the colours out from pictures Aether already has. Nothing is asked for or saved.
- A switch under Themes and zoom, which starts on, turns this off.

### Seasonal themes

Not in the concept: the owner asked for them on 30 December 2026.

- Aether changes its colours and loading screen by itself, going by the PC's clock, also while it is open. A switch under Themes and zoom, which starts on, turns this off.
- **Valentine's Day:** 14 February only, with floating hearts.
- **Easter:** Good Friday to Easter Monday, worked out each year, with hopping eggs and petals.
- **Halloween:** all of October, with pumpkins, bats and a moon.
- **Christmas:** 1 to 30 December, with snow and a string of lights.
- **New Year:** 31 December and 1 January, with fireworks.
- Nimbus wears a hat for each, wherever he is: heart boppers, bunny ears, a witch's hat, a Santa hat and his party hat. On 24 December the party hat wins, because it's the day Aether began.
- Each has a dark and a light version, and the owner's own theme decides which. Their choice is never changed, so it comes back by itself. Choosing a theme meanwhile sets what comes back.
- High contrast keeps its own colours, because someone may need it to read. It still gets the loading screen.
- They aren't in the list of themes, and can't be chosen at other times.
- The loading screen takes no longer than usual. With animations turned off in Windows it is a still picture.
- The days are in `src/shared/seasons.ts` for the page and `src-tauri/core/src/themes.rs` for the window's own bar. Tests check both.

### Changelog

A list, oldest first, with a button to flip the order. It starts at v1.0, which sums up everything before it, because the owner asked for that on 1 January 2027. Everything starts closed. Opening one closes the last. Each shows its version, name, date, changes and a screenshot. Changes are listed under New, Improved and Fixed, leaving out any label with nothing under it. Small updates, such as v1.0.2, are listed under the same labels inside the version they belong to, with their number and date.

Names already used in the concept, not to be reused: First Light, Clear Sky, Soft Edges, Full Shelf, Bright Stars, Paper Trail, Open Book, Trophy Room, Open Door, True Colours, Big Screen.

Names of the versions before v1.0, which the Changelog no longer lists, not to be reused either: Solid Ground, Close Look, Market Street, Window Shopping, Double Take, Easy Glide, Steady Stream, Well Played, Shop Floor, Clear Focus, Key Ring, Short List, Town Crier, New Engine, Fresh Coat, Stay Put, Fair Measure, Kindred Games, Front Page, Front Counter, Both Shelves, Small Fanfare, Own Pace, Quick Glance, Proper Credit, Now Playing, Soft Touch, Morning Post, Reading Chair, Your Way, Folded Corner, Warm Welcome, Instant Replay, Wide Open, Name Tags, Gold Star, Price Watch, Next Up, Friendly Face, Name Tag, Good Week, Cat Nap, Lucky Dip, Spring Clean, Side Doors, Perfect Match, Guided Tour, Best Foot, Midnight Sparks, Soft Spot, Star Catcher, Fancy Dress, Happy Feet, Full House, Quick Click, After Hours, Green Light, Top Shelf, Golden Paws, Night Watch, Fair Count, Home Grown, Good Company.

## Data

Stored locally in SQLite, in the app's data folder. The first time the Rust version opens, it copies what the Electron version saved.

| Record | Holds |
|---|---|
| Game | Aether's own id, name, kind (game or app), cover |
| Copy | game, store, store id, owned, installed, path, size, launch details |
| Session | the game's id, name and copy, start, when it was last seen open, seconds, and whether Aether saw it close |
| Session day | the part of a session on each day |
| Store total | copy, each account's minutes when the store last said, and how much Aether had timed by then |
| Missed | copy, name, minutes a store counted while Aether was closed, and the times it was between |
| Recap | each past month or year, as it was when it closed |
| Imported total | copy, minutes, when it was imported |
| Collection | name, order, colour, icon, and either its copies or, for a smart one, its rules |
| Favourite | copy |
| Seen copy | copy, and when it was new, or nothing if the owner already had it |
| Seen source | each account, list or PC that Aether has looked at once |
| Hidden copy | copy |
| Pinned copy | copy |
| Listed copy | which list, Play next or the top 10, copy, and its place there |
| Review | the game's name, rating, words, when it was written and last changed, and the copies it's about |
| Stardust | copy, achievement, how much it gave, the share of players who had it then, and whether it was from before Aether counted |
| Nimbus item | what was unlocked for him, what it cost, and whether it is in use |
| Joined copy | copy, and a number that every copy of one game shares |
| Achievement | copy, store id, name, description, hidden, unlocked, progress, rarity, group, how the group was decided |
| Activity | time, reason, address, result |
| Price | game, store, amount, currency, when it was checked |
| Wish | name, lowest price when it was added, when to give an alert, and what the price has to be under for the next one |
| Wish copy | wish, store, store id, name, page, picture, usual price, when it was checked |
| Setting | key and value |
| Account | store, account id, the name it shows, encrypted key, when it was checked |
| Owned game | store, account id, store id, name, playtime and last played, as the store gave them |
| Hidden store | stores the owner disconnected |
| Own file | path, name, kind, launch options, cover, and whether it was removed |

Merging copies: match by a known shared id when there is one, otherwise by cleaned-up name. When unsure, keep them separate. The owner can join cards, as under Joined cards. Splitting copies that Aether put together by name isn't built yet.

## Stores

### Finding installed games (no internet needed)

| Store | Where to look | How to launch |
|---|---|---|
| Steam | Install path from the registry, then `steamapps/libraryfolders.vdf` and each `appmanifest_*.acf` | `steam://rungameid/<appid>` |
| Epic | From late 2026: `installations.jsonl` in `%LOCALAPPDATA%\com.epicgames.eglv2`, with names in `cache\prod\catalog-cache.json` and pictures in `images` (tall, named by MD5) and `images\heroes` (wide, named by the SHA-1 of the picture's address). Before that: `C:\ProgramData\Epic\EpicGamesLauncher\Data\Manifests\*.item` (JSON) | `com.epicgames.launcher://apps/...` |
| GOG | GOG's registry entries, and `goggame-<id>.info` in each game folder | The game's own .exe, so GOG Galaxy isn't needed |
| Xbox | Windows' list of installed packages in the registry, then `MicrosoftGame.config` and `AppxManifest.xml` in each | The Windows app id, through `shell:AppsFolder` |
| Riot | `C:\ProgramData\Riot Games`: `product_install_full_path` in each game's `Metadata\<game>.live\<game>.live.product_settings.yaml`, and the Riot Client's own path in `RiotClientInstalls.json` | `RiotClientServices.exe --launch-product=<game> --launch-patchline=live`, which opens the game's page in the Riot Client. The owner presses Play there |

The owner asked for Riot on 1 January 2027. Aether knows Valorant, League of Legends, Legends of Runeterra and 2XKO. Valorant's records, and its name in Epic's list, were checked against the owner's PC. The others are only tested with made-up files. Riot's games aren't sold, so it isn't in the Store or News. Its files have no playtime, so Aether times them itself.

Steam was checked against the owner's PC, and so were the names and pictures in Epic's newer records. GOG and Xbox have only been tested with made-up files, because the owner has no games from them installed. Older Microsoft Store games without a `MicrosoftGame.config` aren't found. **Check** GOG and Xbox when there is a real game to try. Skip things that aren't games, such as Steam tools and redistributables. For art, use pictures already on the PC first, such as Steam's local cache, then a plain cover.

### Owned games and achievements (needs Online)

| Store | Route | Risk |
|---|---|---|
| Steam | Official Web API with the owner's own key: owned games, playtime, achievements, rarity | Low |
| GOG | No official public API for this. Community-documented | Medium |
| Epic | No official public API for this. Community-documented | High |
| Xbox | Sign-in through Microsoft. Community-documented | High |

- Steam's API terms require the key to be kept private, forbid capturing the Steam password and allow up to 100,000 calls a day. **Check** the current terms: https://steamcommunity.com/dev/apiterms
- **Built in December 2026:** the owner makes a key on Steam's page in their own browser and pastes it into Settings. Aether sends it in a header, never in an address, and only to `api.steampowered.com`. The list is asked for again after 6 hours, or with Refresh.
- **More than one Steam account,** which the owner asked for on 27 December 2026. Each is one of the owner's own that has signed in to Steam on this PC, with its own key. Each game shows the name and picture of every connected account that has it, even if only one is connected, which the owner asked for on 30 December 2026. A switch in Settings turns that off, along with the Library's account buttons and "Playing as". With two or more connected, the Library can show one account's games, and playtime adds up across them. Names and pictures come from Steam's files on this PC. Steam's list of accounts also has the names they sign in with, which Aether never keeps or shows.
- When more than one connected account has a game or app, its page lets the owner choose whose progress to see: one account's playtime, last played date and achievements, or everyone's together. The owner asked for it on 27 December 2026. Together, times add up and an achievement counts if any of them has it. With one owner there is no choice.
- Until the owner chooses, the page shows the progress of the account Steam is using, or everyone's together if that account doesn't have the game or isn't connected. When Steam changes account, every game changes with it and any earlier choice is forgotten. The owner asked for it on 28 December 2026. Aether looks every 10 seconds while any account is connected, only at Steam's files on this PC.
- A game's page says under Play which account it will be played as: the one Steam is using, if it has the game. The owner asked for it on 27 December 2026. Steam marks who signed in last in `config/loginusers.vdf`, and Aether goes by that.
- Aether never switches Steam's account, because that means changing Steam's own files or settings. If Steam is using an account without the game, Aether still asks it to start or install, and says which account to switch to. It doesn't refuse, because a Steam family can share games.
- **Chosen on 24 December 2026:** no sign-in for Epic, GOG or Xbox, after the owner was told the risks. Aether shows only their installed games.
- **Changed on 31 December 2026:** Aether shows the owner's whole Epic library, still with no sign-in. Epic's newer launcher keeps the list in `cache\prod\account\<account>\library-cache.json`, and the owner confirmed that it had everything. A game added to the account was in it within 20 seconds while the launcher was open. Epic hasn't documented the file, so if it's missing or has changed, only installed games show and nothing claims to be complete. The launcher's sign-in files, and the signed part of this one, are never read. **Check** that Install opens the right game in Epic: other launchers use the same address, but it hasn't been tried with the newer launcher.
- Before using an unofficial route, tell the owner what it does, that it can break, and any risk under the store's terms. Then let them choose.
- Useful projects to learn from: Playnite and its library extensions, and Heroic Games Launcher. Follow their licences and don't copy code without checking.

Steam also keeps most of this on the PC, and Aether reads it from there first, so it needs no key and works Offline. None of these files is documented, so a Steam update could change them. Worked out from the owner's files in December 2026:

| What | Where in Steam's folder |
|---|---|
| Total time, last 14 days and last played, installed or not | `userdata/<account>/config/localconfig.vdf` |
| Every achievement, and counters for progress | `appcache/stats/UserGameStatsSchema_<appid>.bin` |
| What the owner has unlocked, and when | `appcache/stats/UserGameStats_<account>_<appid>.bin` |
| Each account's name and picture. Not from the owner's files: **check** them | `config/loginusers.vdf`, and `config/avatarcache/<steam id>.png` |
| Achievement pictures | `appcache/achievementscache/<appid>/`, each named after the SHA-1 of the name in the list |
| How big a game is before it's installed | `appcache/appinfo/appinfo_<number>.vdf`, under `depots`. **Check** this against the owner’s files, because only the part that says what an app is has been |
| Description, developers, and the share of players for some achievements | `userdata/<account>/config/librarycache/<appid>.json` |

A game's files can be missing until Steam has shown its page. The share of players is only there for some achievements, so the Web API is still needed for the rest.

### Installing

Aether hands over to the store's app to install. Steam is started with `-silent`, but it still opens its main window when it asks where to put the game, and there is no supported way round the question. So once the download starts, Aether asks that window to close, once, which is the same as pressing its X: Steam goes to the tray and carries on. It never touches the window while the question is open, and never stops Steam itself. Only Steam's games can be installed from Aether, because it is the only store that says what the owner has. For a game with no safe direct link, open the store's page for it.

### Prices

**Check** which source to use at the start of the stage. Options are a price service that offers an API key, such as IsThereAnyDeal or GG.deals, or the stores' own public pages. Confirm that the terms allow personal use and that it covers UK prices in pounds. If a store has no reliable price, say so instead of guessing.

**Chosen on 24 December 2026:** the stores' own sites, by the unofficial addresses their pages use, with no sign-in or key. The owner was told that they can break and that Steam, GOG and Epic have broad rules against automated tools. The owner then asked for games to load by themselves instead of after pressing a button. Steam, GOG and Xbox give a list and search. Epic only gives its free games list, because its catalogue blocks programs and Aether must not get round that. Steam games marked as adults-only are left out, as Steam does for anyone signed out.

### Sales

**Checked on 24 December 2026.** News uses the same kind of unofficial addresses as Prices, on sites Aether already used, with no sign-in or key.

| Store | What it gives | What it doesn't |
|---|---|---|
| Steam | Reduced games by popularity, how many there are, and when each price ends. Its front page names a big sale and has a picture for it | |
| Epic | The "Featured Discounts" on its front page, with end dates. Its free games list names a sale while it has mystery games | How many games are reduced. Its catalogue still blocks programs, and Aether doesn't try to get round that |
| GOG | Reduced games by popularity, and how many there are | The sale's name and when prices end |
| Xbox | Reduced games among its 75 most popular PC games, with end dates | The sale's name, and a full list of reduced games |

## Playtime

- Aether times a game from start to finish while Aether is running, including games started elsewhere.
- Match running programs to a copy by the game's install folder. Launchers, updaters and crash reporters don't count.
- Save progress regularly, so a crash or shutdown loses little. Ignore time while the PC is asleep.
- Aether keeps running in the tray to track. See Tray.
- Steam can give a past total, but not a day-by-day history. Import it as a single total and never invent daily bars from it. Don't count the same time twice.
- **Each copy's total comes from one place:** the store's own if it gives one, as Steam does, or else what Aether timed. Steam's total already has the time Aether timed in it, so the two are never added for one copy. A game owned in two stores adds its copies up.
- A total that is only Aether's own says "Timed by Aether" and since when, because there may have been more. What to play never calls such a game "Under 2 hours".
- Epic keeps a total for some games on the PC, but nobody has confirmed whether it is in seconds or minutes, so it isn't used.

## Grouping achievements

Work through these in order, all on the PC:

1. Use the developer's own achievement sets if they can be read. **Check** whether Steam makes them available.
2. Use the features listed for the game. Never show a group the game has no feature for.
   - Single-player only: everything is Single-player.
   - Online PvP only: everything is Versus.
   - Several: go to step 3.
3. Look for clues in the name and description.
   - Co-op: "with a friend", "as a team", "revive a teammate"
   - Versus: "ranked", "win a match", "against another player"
   - DLC: the DLC's name
4. If there's no clear clue, leave it ungrouped. It still appears under All.

Record how each group was decided, so rules can improve later. Don't use genre.

## Stages

Each stage ends with something the owner can open and test. The prompts are in `PROMPTS.md`.

| Stage | Version | Builds | Done when |
|---|---|---|---|
| 1. Foundation | v0.1 | Window, top bar, empty pages, themes, database, network gate, Changelog page | Aether opens, all 12 themes work and are remembered, and nothing can connect while Offline |
| 2. Steam library | v0.2 | Find installed Steam games, show them, launch them | The owner's real Steam games appear and start |
| 3. Playtime | v0.3 | Session timing, week summary, game page chart, tray | A real session is timed correctly, even if started from Steam |
| 4. More stores | v0.4 | Installed Epic, GOG and Xbox games, merged copies | Each store the owner uses shows the right games, and they start |
| 5. Organising | v0.5 | Filters, sort, search, favourites, collections | Everything in the concept's library works on real games |
| 6. Your own files | v0.6 | Add any .exe as a game or app | An itch.io game can be added, played, timed, edited and removed |
| 7. Steam account | v0.7 | Online switch, activity list, owned games, past playtime, achievements and groups | Steam games not installed appear, and achievements match Steam |
| 8. Other accounts | v0.8 | GOG, Epic and Xbox accounts, one at a time, only if the owner agrees | Each chosen store syncs, or is clearly marked as not available |
| 9. Prices | v0.9 | Price comparison and the store window | Prices match the stores, and Buy opens the right page |
| 10. Finish | v1.0 | Installer, accessibility and speed checks, privacy test, tidy-up | Every page matches the concept, and a full offline session makes no connections |

Every stage was finished by v1.0. These parts of the plan aren't in it, and the owner hasn't asked for them since:

- Achievement groups, as described above
- Stopping a game from Aether, which could lose unsaved progress
- Separating two games that Aether itself wrongly put on one card
- GOG, Epic and Xbox accounts, which the owner chose not to have

GOG and Xbox were only tested with made-up files, because the owner had no games from them. The old Electron version is still in the repository until the owner says to remove it.
