# Prompts for building Aether

Paste these into Claude Code one at a time. Open Claude Code in the repo folder on your PC, because Aether needs to see your real games.

Before you start, put `CLAUDE.md`, `SPEC.md`, `PROMPTS.md` and the `reference` folder in the top level of the repo.

**For each stage:**

1. Start a new Claude Code chat and paste the stage's prompt.
2. Read the plan, answer any questions and tell it to go ahead.
3. Test it yourself using the "Test it" list.
4. If something's wrong, describe what you did, what happened and what you expected.
5. Only move on when it works.

Never paste a password or API key into a chat. Aether will have its own box for the Steam key.

---

## Stage 1: Foundation

```
Read CLAUDE.md and SPEC.md in full. Then look at every picture in reference/screenshots, and read reference/concept/index.html for the layout, wording and behaviour. The concept's data is invented, so don't use it in the app.

First, check what's installed on this PC that we need, and tell me exactly how to install anything missing. Then give me a short plan for stage 1 and wait for my go-ahead.

Stage 1 is the foundation:
- The Rust, Tauri, TypeScript, React and Vite project, with the security settings in CLAUDE.md
- A window that matches the concept, with the top bar and pages for Home, Library, Store, Settings, Themes and Changelog. Pages without features yet should say so honestly.
- All 12 themes and Match Windows, remembered after closing
- The SQLite database with numbered migrations
- The network gate and Offline switch, with tests proving that nothing connects while Offline
- The Changelog page, starting with v0.1
- A README, a .gitignore and working commands in CLAUDE.md

Don't scan for games yet.
```

**Test it:** open Aether, try several themes, close it and open it again. Your theme should still be there.

---

## Stage 2: Steam library

```
Read CLAUDE.md and SPEC.md. We're on stage 2: installed Steam games.

Start by looking at how Steam is set up on this PC, reading only. Tell me what you find and whether it matches SPEC.md. Give me a short plan and wait for my go-ahead.

Build:
- The shared StoreAdapter interface, with Steam as the first store
- Finding installed Steam games across every drive, skipping tools and redistributables
- Library cards and the game page from the concept, using art already on this PC
- Play, which starts the game through Steam
- Scan in Settings

This must all work Offline. Leave out anything we can't show honestly yet, such as playtime and achievements. Test the parsers with made-up files, including damaged ones.
```

**Test it:** compare the list with your Steam library. Start two games from Aether.

---

## Stage 3: Playtime

```
Read CLAUDE.md and SPEC.md. We're on stage 3: playtime. Give me a short plan, including how you'll tell that a game is running, and wait for my go-ahead.

Build:
- Timing sessions for games, whether they're started from Aether or from Steam
- Saving as it goes, so a crash or shutdown loses little, and ignoring sleep
- The live timer, the week summary and the 14-day chart from the concept
- Running in the tray, asking me once when I close the window

Write tests for sessions that cross midnight, clock changes, sleep and two games at once.
```

**Test it:** play something for 10 minutes from Aether, then for 5 minutes from Steam. Check both are counted.

---

## Stage 4: More stores

```
Read CLAUDE.md and SPEC.md. We're on stage 4: installed games from Epic, GOG and Xbox.

Check which of these are on this PC, reading only, and compare what you find with SPEC.md. Give me a short plan and wait for my go-ahead.

Add one store at a time, in this order: Epic, GOG, Xbox. Commit each one separately. For a store I don't have, build it with made-up test files and tell me clearly that it hasn't been tested for real.

Then merge games I have in more than one store into one card, with "Play from" on the game page. When you aren't sure two are the same, keep them apart and let me join or split them. GOG games should start without GOG Galaxy where possible.
```

**Test it:** check the games for each store you use, and start one from each.

---

## Stage 5: Organising

```
Read CLAUDE.md and SPEC.md. We're on stage 5: filters, sorting, search, favourites and collections. Give me a short plan and wait for my go-ahead.

Match the concept closely, including the live counts, combined filters, empty messages, editing a collection, and Undo after deleting one. Leave out "closest to 100%" until we have achievements. Everything must be saved, and must stay quick with 1,000 games.
```

**Test it:** make a collection, filter inside it, delete it and undo. Close Aether and check that everything is still there.

---

## Stage 6: Your own files

```
Read CLAUDE.md and SPEC.md. We're on stage 6: adding any .exe as a game or app. Give me a short plan and wait for my go-ahead.

Build the Add a game or app page from the concept, with the Windows file picker, drag and drop, the installer warning, built-in covers, my own picture as a cover, and launch options. Then add editing, removing with Undo, playtime, and the separate Apps group.

Launch options must be passed safely, never through a shell. Removing a game must never touch its files.
```

**Test it:** add a game you downloaded, play it, rename it, remove it and undo. Check the file is still on your PC.

---

## Stage 7: Steam account

```
Read CLAUDE.md and SPEC.md. We're on stage 7: connecting my Steam account. This is the first stage that goes online.

Check Steam's current Web API documentation and terms first. Tell me anything that differs from SPEC.md. Give me a short plan and wait for my go-ahead.

Build:
- A box in Settings for my own Steam API key, stored encrypted, with steps for getting one
- The activity list, showing every connection
- Games I own but haven't installed, with Install handing over to Steam
- My past Steam total, kept apart from Aether's own daily history and never counted twice
- Achievements as shown in the concept, with the grouping rules in SPEC.md
- Sorting by closest to 100%

Never print, log or commit the key. Going Offline must stop everything at once. When it works, show me how the groups turned out on five of my games, so we can see how accurate the rules are.
```

**Test it:** compare a few games' achievements with Steam. Switch to Offline, use Aether for a while and check the activity list doesn't grow.

---

## Stage 8: Other accounts

```
Read CLAUDE.md and SPEC.md. We're on stage 8: my GOG, Epic and Xbox accounts. Don't write code yet.

For each store, research how it can be done today. Tell me in plain language how it works, whether it's official, how likely it is to break, and any risk to my account or under the store's terms. Recommend whether to do it. I'll choose.

Then build only the ones I choose, one at a time, each in its own commit. I sign in on the store's own page in a separate window. Never read or store my password. If a store stops working, the rest of Aether must carry on, with a clear message.
```

**Test it:** connect one store, check its games, then disconnect it and check they leave the library.

---

## Stage 9: Prices

```
Read CLAUDE.md and SPEC.md. We're on stage 9: prices. Don't write code yet.

Compare the price sources in SPEC.md, and any better one. Check that their terms allow personal use and that they cover UK prices in pounds for Steam, Epic, GOG and Xbox. Recommend one, tell me what it would learn about me, and wait for my choice.

Then build prices into the Store page, which the concept calls Prices. Only fetch prices when I ask. Show when they were checked, and say so when a store has no reliable price. Buy opens the store's own page in a separate window with its own session. Aether must never fill in or submit a payment.
```

**Test it:** check three prices against the stores' websites. Open a store page with Buy, but you don't need to buy anything.

---

## Stage 10: Finish

```
Read CLAUDE.md and SPEC.md. We're on stage 10: finishing v1.0. Give me a short plan and wait for my go-ahead.

- Compare every page with the concept and list the differences. Ask me about any that look deliberate.
- Test every page by keyboard, at 100%, 150% and 200% scaling, and in Dark, Light and High contrast.
- Prove the privacy rules: run a full Offline session and show that no part of Aether made a connection. List separately anything Windows' web engine sent, which CLAUDE.md explains.
- Check for secrets in the repo and its history.
- Check speed with 1,000 games, and memory use in the tray.
- Check that the Windows installer keeps my data when I update, and explain any Windows warning I'll see because it isn't signed.
- Update the README and Changelog.

Tell me plainly about anything that isn't finished.
```

**Test it:** install it, use it for a few days, and note anything that annoys you.

---

## Useful prompts at any time

**Something's broken**

```
[What I did]. I expected [this], but [this] happened. Find the cause before changing anything, explain it simply, then fix it and add a test so it doesn't come back.
```

**Picking up again**

```
Read CLAUDE.md, SPEC.md and CHANGELOG.md, and check the recent commits. Tell me which stage we're on, what works and what's left. Don't change anything yet.
```

**Changing the design**

```
I want to change [this]. Tell me what it affects first. After I agree, build it, update SPEC.md to match and add it to the Changelog with a new version and name.
```
