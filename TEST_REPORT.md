# Test report

Version 2.1.0, run on 28 December 2026 in a Linux container with two CPU cores and **no graphics card**. Node.js 22.24 and 24.24, Chromium with software WebGL, phones emulated by Playwright.

| Suite, on the released files | Tests | Passed | Failed |
|---|---|---|---|
| Unit and server, `npm test`, Node 22 | 194 | 194 | 0 |
| Same suite on Node 24 | 194 | 194 | 0 |
| Browser, `npm run test:e2e`, one full run without retries (48 minutes) | 108 | 108 | 0 |
| The two tests that failed in the 2.0 review, five times each with an empty browser cache | 10 | 10 | 0 |
| The same with a warm cache | 10 | 10 | 0 |

`npm ci`, `npm run typecheck` and `npm run build` finish without errors. The 108 browser tests are the 59 from 2.0 and 49 new ones. Root causes and the test that guards each fix are in [REGRESSION_CHECKLIST.md](REGRESSION_CHECKLIST.md).

### Earlier full runs of this version

The table shows the fourth full run. The three before it were not clean, and this is why:

| Run | Failed | In the game | In the tests |
|---|---|---|---|
| 1 | 10 of 108 | Messages covered the small map on narrow phones | Port used twice, buttons gone because the automatic retry had been quicker, boxes measured at different moments, a memory count that included vehicles seen for the first time |
| 2 | 2 of 108 | | One test did not press "again" where the game waits ten minutes, and one depended on a VIP turning up in time |
| 3 | 1 of 108 | A VIP's payment was often not announced | |

No check was removed. The memory test became stricter: after everything has been drawn once, 20 further restarts may add nothing at all. After the last change to the game, everything was run again from the beginning.

## One list for everybody

Separate browsers with separate cookies, one shared local Redis:

- A scores ৳40,000, B ৳55,000, then A ৳25,000 and ৳65,000. A, B and a stranger who has never played all see A ৳65,000 in first place and B ৳55,000 in second, also after a reload. A and B see themselves marked, the stranger sees nobody marked. A's own career shows ৳130,000. Nobody appears twice.
- The same with equal scores and equal names: two rows, each player marked only on their own.
- The list is read empty before the first run and again right after it. This failed in 2.0.
- A rank outside the first hundred, an empty day, a stale copy, and every request slowed down in turn.
- Answers 400, 401, 403, 409, 410, 422, 429 and 503, no connection, a lost answer, a page closed while sending, a second tab, two quick starts.
- An ordinary run played through the buttons of the shipped build, without any test access.

`scripts/ranked-check.ts` sent simulated runs of all habits, modes and maps through the real server code: 144 runs, of which 124 finished and 20 were still going after seven minutes. 112 were accepted, 12 had earned nothing and were not sent, **0 were rejected**. All 88 players with a score were on the board with their best run.

## A phone-sized screen, before and after

Same seeds, 360×800, four scripted runs of one minute each. Share of samples in which the state was seen:

| | 2.0 | 2.1 |
|---|---|---|
| Text on top of other text | 26 to 41% | 4 to 7% |
| More than three texts at once | 14 to 31% | 2 to 9% |
| Most texts at once | 9 | 4 |
| Text on a panel | up to 1.3% | 0% |

Without graphics, 25 seeds of 90 seconds: two demands at the same time fell from 6.6% of the time to 0.7%.

Software drawing reached 11 to 14 pictures a second in these runs. **That says nothing about a real phone.**

Sizes tested with touch: 360×800, 390×844, 412×915, 800×360, 844×390 and 915×412. With mouse and keyboard: 1366×768 and 1920×1080. Measured on each: nothing off screen, nothing on top of a button, dialogs own the screen from their first picture, and each tap does its own action once.

## Covered since version 2

**Survival rules.** The run has no time limit. Each ending fires once. Money from before a Game Over stays and the last deal is void. Treasury, bank and extras add up to the score once each. Letting go of the button pays nothing. Witnesses need a clear view, and a wall or bus blocks it. Every street event, snack, VIP answer and crowd stage was started and finished, and thieves were arrested, sold and let go. The eight criminal kinds share that code and were not each tested by name. Damaged or extended ledgers are refused.

**Leaderboard.** Single runs of ৳40,000, ৳25,000 and ৳65,000 leave one entry of ৳65,000. A lower later run changes nothing. Also covered: ties, the week change on Friday 00:00 in Dhaka, separate modes and seasons, old clients, repeated and simultaneous submissions, rank beyond 100, names that look like code, challenge links, and a lost connection.

**Voices.** All 186 lines have a real, non-empty file. No line repeats until its group has been used up. The browser test measures that a clip really plays, one at a time, while other sounds get quieter.

**Upgrade.** A version 1 save keeps its career, bests and settings. A new deployment replaces the old files.

**Simulation.** 216 runs without errors, see [BALANCE_REPORT.md](BALANCE_REPORT.md).

## Covered since version 1

Time and the day cycle in the classic modes, documents, bosses, ambulance, chases, all 12 maps, identity and cookies, altered scores, cross-site posts, floods, no database and outages, every menu page, touch and keyboard play, left-handed layout, a lost graphics context, sound and mute, card download, two tabs, offline play, and a search of the shipped files for credentials and test hooks.

Two real-time ranked duties of 480 seconds were played through the real API handlers for version 1. That was not repeated for version 2, whose finished runs were speeded up in a test build.

## Production build

```
dist/assets/*.woff2 (6 files)    225.51 kB
dist/assets/index-*.css           58.08 kB │ gzip:  13.44 kB
dist/assets/index-*.js         1,151.51 kB │ gzip: 345.38 kB
dist/audio (186 clips)              2.1 MB, loaded one by one when needed
```

The shipped files were searched for credentials and test access: none.

## Not tested

- **No physical phone or tablet, no Safari, no Firefox, no in-app browser.** All results come from Chromium. A list to go through by hand is in [REGRESSION_CHECKLIST.md](REGRESSION_CHECKLIST.md).
- **Frame rate** on real hardware. Choose Low graphics if a phone struggles.
- **Writing to the public leaderboard.** No test score was sent there. Reading it was checked after the release.
- **Upstash's cloud.** The server tests used a real Redis server and the real Upstash client, joined by a small local bridge.
- **How the voices sound to a person**, and balance with real players.
- **Vibration, fullscreen, the share sheet and home-screen installation** on real devices.

## Known limitations

- Another player sees a new score after up to about 30 seconds, because Vercel keeps a copy of the list for a short time. Your own run shows at once.
- If the connection is missing when a run starts, that run cannot be ranked. The report says so.
- Clearing browser data, private browsing, or changing browser or domain creates a new anonymous player.
- No browser game can be made fully cheat-proof. The server rejects impossible, altered and repeated scores, but a determined cheat could still submit a plausible one.
- Flyovers and the metro line are scenery; you cannot drive on them.
- About 140 older driver lines have no recording. They use a Bangla voice on the device, or a murmur with subtitles.
- The production bundle is one JavaScript file of about 1.15 MB (0.35 MB compressed), above Vite's default size warning.
