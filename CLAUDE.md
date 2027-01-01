# Aether

A private, minimalist game launcher for Windows. It shows Steam, Epic, GOG, Xbox and Riot games in one library, plus any .exe the owner adds. It is a personal project for one person on one PC, not a commercial product.

- `SPEC.md` says what to build and in what order. Read the parts for the current stage before writing code.
- `reference/concept/index.html` is the approved design as a working prototype. `reference/screenshots/` shows each page.
- The prototype is for look, wording and behaviour only. Its games, prices, achievements and accounts are invented. Don't copy its code structure or `support.js` into the app, and never ship its sample data.

## Rules that must never be broken

1. **No tracking.** No analytics, telemetry or crash reporting. Turn off any that a dependency has.
   **Update checks,** which the owner allowed on 25 December 2026: while Online, Aether asks GitHub for its newest release when it opens and at most every 10 minutes. The request says nothing about the owner, their PC or their games. Don't add anything to it.
2. **Offline means offline.** Aether starts Online, which the owner chose on 24 December 2026, and remembers if they switch it to Offline. While Offline, Aether makes no network requests at all.
3. **One way out.** Every request goes through the network gate in `src-tauri/core/src/net/`. The gate checks the switch and writes to the activity list. No other code may use `reqwest`, `std::net` or anything else that connects. A test checks this.
   **One exception, which the owner allowed on 24 December 2026:** the window is drawn by Windows' own web engine, WebView2. Microsoft makes it send "required diagnostic data", which no app can turn off. Its crash reports, web address checks and background connections stay off, and it is blocked from finding any website. Don't widen this exception, and don't claim that WebView2 itself sends nothing.
   **A second exception, which the owner allowed on 26 December 2026:** a store's own page can open in a separate window, for buying games. That window works like a browser, so what it loads doesn't go through the gate. The gate allows and lists its opening, and it closes when Aether goes Offline. Each store has its own engine and files, with no access to Aether. Only `src-tauri/src/store_window.rs` may do this, and only for buying.
4. **Never handle passwords.** Sign-in happens on the store's own page. Never read, log or store a password, sign-in code or card number.
5. **Secrets stay out of the repo.** API keys and session tokens are encrypted by Windows (DPAPI, in `src-tauri/core/src/vault.rs`) in the app's data folder. Never put them in code, logs, tests or commits.
6. **Read only.** Never change, move or delete a store's files, the registry or a game's files. Removing something from Aether only removes Aether's own record. Uninstall, which the owner asked for on 1 January 2027, only asks the game's own store or uninstaller to remove it, after the owner confirms.
7. **Launch safely.** Start programs with an argument array, never a shell string. Only launch a file the owner added or one a store's own records point to. The one other file is Aether's own setup, from this repository's releases, once it matches the SHA-256 that GitHub gives for it.
8. **Don't buy anything.** Aether opens the store's own checkout. It never fills in or submits a payment.
9. **Respect the stores.** No bypassing DRM, no pirated sources, no getting round sign-in checks or rate limits.

If a task seems to need one of these broken, stop and explain.

## Tech

- Rust for everything behind the window, in `src-tauri/`, and Tauri 2 for the window. The owner chose this on 24 December 2026.
- TypeScript (strict), React and Vite for the pages
- SQLite for storage, in the app's data folder, through `rusqlite`
- `cargo test` for the engine and Vitest for the pages
- Plain CSS with the theme variables from `SPEC.md`. No UI component library.

Use current stable versions. Ask before adding a dependency that isn't listed here, and say why it's needed.

The Electron version, in `src/main/`, `src/preload/` and `scripts/`, stays until the owner says the Rust one does everything it did. Don't add features to it.

### Structure

```
src-tauri/src/         the window: opening it, its title bar, WebView2, and what the page can ask for
  store_window.rs      a store’s own page, for buying games
  popup.rs             the pop-up when an achievement unlocks or a wishlist game costs less, or Epic gives one away
  file_picker.rs       choosing an .exe to add, or dropping one on the window
  overlay.rs           the window that opens over a game with a shortcut
  music.rs             the song playing in Spotify or another program, and its buttons, through Windows
  shortcut.rs          that shortcut, and which window has the keyboard
  tray.rs              the icon by the clock, which keeps Aether running when its window is closed, and the pages it can open
  jump_list.rs         the same pages when Aether is right-clicked on the taskbar
  next.rs              telling the page about things it didn't ask for, such as a dragged file
  logo.rs              showing a new logo on the taskbar after an update
src-tauri/core/        the engine: files, registry, launching, database. It knows nothing about the window
  src/net/             the network gate and activity list
  src/stores/          one folder per store: steam, epic, gog, xbox, riot
    own.rs             files the owner added themselves, which is not a store
    steam/post_body.rs what a post or a guide says, turned into parts the page can draw
  src/shop/tags.rs     the Store's tags, and what each store calls them
  src/shop/wishlist.rs the owner's wishlist, and noticing when a game on it costs less
  src/shop/viewed.rs   the last games the owner looked at in the Store
  src/shop/giveaways.rs the games Epic gives away, and saying when there is a new one
  src/news/            the sales on at each store, and news about the owner's games (games.rs)
  src/guides.rs        guides other players have written on Steam, asked for with the owner's key only when they open them
  src/makers.rs        who made and published a game, and matching one company’s name between stores
  src/collections.rs   favourites, the owner's collections, hidden games, ones pinned to Home, Play next and the top 10, kept only in Aether
  src/reviews.rs       the owner's own ratings and reviews, kept only in Aether
  src/added.rs         noticing games that are new in the library, for the row on Home
  src/joins.rs         cards the owner has joined because they are the same game
  src/sessions.rs      how long each play of a game was
  src/drives.rs        how much room is left on each drive
  src/missed.rs        time Steam counted while Aether was closed
  src/recaps.rs        each month, year and the last 7 days of play, summed up
  src/profile.rs       the owner's name and picture, and their achievements across every game
  src/badges.rs        badges the owner earns for how they play
  src/stardust.rs      what Nimbus gets for achievements, and the outfits and things for his room that it unlocks. Nothing else may ever give any
  src/programs.rs      how much a store's app has written, sending its window to the tray, which program a window belongs to, and which have one open
  src/sounds.rs        the sounds a pop-up can make, and the owner's own
  src/unlocks.rs       noticing achievements as they unlock
  src/update.rs        finding, checking and starting Aether's own updates
  src/testing.rs       made-up store files for tests
  tests/               tests of whole parts, such as the shop
  src/rehearsal.rs     stands in for GitHub when testing an update, never in a released app
.github/               builds, tests and publishes a new version after each merge
src/renderer/          the pages
  lib/bridge.ts        how the pages ask the engine
  lib/showcase.ts      what Nimbus shows after an update
  lib/timed.ts         where a game's total comes from: its store, Aether's own timing or both
  lib/own.ts           covers for files the owner added
  lib/updates.ts       which games need an update, and what a card and the game's page say about it
  lib/riding.ts        what he does on the bar of a download, or of a game that is open
  lib/calendar.ts      the year of squares on the profile
  lib/times.ts         which part of the day a game is mostly played in
  lib/badges.ts        what each badge is called and how to earn it
  lib/own-theme.ts     the owner's own theme: putting it on the page, and warning about text that is hard to read
  lib/game-colours.ts  a game's page in the colours of its pictures, still easy to read
  lib/ordered.ts       moving a game up or down in Play next or the top 10
  lib/wheel.ts         Spin the wheel: which games are on it and where it stops
  lib/guess.ts         Guess the game: the day's puzzle, its hints and days in a row
  lib/menu-sound.ts    the soft clicks, off unless the owner turns them on
  lib/jump.ts          going to a letter in the Library
  lib/uninstall.ts     what each store does when asked to uninstall a game
  lib/room.ts          what is in Nimbus's room: his trophies and the achievements on the wall
  lib/stardust.ts      what each outfit and thing for his room is called. Their pictures are in assets/outfits and assets/room
  lib/groups.ts        the Library's headings, by store, maker or collection
  lib/reviews.ts       the orders for the owner's reviews, and ones they haven't finished writing
  lib/look.ts          what a quick look at a cover says, and comparing two games
  lib/dragging.ts      dragging a game's cover onto a collection
  lib/moving.ts        the keys that open pages, and Esc and the mouse's button for going back
  lib/shortcuts.ts     every shortcut, for the page in Settings. Add new ones here too
  lib/travel.ts        how he runs and jumps there, and where his speech bubble goes
src/shared/colours.ts  how bright colours are and how well they contrast
src/shared/seasons.ts  the seasonal themes: when each is on, and what the loading screen says
src/renderer/components/Festivities.tsx  what each one does behind Nimbus on the loading screen
src/shared/            types used by the pages. `src-tauri/core/src/shared.rs` has the same ones
preview/               the pages in a browser with invented games, never part of the app
```

### Window security

- The page never touches files, the registry or the network. It asks through the commands in `src-tauri/src/commands.rs`.
- Check every value the page sends in that file, before anything uses it.
- Give the page no Tauri permissions (`capabilities` stays empty) and no way to leave its own address or open another window.
- Use a strict Content Security Policy. Bundle the Geist font, don't download it.
- Buying opens the store's page in a window of its own, in `store_window.rs`. Each store has its own data and no access to Aether. Never run a script in it, read its page or its cookies, or fill anything in. Other store pages open in the owner's browser.

## Code

- Every store implements the same `StoreAdapter` trait, so one failing never breaks the others.
- Treat every store file as untrusted. A missing, locked or damaged file is skipped with a readable message, not a crash.
- Scanning and network work must never freeze the window.
- Write tests for parsers, playtime sums, achievement grouping and the network gate. Use made-up fixtures, not the owner's real files.
- Change the database only through numbered migrations. Never drop the owner's data.

## Design

- Match the concept: neutral, minimal, one typeface (Geist), colour mostly from game art.
- The menu buttons are curved rectangles, top left. Changelog is top right, with a gear for Settings to its right, then the owner's profile picture. The top bar stays put while the page scrolls.
- Colours come only from the theme variables, so all 12 themes and the owner's own keep working. Check each new screen in Dark, Light and High contrast.
- Everything works by keyboard, with visible focus and labels for screen readers. Text contrast is at least 4.5 to 1.
- British English, sentence case, plain words. Buttons say what they do. Errors say what happened and how to fix it.

## How to work with the owner

- The owner is not assumed to be a programmer. Explain in plain language, and give exact steps and commands.
- Work on one stage at a time. Don't start the next until the owner says so.
- Start each stage with a short plan and any questions. Then build it.
- Finish each stage with what now works, how to test it and what doesn't work yet. Never say something works if it wasn't run.
- The owner tests with their real games. Ask them to check anything that can't be tested from here.
- Commit in small steps with clear messages. Ask before pushing, deleting files or rewriting history.

## Changelog

Every finished stage gets a version and a unique two-word name, such as "Full Shelf". Record it in `CHANGELOG.md` and in the app's Changelog page: version, name, date, one-line summary, short list of changes under New, Improved and Fixed, and a screenshot. New is something Aether couldn't do before, Improved works better than it did, and Fixed was broken. A small fix that only changes the last number, such as v1.0.2, goes under its version with a date, a label and one line: `fixes` in `lib/changelog.ts` and a `###` heading in `CHANGELOG.md`. News shows the newest entry, so every update needs one.

Nimbus, the mascot, reads the same entries out after an update. So each version with anything under New also needs a `tour` in `lib/changelog.ts`: one to three steps that say, as Nimbus, what to press and what it does. Give a step the `page` to open and a `point`, then put that name in `data-show` on the button it's about. A test checks this. Small fixes need nothing more, because Nimbus lists them. To see it, run `npm run preview` and choose from After an update.

Don't reuse a name from the lists in `SPEC.md`. v1.0 is the first version with every stage done, and the Changelog starts there: its entry sums up everything before it.

## Releases

Merging a pull request into `main` runs `.github/workflows/release.yml`. It tests Aether, builds the setup on Windows, rehearses an update from an older copy, then publishes a release that Aether finds by itself. Nothing is published if a step fails, or if only documents changed.

- Each build has a number that goes up by one, and that is what Aether compares. Never rename `release.yml`, because GitHub would start counting from 1 again and nobody would be offered an update.
- Installed copies look for a release tagged like `v0.15-build.7` with a file called `Aether-Setup.exe`. Changing either leaves them unable to update.
- It also updates the Aether that is out now with one of everything saved in it, and checks that nothing is lost (`check-aether.ps1` and `saved-data.py`, in `.github/`). A new table in the database needs something made up in `SAVED` in `saved-data.py`, or that step fails.
- The same step uses Aether Offline on a Windows PC with 1,000 made-up games, while Windows writes down every connection. It fails if Aether makes any.
- Anyone who can publish a release can put a program on the owner's PC, so keep the workflow's permissions as small as they are.

## Commands

```
npm install             set up
npm run dev:rust        run Aether while working on it
npm run installer       make the Windows installer
npm test                run the tests of the pages
npm run test:rust       run the tests of the engine
npm run check           check types
npm run check:rust      check the Rust code for mistakes
npm run preview         open the pages in a browser with invented games
npm run preview:file    make that preview as one file, in preview-dist/
npm run dev             run the Electron version while working on it
npm start               build the Electron version and run it
npm run build           make the Electron version's app folder, in release/
```

The Rust commands need [Rust](https://rustup.rs). To make the installer on Linux, also install `mingw-w64` and `nsis`, run `rustup target add x86_64-pc-windows-gnu`, then `npm run installer -- --target x86_64-pc-windows-gnu`.

The installer isn't signed yet. To sign it, set `bundle.windows.signCommand` in `src-tauri/tauri.conf.json`. Keep the certificate and its password out of the repo.

Still to add: linting for TypeScript.
