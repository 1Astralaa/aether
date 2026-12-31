<img src="assets/icon.svg" alt="Aether’s icon: a little hooded cat holding on to the letter A" width="128">

# Aether

A private, minimalist game launcher for Windows. Your Steam, Epic, GOG and Xbox games, in one library.

### [⬇ Download Aether for Windows](https://github.com/1Astralaa/aether/releases/latest/download/Aether-Setup.exe)

Open the file and follow the steps. It installs for you only, and doesn't need an administrator. Aether isn't signed yet, so Windows may warn you about an unknown publisher. To carry on, choose **More info**, then **Run anyway**.

[![A tour of Aether: Nimbus the mascot, Home, Library, collections, What to play, a game’s page, playing a game, Store, Wishlist, Profile, themes, Offline and a monthly recap](reference/tour/aether-tour.webp)](reference/tour/aether-tour.mp4)

[Watch the tour in full quality](reference/tour/aether-tour.mp4) (1 minute 47 seconds, no sound). The games, prices and accounts in it are invented.

## What it does

- **Home:** the game you played last, then rows you can show, hide and reorder.
- **Library:** finds the games installed on your PC, and the rest of your Steam library with a free key from Steam. Your Epic library shows by itself if you use Epic's newest launcher. It shows a game you own on two stores once. Search, sort and filter them, as covers or a list.
- **Favourites and collections:** star any game and make groups of your own. Right-click a game in the library to add it, hide it or play it. They stay in Aether and never change the ones in Steam.
- **Tidy up:** hide the games you don't play, one at a time or many at once. Nothing is uninstalled, and you can show them again at any time. Join two cards that are the same game under different names.
- **Nimbus:** Aether's mascot runs about on Home by day and sleeps at night. After each update, he shows you what's new and how to use it.
- **What to play:** choose a few filters, and Aether suggests a game you already have and says why.
- **Game pages:** size and when you last played, with playtime and achievements from Steam.
- **While you play:** a pop-up and a sound for each Steam achievement. Alt+O shows the time, how long you've been playing and your downloads over the game. When you close it, a card on Home shows how long you played and what you unlocked.
- **Profile:** a name and picture of your choice, with your playtime, platforms and achievements in one place, arranged how you like. It stays on your PC, with no account or email.
- **Recaps:** a look back at your games at the end of each month and each year.
- **Store:** UK prices from Steam, GOG and Xbox, and Epic's free games. Search by name or tag, see which store is cheapest, and see what else a developer made. Buy opens the store's own page in a separate window, where you sign in and pay.
- **Wishlist:** keep the games you want, and get a pop-up when one gets cheaper or reaches the price you chose. It checks Steam, GOG and Xbox, and tells you about any game Epic gives away.
- **News:** the sales on now, and when they end if the store says. Home has updates for your games, which you can read in Aether.
- **Downloads:** how far along your Steam and Epic downloads are.
- **Steam accounts:** connect one or more with a free key from Steam to see the games you own but haven't installed.
- **Themes and zoom:** 12 themes, or match Windows, and any size from 50% to 200%.

Aether has no accounts, ads or tracking, and only reads your stores' files. Settings lists the connections it makes, and one switch takes it Offline. A store's window for buying games works like a browser, so it connects to that store and its payment pages by itself. Aether's own window is drawn by WebView2, a part of Windows that sends Microsoft some diagnostics, which no app can turn off.

The store prices use unofficial routes, so one may stop working if a store changes something.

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
