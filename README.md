<img src="assets/icon.svg" alt="Aether’s icon: a little hooded cat holding on to the letter A" width="128">

# Aether

A private, minimalist game launcher for Windows. Your Steam, Epic, GOG, Xbox and Riot games, in one library.

### [⬇ Download Aether for Windows](https://github.com/1Astralaa/aether/releases/latest/download/Aether-Setup.exe)

Open the file and follow the steps. It installs for you only, and doesn't need an administrator. Aether isn't signed yet, so Windows may warn you about an unknown publisher. To carry on, choose **More info**, then **Run anyway**.

[![A tour of Aether: Nimbus the mascot, Home, Library, collections, What to play, a game’s page, playing a game, Store, Wishlist, Nimbus’s room, Profile, themes for the seasons, Offline and a monthly recap](reference/tour/aether-tour.webp)](reference/tour/aether-tour.mp4)

[Watch the tour in full quality](reference/tour/aether-tour.mp4) (2 minutes, no sound). The games, prices and accounts in it are invented.

## What it does

### Your games

| Feature | What it does |
|---|---|
| **Home** | Games you pin and the one you played last, then rows you can show, hide and reorder. |
| **Library** | The games installed on your PC, plus the rest of your Steam and Epic libraries.¹ A game you own on two stores shows once. |
| **Add your own** | Add any .exe as a game or an app, such as something from itch.io, with its own name and cover. |
| **Game pages** | Size, free space, playtime, each time you played and your favourite time of day, with your achievements from Steam. Uninstall asks the game's store to remove it. |
| **What to play** | Choose a few filters, and Aether suggests a game you already have and says why. |
| **Play next** | Line up to 10 games on Home in the order you want to play them. |
| **Collections** | Star your favourites and make groups of your own, or smart ones that fill themselves. Drag a game onto one to add it, or right-click it to add, hide or play it. |
| **Tidy up** | Hide games you don't play, or join two cards that are the same game. Nothing is uninstalled. |

¹ Steam needs a free key, which you get from Steam, and you can connect more than one account. Epic needs its newest launcher. For GOG, Xbox and Riot, Aether shows installed games only. GOG and Xbox haven't been tried with real ones yet.

### While you play

| Feature | What it does |
|---|---|
| **Playtime** | Steam's own totals, and Aether times your other games while it's running. |
| **In the tray** | Closing the window leaves Aether by the clock, so it keeps timing and telling you about achievements. You can turn this off. |
| **Achievements** | A pop-up and a sound for each Steam achievement you unlock. |
| **Over the game** | Alt+O shows the time, how long you've been playing and your downloads. |
| **After a game** | A card on Home shows how long you played and what you unlocked. |
| **Downloads** | How far along your Steam and Epic downloads are, and what finished today. |

### Buying games

| Feature | What it does |
|---|---|
| **Store** | UK prices from Steam, GOG and Xbox, and Epic's free games. See which store is cheapest, and the games you looked at last. |
| **Buy** | Opens the store's own page in a separate window, where you sign in and pay. |
| **Wishlist** | A pop-up when a game gets cheaper or reaches your price, or when Epic gives one away. |
| **News** | The sales on now, and updates for your games. |

### Made for you

| Feature | What it does |
|---|---|
| **Nimbus** | Aether's mascot. He runs about on Home, sleeps at night and shows you what's new after an update. |
| **Mini games** | Spin a wheel to choose what to play, or guess a blurred cover each day. They sit at the bottom of Home, and you can hide them. |
| **Nimbus's room** | A trophy for each Steam game where you've unlocked every achievement. Achievements also earn stardust, which unlocks outfits for him and things for the room. |
| **Profile** | A calendar of your year in games, with your top 10, badges to earn, and your playtime, platforms and achievements in one place. It stays on your PC, with no account or email. |
| **Recaps** | A look back at your games at the end of each month and each year. |
| **Themes and zoom** | 12 themes, one in your own colours, or match Windows, and any size from 50% to 200%. |
| **Seasonal themes** | Aether dresses up for Halloween, Christmas, New Year, Valentine's Day and Easter. You can turn this off. |

### Good to know

- **Private:** Aether has no accounts, ads or tracking, and only reads your stores' files. Settings lists the connections it makes, and one switch takes it Offline.
- **Buying:** a store's window works like a browser, so it connects to that store and its payment pages by itself.
- **Windows:** Aether's own window is drawn by WebView2, a part of Windows that sends Microsoft some diagnostics, which no app can turn off.
- **Prices:** these use unofficial routes, so one may stop working if a store changes something.

## Set it up yourself

You only need this to build Aether from its code. Otherwise, use the download above.

1. Install these on Windows:
   - [Git](https://git-scm.com/downloads/win)
   - [Node.js](https://nodejs.org) 22.13 or newer
   - [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/), with **Desktop development with C++** ticked
   - [Rust](https://rustup.rs)
2. Open a new terminal and get the code:

   ```
   git clone https://github.com/1Astralaa/aether.git
   cd aether
   npm install
   ```

3. Run it. The first time takes a few minutes.

   ```
   npm run dev:rust
   ```

To make your own installer, run `npm run installer`, then look in `src-tauri/target/release/bundle/nsis`. A copy you build yourself doesn't update itself.

To look around without installing Rust or the build tools, run `npm run preview` and open the address it shows. It opens Aether's pages in your browser, with invented games.

`SPEC.md` says what Aether will do, and `CLAUDE.md` has the rules for building it.
