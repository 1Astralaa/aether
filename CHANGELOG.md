# Changelog

## v1.0: Grand Opening

31 Dec 2026

The first full version of Aether, with everything built up to this point. GOG and Xbox haven’t been tried with real games yet.

### New

- Your games from Steam, Epic, GOG and Xbox in one library, with search, sorting and filters. Play or install them from there
- Every game in your Steam and Epic libraries, even ones you haven’t installed. You can connect more than one Steam account
- Add any .exe as a game or an app, with its own name and cover
- The same game from two stores shares one card, and you choose which copy to play. You can join cards yourself if their names differ
- Favourites, your own collections, and Tidy up for hiding games you don’t play
- A page for each game, with your playtime, a chart of the last 14 days, its size and who made it. Steam games show your achievements too
- What to play suggests a game that suits what you feel like
- Home has the game you played last, rows you can choose and order, and news from the makers of your games
- A Store page compares UK prices from Steam, Epic, GOG and Xbox, with tags, and opens the store’s own page when you want to buy
- A Wishlist that tells you when a game gets cheaper, and when Epic gives one away
- A News page with the sales on now and Aether’s latest update
- Steam and Epic downloads, with the amount done, speed and time left
- A bar for the game you’re playing, and a summary of your session when you close it
- Press Alt+O in a game for the time, how long you’ve played and your downloads
- A pop-up and a sound when you unlock a Steam achievement
- A recap of each month and year, with your top games and longest session
- A profile with your name, picture, playtime and achievements, kept only on this PC
- Nimbus, who lives on Home, rides along on downloads and shows you what’s new. He has his own room, with a trophy for each Steam game you’ve completed
- 12 themes, seasonal ones for days such as Halloween and Christmas, and zoom from 50% to 200%
- An Offline switch that blocks every connection Aether makes, and a list of each one it has made
- Aether stays in the tray by the clock when you close it, so it can keep timing your games
- Aether updates itself, and every update is tested to make sure it keeps what you’ve saved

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

### v1.4.1

1 Jan 2027

- Improved: The Changelog now starts at v1.0, which sums up everything Aether could do by then.

## v1.5: Cheat Sheet

1 Jan 2027

Every shortcut in one place, in case you forget one.

### New

- Settings has a Shortcuts page, with everything you can do with the keyboard or mouse
- It shows the keys you chose for the in-game overlay, and Change takes you to where you choose them

![The Shortcuts page in Settings](src/renderer/assets/changelog/v1.5.png)

## v1.7: Long Haul

1 Jan 2027

Nimbus welcomes you back after a game, and long sessions get a Marathon badge.

### New

- Nimbus is on the card that opens when you close a game. He waves, dances if you unlocked an achievement, and plays with his star after a marathon
- Play for 3 hours or more in one go and the card says Marathon

![The card after a marathon, with an invented game](src/renderer/assets/changelog/v1.7.png)

## v1.8: Almost There

1 Jan 2027

The games you’ve nearly finished, first in your library.

### New

- Sort your library by Closest to 100%, to see which game you could finish next
- While it’s sorted that way, each game says how many of its achievements you’ve unlocked
- Games you’ve already finished come after the ones still to do. Games with no achievements, or none that Aether can read, go last

![A library sorted by closest to 100%, with invented games](src/renderer/assets/changelog/v1.8.png)

## v1.9: Dance Break

1 Jan 2027

Skip songs without leaving your game, with Nimbus dancing along.

### New

- The song that’s playing in Spotify is in the in-game overlay, with its picture and buttons to pause, skip or go back
- It works with Apple Music, a browser and most other players too. There’s no account to connect, and it works while Aether is Offline
- Nimbus stands on top of the overlay, and puts on headphones and dances while music plays

### Improved

- Back to game and Go to Aether stay in reach when the overlay is too tall for your screen

![The overlay with a song playing, with an invented game and song](src/renderer/assets/changelog/v1.9.png)

## v1.10: Kind Strangers

1 Jan 2027

Stuck in a game? Read guides from other players, right here.

### New

- Press Guides on a Steam game’s page to read guides other players have written, with their pictures, without leaving Aether
- The best-rated ones come first. Search for an achievement, a boss or anything else you’re stuck on
- Long guides start with a list of their parts, so you can jump to the one you need
- Discussions on Steam opens the game’s discussions in your browser. Steam doesn’t let apps show those
- Guides need Steam connected in Settings. Aether only asks for them when you press Guides, and never while Offline

![Guides for a game, with invented games and guides](src/renderer/assets/changelog/v1.10.png)

## v1.11: Riot Act

1 Jan 2027

Valorant and Riot’s other games join your library.

### New

- Games from the Riot Client now show in your library: Valorant, League of Legends, Legends of Runeterra and 2XKO
- If a game is in your Epic library too, both share one card. It plays the one that’s installed
- Play opens the game in the Riot Client, where you press Play. Aether then times it, but Riot’s own hours aren’t on this PC to show
- Filter your library by Riot, or use it as a rule in a smart collection

### Improved

- The in-game overlay and its shortcut stay off while a Riot game is open, to keep away from Riot’s anti-cheat

![A game from the Riot Client that is also on Epic, with invented games](src/renderer/assets/changelog/v1.11.png)

## v1.12: Home Comforts

1 Jan 2027

Four small things that save you a few clicks.

### New

- Drag a game’s cover onto Favourites or one of your collections to add it. The collections stay in view while you drag, and Esc cancels
- Pin up to five games to the top of Home. Right-click a game in your library, or use the button on its page
- A game’s page lists when you last played it, and for how long each time. It has only the times Aether was there to see
- A game you haven’t installed shows the free space on each of your drives beside Install, and says if it won’t fit

![A game dragged onto a collection in v1.12, with invented games](src/renderer/assets/changelog/v1.12.png)

## v1.13: Fresh Delivery

1 Jan 2027

See everything that finished downloading today.

### New

- The Downloads page lists every game and update that finished today, with its size, the time and the total
- It includes ones from Steam and Epic that finished while Aether was closed. The list starts again at midnight
- Press Open beside one to go to its page

### Improved

- Downloads is in the Library under More, so you can open it when nothing is downloading

![The downloads that finished today, with invented games](src/renderer/assets/changelog/v1.13.png)

## v1.14: Green Squares

1 Jan 2027

A calendar of your year in games, and a button to uninstall one.

### New

- Your profile has a calendar of the last year, with a green square for each day you played. Darker means you played for longer. Point at a day for its time and the game you played most
- Uninstall a game from its page or the right-click menu. Aether checks with you first, then asks the store to remove it
- With your library sorted from A to Z or Z to A, press a letter to go to the games that start with it
- Home has a row called New in your library, with games you’ve added in the last 30 days. It starts with this update

![The play calendar on the profile, with invented games](src/renderer/assets/changelog/v1.14.png)

## v1.15: Colour Code

1 Jan 2027

Colours for your collections, headings for your library, and a closer look at your games.

### New

- Give a collection its own colour and a small icon. Press Edit collection to choose from 8 colours and 10 icons
- Split your library under headings by store, maker or collection, with the new menu beside the order. Makers with one game share a heading
- Rest the mouse on a game’s cover for its time, size and achievements. You can turn it off under More, then Customise
- Compare two games side by side: your time, when you last played, their size and your achievements. Right-click a game, or press More in the Library

![The library split by collection, with a quick look at a game, with invented games](src/renderer/assets/changelog/v1.15.png)

## v1.16: Paint Box

1 Jan 2027

A theme in your own colours, badges to earn, and the time of day you like to play.

### New

- Make a theme of your own in Settings, under Themes. Choose its five colours and see how they look first. Aether warns you if anything would be hard to read, and one button fixes it
- Earn badges for how you play, such as 7 days in a row or 10 different games. All 17 are on your profile, with how far you’ve got. What you’ve already played counts
- A game’s page shows whether you mostly play it in the morning, afternoon, evening or at night, once Aether has timed it for an hour over at least 3 plays
- The Store has a row of the last 12 games you looked at there. It starts with this update, and Clear empties it

![Choosing the colours of a theme, with invented games](src/renderer/assets/changelog/v1.16.png)

## v1.17: Lucky Spin

1 Jan 2027

Two optional mini games at the bottom of Home, lists for what to play next and your all-time top 10, and soft menu sounds.

### New

- Spin the wheel puts a few of your games on a wheel and lets it choose one. It’s at the very bottom of Home, and stays closed until you press it
- Guess the game is a daily puzzle beside it, with a blurred cover from your own library. It gets clearer with each wrong guess, and counts your days in a row
- Don’t want the mini games? Press Hide beside them, and bring them back from Customise whenever you like
- Play next is a row on Home with up to 10 games in the order you want to play them. Right-click a game in your library to add it
- Put your 10 favourite games of all time in order on your profile
- Menu sounds makes a soft click as you move around Aether. It’s off unless you turn it on in Settings

![The wheel at the bottom of Home, with invented games](src/renderer/assets/changelog/v1.17.png)

## v1.18: Dressing Room

1 Jan 2027

Outfits for Nimbus and things for his room, unlocked with stardust from your achievements.

### New

- Nimbus gets stardust for every Steam achievement you unlock: 10 for most, and up to 80 for the rarest. There’s no other way to get it, and it can’t be bought
- Spend it in his room on 15 outfits: hats, glasses, capes and things to wear round his neck. He wears them everywhere, even in the overlay
- There are 11 things for the room too, such as an arcade machine, a fish tank, wallpaper, rugs and a cloud to sleep on
- Achievements you already had count, so you may have some to spend straight away
- Once something is unlocked it stays his. If you unlock the wrong thing, press Undo

![Nimbus in a few things from his wardrobe, with invented games](src/renderer/assets/changelog/v1.18.png)

## v1.19: Heads Up

1 Jan 2027

See which games need an update before you press Play.

### New

- A game says “Update needed” on its card when Steam or Epic has an update for it, and “Updating now” while it goes in. It shows on Home, in your Library and in What to play
- The game’s page explains it: when you press Play, the game is updated first, so it can take a while to start. You get a reminder when you press Play too
- This comes from what Steam and Epic have written on this PC, so it works Offline. They only look for updates while they’re open. GOG, Xbox and Riot games aren’t covered

![A game that needs an update, with invented games](src/renderer/assets/changelog/v1.19.png)

## v1.20: Small Talk

1 Jan 2027

A status on your profile, for whatever you’re up to.

### New

- Write a status on your profile, under your name, like the ones Roblox profiles used to have. Press “What are you up to?” to write one, and press it again to change it
- It can be up to 150 letters, and it stays until you change it. To take it away, empty the box and press Save
- Like the rest of your profile, it’s only on this PC. Nobody else can see it

![A status on the profile, with invented games](src/renderer/assets/changelog/v1.20.png)

## v1.21: Local Colour

1 Jan 2027

Each game’s page takes its colours from the game itself.

### New

- Open a game in your library or the Store, and its page takes on the game’s own colours. They come from its cover and wide picture, and in the Store from its screenshots too
- The page stays as light or dark as your theme, and Aether checks that everything is still easy to read. Games with black and white pictures keep your theme’s colours, and so does High contrast
- To turn it off, open Settings, then Themes and zoom, and switch off “Match each game’s colours”

### Fixed

- Making your own theme while using Light or High contrast. The form didn’t understand their white, so it couldn’t check or save those colours

![A game’s page in the game’s own colours, with invented games](src/renderer/assets/changelog/v1.21.png)

## v1.22: Right Click

1 Jan 2027

Go straight to Home, your Library or the Store from the taskbar.

### New

- Right-click Aether on the taskbar and choose Home, Library or Store. Aether goes straight there, whether it’s open, in the tray or closed
- If you’ve pinned Aether to the taskbar, the three pages are there even before you open it
- The icon by the clock has the same three pages when you right-click it

![Right-clicking Aether on the taskbar, in a drawing with invented games](src/renderer/assets/changelog/v1.22.png)

## v1.23: Own Words

1 Jan 2027

Rate and review your games, just for yourself.

### New

- Give any game a rating out of 10, and write what you thought of it. Open the game in your library and look for Your review. You can do one or both, and change them whenever you like
- Look back at everything you’ve rated or reviewed on one page. In the Library, press More, then Your reviews. They stay there even if you no longer have the game
- Sort your library by Your highest rated
- Your reviews are only in Aether, on this PC. No store sees them, and if you delete one by mistake you can press Undo

![Looking back at your reviews, with invented games](src/renderer/assets/changelog/v1.23.png)
