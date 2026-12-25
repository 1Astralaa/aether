# Aether

A private, minimalist game launcher for Windows. It will bring Steam, Epic, GOG and Xbox games into one library, with playtime, achievements, collections and price comparison. No accounts, no tracking. A personal project at an early stage.

## What works now

- **Library:** the Steam, Epic, GOG and Xbox games installed on this PC, on every drive, using pictures the stores have already saved. A game installed from two stores is one card. You can search and sort them, and filter by store and by what is installed. Programs from Steam, such as Blender, are listed under Apps.
- **Game page:** size, when it was last played and who can see you play.
- **Play:** asks Steam, Epic or Windows to start the game. GOG games start by themselves, without GOG Galaxy.
- **Home:** a greeting and your most recently played games.
- **Store:** real games and UK prices from Steam, Epic, GOG and Xbox. While Online, they load by themselves, with more as you scroll, and typing a name or a tag such as “co-op roguelike” searches the stores. Tags can also be chosen from a list. Each game opens in a panel with its description, pictures and price at every store that sells it. Buy opens the store’s own page in your browser. Epic only shares its free games. These routes are unofficial, so a store may stop working if it changes something.
- **News:** Aether’s own latest update, then the sales on now at each store, with some of the reduced games and when they end. Steam also gives the sale’s name and picture. Aether only checks when you open News, and keeps the answer for 6 hours.
- **Steam account:** connect Steam in Settings with a free key from Steam, and the games you own but haven’t installed join the library, with Install handing over to Steam. Aether encrypts the key with Windows and sends it only to Steam. Disconnect deletes it.
- **Settings:** scan this PC again, see anything that was skipped and choose a theme. It also lists every connection Aether has made.
- **Themes:** 12 to choose from, or Match Windows to follow its dark or light setting. Aether remembers your choice.
- **Zoom:** from 50% to 200%, in Settings or by holding Ctrl and pressing + or −, or turning the mouse wheel. Ctrl and 0 resets it. Aether remembers it.
- **Offline switch:** Aether opens Online, and connects only to the stores to show games, prices and pictures, and to check your Steam games if you connect Steam. Switching to Offline blocks every connection it could make, and Aether remembers that choice.
- **Changelog:** every finished version, with what changed.

Aether only reads the stores' files and never changes them. Starting a game makes no connection from Aether itself, though Steam goes online as usual when it starts a game.

It also shows the playtime and achievements Steam has saved on this PC.

Not built yet: Aether’s own playtime timing, favourites, and collections.

## Rust and Electron

Aether is moving from Electron to Rust. The Rust version is in `src-tauri/` and does everything above. The Electron version stays here until the new one has been tried on a real PC.

- **Your things come with you.** The first time it opens, the Rust version copies your theme, zoom, Online or Offline choice, saved prices and Steam connection. It only reads the old ones, so the Electron version carries on working.
- **Windows draws the title bar,** and the window opens where you left it.
- **One thing Aether can't switch off.** The pages are drawn by Windows’ own web engine, WebView2, and Microsoft makes it send some diagnostics. Aether turns off its crash reports, web address checks and background connections, and blocks it from finding any website.

## Try it

Run `Aether_0.14.1_x64-setup.exe`. If this PC’s copy of WebView2 is missing or too old, the setup gets it from Microsoft. It installs for you only, without needing an administrator, and you can remove it in Windows Settings under Installed apps. It isn't signed yet, so Windows warns that the publisher is unknown.

To make that installer yourself, see the commands in `CLAUDE.md`.

### The Electron version

You need [Node.js](https://nodejs.org) 22.13 or newer. In this folder, run:

```
npm install
npm start
```

To make a folder with `Aether.exe` in it, which runs without Node.js, run `npm run build` and look in `release`.

To see Aether filled with invented games, run `npm run preview` and open the address it shows.

`SPEC.md` says what Aether will do. `CLAUDE.md` has the rules for building it.
