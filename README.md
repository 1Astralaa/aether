# Aether

A private, minimalist game launcher for Windows. It will bring Steam, Epic, GOG and Xbox games into one library, with playtime, achievements, collections and price comparison. No accounts, no tracking. A personal project at an early stage.

## What works now

- **Library:** the Steam games installed on this PC, on every drive, using pictures Steam has already saved. You can search and sort them. Programs from Steam, such as Blender, are listed under Apps.
- **Game page:** size, when it was last played and who can see you play.
- **Play:** asks Steam to start the game.
- **Home:** a greeting and your most recently played games.
- **Store:** lists Steam, Epic, GOG and Xbox, with how many of your games came from each. It can’t check prices or open the stores yet.
- **Settings:** scan this PC again, see anything that was skipped and choose a theme. The connection list is there but empty, because nothing in this version uses the internet yet.
- **Themes:** 12 to choose from, or Match Windows to follow its dark or light setting. Aether remembers your choice.
- **Zoom:** from 50% to 200%, in Settings or by holding Ctrl and pressing + or −, or turning the mouse wheel. Ctrl and 0 resets it. Aether remembers it.
- **Offline switch:** Aether always opens Offline, which blocks every connection it could make. You can switch it to Online, but nothing uses that yet.
- **Changelog:** every finished version, with what changed.

Aether only reads Steam's files and never changes them. It makes no connections itself, though Steam goes online as usual when it starts a game.

Not built yet: Epic, GOG and Xbox, playtime, favourites, collections, signing in to stores and prices.

## Try it

You need [Node.js](https://nodejs.org) 22.13 or newer. In this folder, run:

```
npm install
npm start
```

To make a folder with `Aether.exe` in it, which runs without Node.js, run `npm run build` and look in `release`.

To see Aether filled with invented games, run `npm run preview` and open the address it shows.

`SPEC.md` says what Aether will do. `CLAUDE.md` has the rules for building it.
