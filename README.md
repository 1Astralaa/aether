# Aether

A private, minimalist game launcher for Windows. It will bring Steam, Epic, GOG and Xbox games into one library, with playtime, achievements, collections and price comparison. No accounts, no tracking. A personal project at an early stage.

## What works now

- **Library:** the Steam games installed on this PC, on every drive, using pictures Steam has already saved. You can search and sort them. Programs from Steam, such as Blender, are listed under Apps.
- **Game page:** size, when it was last played and who can see you play.
- **Play:** asks Steam to start the game.
- **Home:** a greeting and your most recently played games.
- **Store:** real games and UK prices from Steam, Epic, GOG and Xbox. While Online, they load by themselves, with more as you scroll, and typing a name searches the stores. Each game opens in a panel with its description, pictures and price at every store that sells it. Buy opens the store’s own page in your browser. Epic only shares its free games. These routes are unofficial, so a store may stop working if it changes something.
- **Settings:** scan this PC again, see anything that was skipped and choose a theme. It also lists every connection Aether has made.
- **Themes:** 12 to choose from, or Match Windows to follow its dark or light setting. Aether remembers your choice.
- **Zoom:** from 50% to 200%, in Settings or by holding Ctrl and pressing + or −, or turning the mouse wheel. Ctrl and 0 resets it. Aether remembers it.
- **Offline switch:** Aether opens Online, and connects only to the stores to show games, prices and pictures. Switching to Offline blocks every connection it could make, and Aether remembers that choice.
- **Changelog:** every finished version, with what changed.

Aether only reads Steam's files and never changes them. Starting a game makes no connection from Aether itself, though Steam goes online as usual when it starts a game.

It also shows the playtime and achievements Steam has saved on this PC.

Not built yet: finding Epic, GOG and Xbox games on this PC, Aether’s own playtime timing, favourites, collections and signing in to stores.

## Try it

You need [Node.js](https://nodejs.org) 22.13 or newer. In this folder, run:

```
npm install
npm start
```

To make a folder with `Aether.exe` in it, which runs without Node.js, run `npm run build` and look in `release`.

To see Aether filled with invented games, run `npm run preview` and open the address it shows.

`SPEC.md` says what Aether will do. `CLAUDE.md` has the rules for building it.
