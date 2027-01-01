# Changelog

## v0.1: Solid Ground

24 Dec 2026

The first version of Aether, with every main page in place.

### New

- A home page with a greeting and the games you played last
- Your installed Steam games in one library, with search, sorting and Play
- A Store page for Steam, Epic, GOG and Xbox, ready for prices later
- 12 themes, or Match Windows, remembered after closing
- An Offline switch that blocks every connection, and a list of any that Aether makes
- This changelog

![The Themes page](src/renderer/assets/changelog/v0.1.png)

## v0.2: Close Look

24 Dec 2026

Aether has its own icon, and you can make everything bigger or smaller.

### New

- An icon for Aether: the letter A with the sun rising inside it
- Zoom from 50% to 200% in Settings, remembered after closing
- Ctrl with +, − or the mouse wheel zooms from any page, and Ctrl with 0 resets it

![Settings at 125%](src/renderer/assets/changelog/v0.2.png)

## v0.3: Market Street

24 Dec 2026

The Store page now shows real games from the stores.

### New

- Real games and UK prices from Steam, Epic, GOG and Xbox, in Aether’s own Store page
- Search the stores by name, and see one game’s price at each store that sells it
- Buy opens the store’s own page in your browser
- Aether only connects when you ask it to check, and lists every connection in Settings

![The Store page](src/renderer/assets/changelog/v0.3.png)

## v0.4: Window Shopping

24 Dec 2026

The Store fills itself with games, and Aether starts Online.

### New

- Games and prices fill the Store by themselves, with more as you scroll

### Improved

- Xbox games now have a full list, as Steam and GOG do
- Four games to a row, with bigger pictures
- Search the stores just by typing a name
- Aether starts Online, and stays Offline if you choose that
- The menu buttons light up softly as you move over them

![The Store page, before any games have loaded](src/renderer/assets/changelog/v0.4.png)

## v0.5: Double Take

24 Dec 2026

You can see which games are on more than one store, and scroll the rows on Home with a scrollbar.

### New

- A filter for games on more than one store
- A scrollbar under each row on Home, as well as the arrows

### Fixed

- Better matching, so “Standard Edition” no longer keeps the same game apart

![The new filter on the Store page](src/renderer/assets/changelog/v0.5.png)

## v0.6: Easy Glide

24 Dec 2026

The menu and the rows on Home move more smoothly.

### Improved

- The highlight slides between the menu buttons when you change page
- Scroll the rows on Home with the mouse wheel, or by dragging them

![The highlight on its way from Home to Store](src/renderer/assets/changelog/v0.6.png)

## v0.7: Steady Stream

24 Dec 2026

Games that Steam is downloading show at the bottom of Aether.

### New

- A bar along the bottom of every page while Steam downloads or updates a game
- A Downloads page with the amount done, speed and time left, opened by clicking the bar
- A button that opens Steam’s own downloads, to pause or cancel
- A message when a game is ready to play

![The Downloads page, with invented games](src/renderer/assets/changelog/v0.7.png)

## v0.8: Well Played

24 Dec 2026

Game and app pages now show your playtime and achievements from Steam.

### New

- Total time, the last 14 days and when you last played, as Steam has recorded them
- Achievements with their pictures, unlock dates, progress and how many players have them
- The latest you unlocked and the closest to unlocking come first, with all of them a click away
- Hidden achievements stay hidden until you press Reveal
- Apps have their own version of the page, without empty achievements
- All of it is read from files Steam keeps on this PC, so it works Offline and needs no sign-in

![A game page, with an invented game](src/renderer/assets/changelog/v0.8.png)

## v0.9: Shop Floor

24 Dec 2026

Every game in the Store has its own page.

### New

- A page for each game in the Store, with its description, pictures and price at every store
- Games on more than one store now say so, in the Store and on Home
- Opening a game checks the other stores for it, so you can compare every price

![A game’s page, with invented games](src/renderer/assets/changelog/v0.9.png)

## v0.10: Clear Focus

24 Dec 2026

Opening a game in the Store brings it to the front.

### Improved

- Games in the Store and on Home open in a large panel, with Aether pushed back and blurred behind it
- Close it with the cross, Esc or a click outside, and you are back where you were

![A game open in front of Aether, with invented games](src/renderer/assets/changelog/v0.10.png)

## v0.11: Key Ring

24 Dec 2026

Your library can show every Steam game you own, and games installed from Epic, GOG and Xbox.

### New

- Connect Steam with a free key, and games you own but haven’t installed join your library, with Install
- Aether encrypts the key on this PC, and Disconnect deletes it and hides Steam’s games
- Games installed from Epic, GOG and Xbox appear without signing in to anything
- A game installed from two stores is one card, and its page lets you pick which copy to play
- Filters in the library for installed and not installed games

![The library, with invented games](src/renderer/assets/changelog/v0.11.png)

## v0.12: Short List

24 Dec 2026

You can filter your library by the store each game is from.

### New

- Filters for Steam, Epic, GOG and Xbox in the library, and you can choose more than one
- Store filters work together with Installed, Not installed and search, and each shows a live count
- Clear turns every filter off at once
- A note when a store can only show the games installed on this PC

![The library showing Epic and GOG games, with invented games](src/renderer/assets/changelog/v0.12.png)

## v0.13: Town Crier

24 Dec 2026

A News page shows which sales are on at the stores.

### New

- A News page between Store and Settings, showing the sales on now at Steam, Epic, GOG and Xbox
- Each store shows some of its reduced games, with the old price, the new one and when it ends
- Steam’s big sales appear with their own name and picture
- Select a game, or See all, to open the store’s page in your browser
- If a store doesn’t share a sale’s name or end date, Aether leaves it out instead of guessing

![The News page, with invented games and sales](src/renderer/assets/changelog/v0.13.png)

## v0.14: New Engine

25 Dec 2026

Aether is now a proper Windows app, rebuilt in Rust, with its own installer.

### New

- A setup program that adds Aether to the Start menu and to Installed apps, without needing an administrator

### Improved

- Aether’s engine is now written in Rust, and the pages look the same
- Your theme, zoom, saved prices and Steam connection come over from the older version by themselves
- A real Windows title bar in your theme’s colour, and the window opens where you left it

### Fixed

- Right-clicking or dragging no longer brings up things meant for a web browser

![The library in v0.14, with invented games](src/renderer/assets/changelog/v0.14.png)

### v0.14.1

25 Dec 2026

- Fixed: Aether’s window opens again. In v0.14 it didn’t appear on some PCs.

## v0.15: Fresh Coat

25 Dec 2026

Aether can update itself.

### New

- When a change is merged on GitHub, GitHub builds the new version by itself, and an Update button appears in Aether
- Pressing Update closes Aether, shows a small window while it downloads and installs, then opens Aether again
- An Updates section in Settings, with a switch to install updates as Aether opens
- Aether asks GitHub about once an hour, only while Online, and lists each time under Activity
- Each download is checked against what GitHub published before Aether runs it

![The small window shown while Aether updates](src/renderer/assets/changelog/v0.15.png)

## v0.16: Stay Put

25 Dec 2026

Install a game without leaving Aether for its store.

### New

- Pressing Install takes you to Aether’s Downloads page, and Steam’s main window stays closed if it wasn’t already open
- Steam still asks where to put the game. Once you press Install there, Aether comes back to the front and shows the progress

### Improved

- The Downloads page and the bar now follow Epic’s downloads and updates too
- For Epic, Aether works out the amount, speed and time left from the game’s folder, and says they are estimates
- For an Epic update, Aether shows only the download size, because Epic doesn’t say how much is done

![The Downloads page after pressing Install, with invented games](src/renderer/assets/changelog/v0.16.png)

## v0.17: Fair Measure

25 Dec 2026

See how big a game is before you install it.

### New

- A game you haven’t installed now shows about how much space it needs, and how big the download is
- The sizes come from records Steam already keeps on your PC, so they work Offline and Aether asks nobody
- Only the parts for Windows and English are counted, and extras sold separately are left out
- If Steam hasn’t saved a game’s size yet, Aether says so instead of guessing

![The page of a game that isn’t installed, with an invented game](src/renderer/assets/changelog/v0.17.png)

### v0.17.2

25 Dec 2026

- Fixed: Aether follows Steam’s downloads from the start, and puts Steam’s window away once one begins.

## v0.18: Kindred Games

25 Dec 2026

Find games in the Store by what kind they are.

### New

- A Tags button on the Store page, with 56 to choose from, such as Multiplayer, FPS, Roguelike and Cosy
- Choose several to see only games that have them all, and Aether asks the stores for more as you scroll
- Typing a tag in the Store’s search works too, such as “co-op roguelike”
- Each game’s page shows its tags, and pressing one shows more games like it
- The tags come from the stores. Steam and GOG give the most, Xbox gives broad types and Epic gives none

![Choosing Roguelike on the Store page, with invented games](src/renderer/assets/changelog/v0.18.png)

### v0.18.1

25 Dec 2026

- Fixed: Steam goes to the tray once a download starts, even if it was already open.

### v0.18.2

25 Dec 2026

- Improved: Games and buttons pop up a little under the pointer.

## v0.19: Front Page

25 Dec 2026

News now shows what changed in Aether’s latest update.

### New

- Aether’s newest update is at the top of the News page, with its number, date and what changed
- It changes by itself each time Aether updates, and only the newest one shows
- It comes with Aether, so it works Offline

### Improved

- Small updates, such as v0.18.2, are now listed in the Changelog too

![The News page showing an earlier update, with invented sales](src/renderer/assets/changelog/v0.19.png)

### v0.19.2

25 Dec 2026

- Fixed: Pressing “Check for updates” many times no longer stops the checks from working. If GitHub asks Aether to wait, Settings says when it will check again.

### v0.19.3

25 Dec 2026

- Improved: Settings is now a gear to the right of Changelog, and the Aether name pops up and glows under the pointer.

## v0.20: Front Counter

26 Dec 2026

Buy games without leaving Aether.

### New

- Buy opens the store’s own page in a separate window, where you sign in and pay as you would on its website
- Buying from Steam needs your Steam account connected in Settings, and what you buy then shows in your library once you close the window
- The window’s title always shows which site you’re on, and Aether can’t see what you type
- Each store’s window is kept apart from Aether and the other stores, and closes when you go Offline
- Settings has a button that signs you out of every store window
- You can still open any store’s page in your browser instead

![A game’s prices in the Store, with an invented game](src/renderer/assets/changelog/v0.20.png)

## v0.21: Both Shelves

27 Dec 2026

All your Steam accounts in one library.

### New

- Connect more than one Steam account in Settings, each with its own name and picture
- With two or more connected, each game shows which accounts have it
- Buttons in the Library show only the games on one account
- Playtime adds up across your accounts
- If Steam is using an account without the game, Aether says which one to switch to
- You can disconnect one account and keep the other

![The Library with two invented Steam accounts](src/renderer/assets/changelog/v0.21.png)

### v0.21.1

27 Dec 2026

- Improved: The Changelog and News now label each change as New, Improved or Fixed.

### v0.21.2

27 Dec 2026

- Fixed: The progress of a Steam download no longer goes blank when Aether updates or closes in the middle of it.

## v0.22: Small Fanfare

27 Dec 2026

See and hear each achievement as you unlock it.

### New

- A pop-up in the bottom right of the screen when you unlock a Steam achievement, with its name, picture and game
- A chime made for Aether plays with it
- Settings can turn off the pop-ups, or just the sound, and show you an example
- It stays out of the way: clicks go through it to your game, and several at once take turns
- It reads Steam’s files on this PC, so it works Offline

![An achievement pop-up, shown over Aether with an invented game](src/renderer/assets/changelog/v0.22.png)

## v0.23: Own Pace

27 Dec 2026

Choose which account’s progress to see.

### New

- A game or app that more than one of your Steam accounts has now lets you choose whose progress to see, on its own page
- Choose one account for its own playtime, last played date and achievements, or see every account together
- Together, an achievement counts as unlocked if any of your accounts has it
- Aether keeps your choice from one game to the next until you close it

![A game’s page with one of two invented Steam accounts chosen](src/renderer/assets/changelog/v0.23.png)

### v0.23.1

27 Dec 2026

- Improved: If Windows Security or another antivirus blocks an update, Aether now says so instead of telling you to try again.

### v0.23.2

27 Dec 2026

- New: A game’s page now says which of your Steam accounts you’ll be playing as, under Play. Aether is also better at telling when you’ve switched account in Steam.

## v0.24: Quick Glance

27 Dec 2026

See the time, your playtime and your downloads over a game.

### New

- Press Alt+O in a game to see the time, how long you’ve been playing and your downloads, without leaving the game
- A button in it takes you to Aether, and another takes you back to the game. The same shortcut or Esc closes it too
- Settings can turn it off, change the shortcut or show you what it looks like, and says if another program already uses the shortcut
- It is a see-through window in front of the game. Aether never puts anything into the game itself
- It works with games from your library while Aether is open. A game in exclusive full screen may shrink to the taskbar while it shows

![The overlay, shown over Aether with an invented game](src/renderer/assets/changelog/v0.24.png)

### v0.24.1

28 Dec 2026

- Improved: Games that several of your Steam accounts have now show the progress of the account Steam is using. Switch account in Steam and they all change with it. You can still choose another account, or all of them, on a game’s page.

## v0.25: Proper Credit

28 Dec 2026

See who made a game, and what else they made.

### New

- A game’s page now says who developed it and who published it, in the Store and in your library
- Press a name to see more of their games, with prices, and which ones you own
- If Steam has a picture and description of them, those show too
- Games you have already seen from them stay there while Aether is Offline

![A developer’s page, with invented games](src/renderer/assets/changelog/v0.25.png)

## v0.26: Now Playing

28 Dec 2026

See which game you’re playing, anywhere in Aether.

### New

- While a game is running, a bar at the bottom of every page shows it and how long you’ve been playing
- Press the bar to go to the game’s page
- The game’s card and page say so too, and Play becomes Playing until you close it
- It works however you started the game: from Aether, its store or a shortcut
- It only looks at which programs are open on this PC, so it works Offline and tells no one

![A running game’s card and bar in the library, with invented games](src/renderer/assets/changelog/v0.26.png)

## v0.27: Soft Touch

28 Dec 2026

Choose the sound an achievement makes and how loud it is, or use your own.

### New

- Settings has four sounds for achievement pop-ups: Tap, Glass, Velvet and Dawn. Choose one to hear it
- You can use a sound file of your own. Aether keeps its own copy, and makes it about as loud as the others
- A slider changes how loud the sound is

### Improved

- The sound to begin with is now Tap, which is shorter, softer and quieter than the old one

![Choosing a sound in Settings](src/renderer/assets/changelog/v0.27.png)

## v0.28: Morning Post

29 Dec 2026

See what’s new with the games in your library, on Home.

### New

- Home has a new row, News about your games, with update notes, videos and other posts from the people who make them
- It covers up to 20 games: the ones you have installed, then the ones you played last
- Labels say which posts are updates and which have a video. Choosing one opens it on Steam’s site in your browser
- A game from another store is covered too, once Aether has seen it on Steam. Epic, GOG and Xbox don’t have news like this that Aether can use
- It checks every 6 hours at most, only while Online, and each check is in your activity list

![News about your games on Home, with invented games and posts](src/renderer/assets/changelog/v0.28.png)

### v0.28.1

29 Dec 2026

- Fixed: Updating could now and then open the old version again, if Windows was slow to let go of it. The setup now waits for it.

## v0.29: Reading Chair

29 Dec 2026

Read news about your games without leaving Aether.

### New

- Choosing a post on Home opens the whole thing in Aether, with its pictures, lists and links
- Videos and livestreams still open in your browser, because Aether’s window is blocked from every website. So do links, and each one says where it goes
- Posts are saved on this PC, so you can read them while Offline. Once a post leaves the news, Aether deletes it and its pictures

### Improved

- News about your games now keeps itself up to date while Aether is left open on Home

![Reading a post in Aether, with an invented game and post](src/renderer/assets/changelog/v0.29.png)

## v0.30: Your Way

29 Dec 2026

Arrange Home and the Library the way you like them.

### New

- Customise, at the top right of Home, chooses which rows show and in what order. The greeting can be hidden too
- Home has three more rows to choose from: Most played, Not played yet and Your apps
- Customise in the Library shows your games as covers or as a list, with small, medium or large covers
- You can also choose whether each game says its playtime, its stores and whose account it’s on
- The Library can be sorted by most played

### Improved

- The Library now remembers how you sorted it after Aether closes
- While News about your games is hidden, Aether doesn’t ask Steam for it

![Choosing what Home shows, with invented games](src/renderer/assets/changelog/v0.30.png)

## v0.31: Folded Corner

29 Dec 2026

Home shows the game you played last, with its banner and how long you played.

### New

- Home starts with the game you played last: its banner from the game page, how long you played it, when you stopped and your total time, with Play beside it. A game without a banner uses its cover
- While a game is open, it shows there instead, with how long you’ve been playing
- Aether now times each game while it’s open, because stores only give totals. It leaves out time your PC was asleep, and the times stay on this PC
- If Aether wasn’t open for the whole session, Home shows the day you last played and your total time instead
- Customise can move or hide it, like the other rows

### Improved

- Games from stores that don’t say when you last played, such as Epic, now have a day once Aether has seen you play them

![The game played last at the top of Home, with invented games](src/renderer/assets/changelog/v0.31.png)

## v0.32: Warm Welcome

29 Dec 2026

Aether opens with a loading screen, instead of an empty window.

### New

- Each time Aether opens, including after an update, a loading screen shows its icon, its version and a bar
- The bar fills as your settings, your games and the Store’s saved prices load, with a soft light moving along it. It stays still if Windows is set to show fewer animations
- It shows for about a second, or longer if your games take longer to load. After 15 seconds Aether opens anyway, so you can always reach Settings

### Improved

- If the Store’s saved prices can’t be read, Aether still shows your library

![The loading screen](src/renderer/assets/changelog/v0.32.png)

## v0.33: Instant Replay

30 Dec 2026

A recap of your games each month and each year, that you go through in stages.

### New

- At the end of each month, Aether fills its window with a recap you go through in stages: total time, top 5 games, game of the month, time on each platform, longest session and achievements
- It opens 3 days before the month ends and stays until the 3rd. It fills the window once, never during a game, and a button in the top bar opens it again. The first is on 29 January 2027
- A recap of the whole year from 25 December to 7 January, with your busiest month too. The first is in December 2027
- Past recaps are in your Library, kept as they were. Everything stays on this PC
- If you play a Steam game while Aether is closed, its recap adds the time Steam counted

### Improved

- Aether now notes which store’s copy of a game you played, and splits a session that goes past midnight between the two days

![A stage of a monthly recap, with invented games](src/renderer/assets/changelog/v0.33.png)

## v0.34: Wide Open

30 Dec 2026

Aether fills the whole window at 100% zoom, however wide your screen is.

### Improved

- Every page now reaches both edges of the window. Before, they stopped at 1,440 pixels wide or less, which left empty space at the sides on a large screen
- A wide window fits more games side by side on Home, in the Library, in the Store and in News, with larger pictures. A row of five or more always fills the width
- Settings and the Changelog sit in columns when there’s room, and an open version shows its picture beside its words
- Pictures at the top of a game’s page and for Last played are taller in a large window, and recaps are larger
- A post still has a narrower column of words, because very long lines are hard to read

![Home in a wide window, with invented games](src/renderer/assets/changelog/v0.34.png)

### v0.34.1

30 Dec 2026

- Improved: Short messages at the bottom of the window, such as “Your games are up to date”, now go away by themselves after 12 seconds. They stay while your pointer is on them.

## v0.35: Name Tags

30 Dec 2026

See which account owns each game, even with only one connected.

### New

- “Accounts on games” in Settings, under Stores, turns this off

### Improved

- Each game says which of your Steam accounts has it, by name and picture, even if you’ve only connected one. Before, you needed two
- Under Play, a game’s page says which account you’ll be playing as with one connected too

![The Library with one invented Steam account connected](src/renderer/assets/changelog/v0.35.png)

## v0.36: Gold Star

30 Dec 2026

Star your favourite games and put any game into collections of your own.

### New

- Press the star on any game to make it a favourite. Favourites has its own button in the Library
- Make your own collections, such as “Play with friends”, and choose the games in each. A game can be in as many as you like
- Rename or delete a collection at any time. Deleting one never touches its games, and Undo puts it back
- A game’s page has its star and its collections too
- Home can show a row of your favourites. Turn it on under Customise
- Favourites and collections stay in Aether. It never reads or changes the ones in Steam or any other store

![A collection in the Library, with invented games](src/renderer/assets/changelog/v0.36.png)

### v0.36.1

30 Dec 2026

- Fixed: Settings has no large gaps between its sections in a wide window, and its columns stay put when you open a list. In Activity, each line’s words start at the same place, and long addresses no longer squeeze them.

## v0.37: Price Watch

30 Dec 2026

Keep a list of games you want, and hear when one gets cheaper.

### New

- A Wishlist page, from the new button at the top. Open a game in the Store and press “Add to wishlist”
- Choose when to hear about each game: each time it gets cheaper, or once it’s at your price or less
- A pop-up says when that happens, but never while you’re playing. The Wishlist button also shows how many games got cheaper since you last looked
- Each game shows its price at Steam, GOG and Xbox, how much is off, and how much less it is than when you added it
- Aether checks these prices every 6 hours while it’s open and Online, or when you press “Check prices”
- Epic doesn’t share the prices of games it sells, so you’ll only hear from Epic when it gives a game away
- Your wishlist stays in Aether. It never reads or changes the ones in Steam or any other store

![The Wishlist page, with invented games and prices](src/renderer/assets/changelog/v0.37.png)

### v0.37.1

30 Dec 2026

- Improved: Pages scroll more smoothly, most of all a big Library. Pictures no longer pop up as they pass under your pointer, only the cards that change are drawn again, and the Store loads more games sooner in a tall window.

## v0.38: Next Up

30 Dec 2026

Aether can suggest what to play next, from the games you already have.

### New

- A What to play page. Open it from the button on Home or in the Library
- It suggests one game and says why, such as being like one you’ve played a lot. Up to five more are underneath, and “Suggest others” gives you different ones
- Choose what you feel like: games you haven’t played yet, have played for under 2 hours or haven’t played in 3 months, installed ones, a store, an account, your favourites or a collection
- Choose tags too, such as Co-op or Roguelike. Each button shows how many of your games would fit
- It all happens on your PC, so it works Offline and nobody is told what you’re looking for

![What to play, with invented games](src/renderer/assets/changelog/v0.38.png)

## v0.39: Friendly Face

30 Dec 2026

Aether has a mascot, a little hooded cat, and a new icon with him on it.

### New

- A mascot. On Home he looks over the top of the game you played last, or sits beside the greeting when that isn’t at the top. Turning off the greeting under Customise hides him too
- He keeps you company on pages with nothing to show, such as an empty wishlist or a search that finds nothing

### Improved

- A new icon for Aether, in the taskbar, the Start menu, the title bar and the setup. At small sizes it shows only his face, so you can still make him out
- The loading and updating screens show him holding on to the A

![Home, with the mascot and invented games](src/renderer/assets/changelog/v0.39.png)

### v0.39.1

30 Dec 2026

- Fixed: Updating no longer sometimes reopens the old version. If something is using Aether’s program, the update now waits up to 15 seconds for it and moves the old one out of the way first.

### v0.39.2

30 Dec 2026

- Improved: While Aether opens or updates, the mascot runs along filling the bar, then leaps onto the A. The ring sweeps round and the star appears as he lands. Aether waits for him to land, so opening takes a little longer.

## v0.40: Name Tag

30 Dec 2026

You have a profile, with a name, a picture, and everything you’ve played in one place.

### New

- A Profile page. Open it from your picture at the top right
- Give yourself a name, and Home greets you with it. There’s no email, password or account
- Choose a picture of your own, or one of 21 that come with Aether: characters drawn by an artist, famous paintings and museum pieces, and the mascot. None are AI-generated
- See your total playtime, how many games you have on each platform, and which platforms and accounts are connected
- See how many achievements you’ve unlocked, your latest and rarest ones, and the games where you have them all
- Your favourites and most played games are there too
- It all stays on this PC, and nobody else can see it

![A profile, with invented games and accounts](src/renderer/assets/changelog/v0.40.png)

## v0.41: Good Week

30 Dec 2026

Arrange your profile the way you like, and see how much you’ve played this week.

### New

- Customise, at the top right of your profile, chooses which sections show and in what order. Your name and picture always stay at the top
- See how long you’ve played in the last 7 days, with a column for each day and the game you played most
- The last 7 days count what Aether timed while it was open, and what Steam counted while it was closed. The page says if anything could be missing

### Fixed

- The top bar stays on one line in a smaller window when a recap’s button is showing

![Customising a profile, with invented games](src/renderer/assets/changelog/v0.41.png)

## v0.42: Cat Nap

30 Dec 2026

The mascot now has a life of his own on Home. He runs about by day and sleeps at night.

### New

- By day the mascot waves hello, runs along the top of the game you played last, and stops for breaks. He sits down, looks over the edge, looks around or plays with his star
- He takes it easier from 8 in the evening, and sleeps from 11 at night until 7 in the morning
- Click him and he hops. If he’s asleep, he only looks up
- He wears a party hat on New Year’s Eve, New Year’s Day and Aether’s birthday, 24 December
- He keeps still while a game is open, when you can’t see him, and if you’ve turned animations off in Windows

![Home at night, with invented games](src/renderer/assets/changelog/v0.42.png)

## v0.43: Lucky Dip

30 Dec 2026

Aether tells you when Epic gives a game away, so you don’t miss it.

### New

- A pop-up when Epic gives a game away, even if it isn’t on your wishlist. It says when you need to get it by
- The Wishlist page shows what’s free on Epic now. Press Get it to open the game, then claim it on Epic’s own page
- A switch there turns these pop-ups off, apart from the ones for your wishlist

### Improved

- Aether looks again soon after a giveaway starts or ends, so you hear about one that only lasts a day
- The number on the Wishlist button also counts new free games

![A free game on the Wishlist page, with invented games](src/renderer/assets/changelog/v0.43.png)

## v0.44: Spring Clean

30 Dec 2026

Tidy up your library by hiding the games you don’t play.

### New

- Tidy up, at the top right of the Library, lets you hide games one by one. It can list the ones you haven’t played yet, have played for under 2 hours or haven’t played in 3 months, and hide them all at once
- Hide a single game from the top of its page
- Hidden games leave your Library, collections, What to play, Home and its news, and the rows on your profile
- Find them under Hidden in the Library, and press Show again to bring one back. It returns to the same collections
- Hiding never uninstalls anything or changes your stores. Your total playtime, achievements and recaps still count hidden games

![Tidying up the Library, with invented games](src/renderer/assets/changelog/v0.44.png)

## v0.45: Side Doors

30 Dec 2026

Settings is now a menu with six pages, instead of one long list.

### New

- The gear opens a menu of big buttons: Stores and games, Appearance, Achievements, In-game overlay, Updates and Activity. Each says how it’s set now
- Arrows beside a page’s name go to the one before or after it. The ← and → keys do the same, and Esc goes back to the menu

### Improved

- Buttons elsewhere that open Settings, such as Connect, go straight to the right page
- Activity has room to show every connection in its list, without pressing an arrow first

![The menu in Settings, with invented games](src/renderer/assets/changelog/v0.45.png)

## v0.46: Perfect Match

30 Dec 2026

Join two cards that are really the same game.

### New

- Join duplicate, at the top of a game’s page, puts two cards together when stores call the same game by different names. Aether suggests cards with a similar name, and you can search for any other
- The joined card adds up the playtime from both, and Play from chooses which store’s copy to start
- Undo it straight away, or press Separate cards on the game’s page later
- Only cards from different stores can be joined, and nothing changes in your stores

![Joining two cards, with invented games](src/renderer/assets/changelog/v0.46.png)

## v0.47: Guided Tour

30 Dec 2026

The mascot is now called Nimbus, and shows you what’s new after each update.

### New

- After an update, Nimbus says hello, then shows you what’s new. For a new feature, Nimbus opens the right page and points to what to press. For a small update, it’s a short list of what changed
- If you skipped a few updates, Nimbus covers those too, and keeps it short
- You can carry on using Aether meanwhile, or press Skip. Nimbus waits until you’ve closed your game
- Press Show me in News, or under a version in the Changelog, to see it again

### Fixed

- The News button is no longer cut off when Wishlist has a number on it

![Nimbus pointing out Tidy up in the Library, with invented games](src/renderer/assets/changelog/v0.47.png)

### v0.47.1

30 Dec 2026

- Improved: The page in Settings called Appearance is now Themes and zoom, and shows every theme straight away instead of behind a Change button. The one you’re using has a ring round it again.

## v0.48: Best Foot

30 Dec 2026

Nimbus now runs and jumps around Aether to show you what’s new, and talks in a speech bubble.

### Improved

- Nimbus runs and jumps to what he’s showing you, then points at it. The box he used to sit on has gone
- He talks to you in a speech bubble, and he’s bigger, so he’s easy to follow
- He sets off from his place on Home, and runs off when he’s done

![Nimbus showing Tidy up, with invented games](src/renderer/assets/changelog/v0.48.png)

### v0.48.1

30 Dec 2026

- Fixed: The taskbar no longer keeps showing the old logo after an update changes it.

## v0.49: Midnight Sparks

30 Dec 2026

Aether dresses up for New Year by itself, with its own colours and fireworks as it opens.

### New

- On 31 December and 1 January, Aether changes to midnight blue and gold, or cream and indigo if you use a light theme. Your own theme comes back by itself on 2 January
- Fireworks go off behind Nimbus on the loading screen, and he wears his party hat. Aether doesn’t take any longer to open
- Turn this off with Seasonal themes, in Settings under Themes and zoom
- High contrast keeps its own colours, so it stays easy to read

![The loading screen on New Year’s Eve](src/renderer/assets/changelog/v0.49.png)

## v0.50: Soft Spot

31 Dec 2026

Nimbus now reacts when you rest the pointer on him.

### Improved

- Rest the pointer on Nimbus and he might show you hearts, hide his eyes, hold up his star, spin round or duck behind the edge
- At night he snuggles down or has a nice dream, without waking up
- If you click or catch him while he’s running, he stops where he is instead of skipping ahead

![Nimbus with hearts, with invented games](src/renderer/assets/changelog/v0.50.png)

## v0.52: Star Catcher

30 Dec 2026

Nimbus keeps you company while a game downloads.

### New

- Nimbus sits on the end of the bar while a game downloads, and it carries him along. You’ll see him at the bottom of every page, and bigger on the Downloads page
- When another 1% has downloaded, he catches a falling star and drops it into the bar. In between, he waves or looks around
- He plays with his star while a game installs, waits while it’s in a queue, and sleeps while it’s paused
- He keeps still most of the time, and all of the time while a game is open or if animations are off in Windows, so he doesn’t keep your PC busy

![Nimbus catching a star on the Downloads page, with invented games](src/renderer/assets/changelog/v0.52.png)

## v0.53: Fancy Dress

31 Dec 2026

Aether now dresses up for Halloween, Christmas, Easter and Valentine’s Day too.

### New

- Halloween is pumpkins, bats and a moon, from 1 October to the end of the month
- Christmas is snow and a string of lights, from 1 to 30 December. New Year follows it
- Easter is hopping eggs and petals, from Good Friday to Easter Monday. Valentine’s Day is floating hearts, on 14 February only
- Each has its own colours, dark or light to suit your own theme, and its own loading screen
- Nimbus dresses up for each one too: a witch’s hat, a Santa hat, bunny ears or a heart headband

![The loading screen on Halloween](src/renderer/assets/changelog/v0.53.png)

## v0.54: Happy Feet

31 Dec 2026

Nimbus does more than run back and forth on Home, and is easier to catch.

### Improved

- He carries on from where he was when you go back to Home, instead of waving and running again
- He runs less, and has a different break each time: he dances, spins round, has a short nap, sits, looks over the edge, looks around or plays with his star
- All of him notices your pointer now, not only his head, so it’s easier to rest on him. You don’t need to click

![Nimbus dancing on Home, with invented games](src/renderer/assets/changelog/v0.54.png)

## v0.55: Full House

31 Dec 2026

Your whole Epic library is in Aether, including games you haven’t installed.

### New

- Aether now shows every game in your Epic library, not only the ones you’ve installed. There’s no Epic sign-in: it reads the list that Epic’s launcher keeps on this PC
- Press Install on one and Epic opens to install it

### Improved

- The Epic filter, Settings and your profile now count your whole Epic library

![The library showing games from Epic, with invented games](src/renderer/assets/changelog/v0.55.png)

## v0.56: Quick Click

31 Dec 2026

Right-click a game in your library to do more with it.

### New

- Right-click any game or app in your library for a menu. It can play or install it, open its page, add it to favourites and collections, or hide it
- If a game is installed from more than one store, the menu lets you choose which one to play from
- The Menu key and Shift with F10 open it too, and the arrow keys move through it

![The menu for a game in the library, with invented games](src/renderer/assets/changelog/v0.56.png)

## v0.57: After Hours

31 Dec 2026

A card shows how each game went once you close it.

### New

- When you close a game, a card opens on Home with how long you played and the achievements you unlocked. Home blurs behind it
- Press Open game page to see more about it, or Done to close the card
- Achievements only show for Steam games, because Aether can’t read them from Epic, GOG or Xbox

![The card after a game, with an invented game](src/renderer/assets/changelog/v0.57.png)

## v0.58: Green Light

31 Dec 2026

See more about the game you’re playing, and see it on your profile too.

### New

- A green ring goes round your profile picture while you’re playing a game
- Your profile shows the game you’re playing or the app you have open, with how long it’s been. Press it to go to its page

### Improved

- The bar for the game you’re playing is bigger and takes on the game’s colours. It also shows your playtime and achievements in that game

![The new playing bar and the ring round the profile picture, with invented games](src/renderer/assets/changelog/v0.58.png)

## v0.59: Top Shelf

31 Dec 2026

The top of your library is one tidy line instead of two rows of buttons.

### Improved

- Installed, Not installed, your stores and your accounts are now inside one Filter button. It shows how many filters are on, and each one is listed underneath so that you can remove it with a click
- What to play, Past recaps, Tidy up and Customise are together under More
- Your collections stand out from the other buttons, and the + beside them makes a new one

![The new line at the top of the library with Filter open, with invented games](src/renderer/assets/changelog/v0.59.png)

## v0.60: Golden Paws

31 Dec 2026

Nimbus has a room of his own, with a trophy for each game you finish.

### New

- Nimbus has his own room. Open it from your profile, where he runs about, plays and sleeps in his bed at night
- He gets a trophy for each game you’ve unlocked every achievement in, including ones you finished before this update. The more there was to unlock, the bigger the trophy
- He keeps a trophy even if the game gets more achievements later, and an outline on the shelf shows which game is closest to the next one
- Your 6 rarest achievements hang on his wall. Press Choose achievements to pick your own
- Trophies are only for Steam games, because Aether can’t read achievements from Epic, GOG or Xbox

![Nimbus’s room, with invented games](src/renderer/assets/changelog/v0.60.png)

### v0.60.1

31 Dec 2026

- Fixed: While a game downloads, the stars in your library no longer change between sharp and soft, and the window no longer shifts as you reach the end of a page. The Wishlist no longer slides up and leaves the bottom of the window empty. Clearing a search keeps you on the page you’re on.

## v0.61: Night Watch

31 Dec 2026

Aether keeps running in the tray when you close it.

### New

- Closing Aether leaves it running in the tray by the clock. It carries on timing your games, and pop-ups still show
- Click its icon to open Aether again. Right-click it and choose Quit Aether to stop it completely
- A Tray page in Settings turns this off, so that closing Aether stops it as before
- If Update when Aether opens is on, a new version also installs when you open Aether from the tray. It waits if you’re in a game or have a store’s window open

![The new Tray page in Settings](src/renderer/assets/changelog/v0.61.png)

### v0.61.1

31 Dec 2026

- Fixed: In Nimbus’s room, the floor no longer hides most of the trophies in shorter windows or when a game or download bar is showing. Long names on his wall are cut short instead of making the frames uneven, and his rug no longer slides under his bed.

## v0.62: Fair Count

31 Dec 2026

Every store’s games show how long you’ve played, with a chart of the last 14 days.

### New

- Epic, GOG and Xbox games show how long you’ve played them while Aether was open, instead of Not recorded. It says Timed by Aether, because you may have played more before that or while Aether was closed
- Each game’s page has a chart of the last 14 days, for every store. It keeps up while you play

### Improved

- Your profile’s total, Most played and What to play count the time Aether timed on Epic, GOG and Xbox. Steam’s own totals stay as they are, so nothing is counted twice

![The last 14 days of an Epic game, with invented games](src/renderer/assets/changelog/v0.62.png)

### v0.62.1

31 Dec 2026

- Fixed: Home no longer gets a scrollbar along the bottom of the window as Nimbus moves about.

## v0.63: Home Grown

31 Dec 2026

Add your own games and apps, from anywhere on your PC.

### New

- Add any .exe to your library as a game or an app, such as something you downloaded from itch.io. Choose Add a game or app under More in the Library, or drop the file on Aether
- Give it a name, one of six covers or your own picture, and launch options if it needs any
- Games you add are timed while Aether is running, and work with favourites, collections, your profile and recaps like any other. Apps go under Apps
- If the file looks like an installer, Aether says so first
- Edit and Remove from Aether are on its page and in its right-click menu. Removing it never touches the file, and Undo brings it back
- Filter has Added by you once you’ve added something

![Adding a game, with invented games](src/renderer/assets/changelog/v0.63.png)

## v0.64: Good Company

31 Dec 2026

Nimbus keeps you company in the playing bar, with what to unlock next.

### Improved

- The middle of the playing bar isn’t empty any more. It shows how many achievements you have in the game and which one to go for next
- Nimbus sits on the bar while you play, and catches a star when you unlock something. He only moves while you’re looking at Aether, so it stays light while you’re in the game

### Fixed

- A game you’re playing for the first time shows how long you’ve played it straight away. Steam only says once you close it, so Aether uses its own timing until then

![Nimbus on the playing bar, with invented games](src/renderer/assets/changelog/v0.64.png)

### v0.64.1

31 Dec 2026

- Fixed: In a low or zoomed-in window, Done on Home’s Customise panel no longer hides behind a download, and Home and Settings fit without scrolling sideways. Closing a store’s window the moment it opens always works.

## v1.0: Grand Opening

31 Dec 2026

The first full version of Aether. GOG and Xbox haven’t been tried with real games yet.

### Improved

- Every update is now tested to make sure it keeps what you’ve saved, such as your playtime and collections
- Every update is checked on a Windows PC to make sure Aether connects to nothing while it’s Offline
- Aether stays quick with 1,000 games, and light in the tray

![Nimbus on Home in v1.0, with invented games](src/renderer/assets/changelog/v1.0.png)

### v1.0.1

31 Dec 2026

- Fixed: Switching to Offline closes every connection straight away. Before, one that Aether had just used could stay open, doing nothing, for up to 90 seconds.

### v1.0.2

31 Dec 2026

- Fixed: Achievements show the right share of players again. For secret ones you’d unlocked, such as Hogwarts Legacy’s, Steam also saves a 0 that Aether believed, so they said “Under 0.1% of players” and could wrongly count as your rarest.

## v1.1: Neat Rows

31 Dec 2026

More ways to sort your library, and a filter for how much you’ve played.

### New

- Sort your library from Z to A, by least played, by longest since played or by smallest first
- Filter by how much you’ve played: Not played yet, Under 2 hours or Not in 3 months. It works together with the other filters

### Improved

- The order that was called Name is now A to Z, so it’s easier to spot

![The new filter in a library sorted from A to Z, with invented games](src/renderer/assets/changelog/v1.1.png)

## v1.2: Small Change

31 Dec 2026

A price filter for the Store, handy when there’s a sale on.

### New

- Show only games under £5, £10 or £20 in the Store. Free games are included
- It works together with your chosen stores, tags and search, and goes by the price on each game’s card

![Games under £20 in the Store, with invented games and prices](src/renderer/assets/changelog/v1.2.png)

## v1.3: Clever Shelves

31 Dec 2026

Collections that fill themselves with the games that fit your rules.

### New

- Press + beside your collections, choose Smart and give it a name. Then set its rules: installed or not, how much you’ve played, which stores and which tags, such as Co-op
- A game has to fit every rule. Games go in and out by themselves as you install, play and buy them
- A small star marks a smart collection. Edit rules changes it, and you can rename it, delete it or pick from it in What to play
- The collections you already have stay as they are

![Choosing the rules of a smart collection, with invented games](src/renderer/assets/changelog/v1.3.png)

## v1.4: Quick Steps

31 Dec 2026

Keyboard shortcuts for the pages, and a quicker way back.

### New

- Ctrl+1 to Ctrl+5 open Home, Library, Store, Wishlist and News. Rest the pointer on a page’s button to see its shortcut
- Esc, or the back button on your mouse, takes you back from a game, a post or any page with a Back button, to where you were
- They also leave Settings, the Changelog and your profile, back to the page you were on before
- If something is open on the page, such as Customise, that closes first

![Nimbus showing the page shortcuts, with invented games](src/renderer/assets/changelog/v1.4.png)
