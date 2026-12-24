# Aether

A private, minimalist game launcher for Windows. It shows Steam, Epic, GOG and Xbox games in one library, plus any .exe the owner adds. It is a personal project for one person on one PC, not a commercial product.

- `SPEC.md` says what to build and in what order. Read the parts for the current stage before writing code.
- `reference/concept/index.html` is the approved design as a working prototype. `reference/screenshots/` shows each page.
- The prototype is for look, wording and behaviour only. Its games, prices, achievements and accounts are invented. Don't copy its code structure or `support.js` into the app, and never ship its sample data.

## Rules that must never be broken

1. **No tracking.** No analytics, telemetry, crash reporting or update pings. Turn off any that a dependency has.
2. **Offline means offline.** Aether starts Online, which the owner chose on 24 December 2026, and remembers if they switch it to Offline. While Offline, Aether makes no network requests at all.
3. **One way out.** Every request goes through the network gate in `src/main/net/`. The gate checks the switch and writes to the activity list. No other code may call `fetch`, `http`, `https`, `net` or a library that does.
4. **Never handle passwords.** Sign-in happens on the store's own page. Never read, log or store a password, sign-in code or card number.
5. **Secrets stay out of the repo.** API keys and session tokens are encrypted with Electron `safeStorage` in the app's data folder. Never put them in code, logs, tests or commits.
6. **Read only.** Never change, move or delete a store's files, the registry or a game's files. Removing something from Aether only removes Aether's own record.
7. **Launch safely.** Start programs with an argument array, never a shell string. Only launch a file the owner added or one a store's own records point to.
8. **Don't buy anything.** Aether opens the store's own checkout. It never fills in or submits a payment.
9. **Respect the stores.** No bypassing DRM, no pirated sources, no getting round sign-in checks or rate limits.

If a task seems to need one of these broken, stop and explain.

## Tech

- Electron, TypeScript (strict), React and Vite
- SQLite for storage, in the app's data folder, through Node's built-in `node:sqlite`
- Vitest for tests
- Plain CSS with the theme variables from `SPEC.md`. No UI component library.

Use current stable versions. Ask before adding a dependency that isn't listed here, and say why it's needed.

### Structure

```
src/main/        Windows access: files, registry, launching, database
  net/           the network gate and activity list
  stores/        one folder per store: steam, epic, gog, xbox
  playtime/
src/preload/     the small typed bridge between main and renderer
src/renderer/    the interface
src/shared/      types used by both sides
tests/fixtures/  made-up store files for tests
preview/         the interface in a browser with invented games, never part of the app
```

### Electron security

- `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`
- The renderer never touches files, the registry or the network. It asks through the preload bridge.
- Check every value that crosses the bridge in the main process.
- Use a strict Content Security Policy. Bundle the Geist font, don't download it.
- Store pages open in their own window with a separate session for each store, no preload script and no access to Aether.

## Code

- Every store implements the same `StoreAdapter` interface, so one failing never breaks the others.
- Treat every store file as untrusted. A missing, locked or damaged file is skipped with a readable message, not a crash.
- Scanning and network work must never freeze the window.
- Write tests for parsers, playtime sums, achievement grouping and the network gate. Use made-up fixtures, not the owner's real files.
- Change the database only through numbered migrations. Never drop the owner's data.

## Design

- Match the concept: neutral, minimal, one typeface (Geist), colour mostly from game art.
- The menu buttons are curved rectangles, top left. Changelog is top right. The top bar stays put while the page scrolls.
- Colours come only from the theme variables, so all 12 themes keep working. Check each new screen in Dark, Light and High contrast.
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

Every finished stage gets a version and a unique two-word name, such as "Full Shelf". Record it in `CHANGELOG.md` and in the app's Changelog page: version, name, date, one-line summary, short list of changes and a screenshot. Don't reuse a name from the list in `SPEC.md`. The real app starts at v0.1, and v1.0 is the first version with every stage done.

## Commands

```
npm install             set up
npm run dev             run Aether while working on it
npm start               build Aether and run it
npm test                run the tests
npm run check           check types
npm run preview         open the interface in a browser with invented games
npm run preview:file    make that preview as one file, in preview-dist/
npm run build           make the Windows app folder, in release/
```

Still to add in stage 1: linting.
