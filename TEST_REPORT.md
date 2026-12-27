# Test report

Version 2.0.0, run on 27 December 2026 in a Linux container with two CPU cores and **no graphics card**, Node.js 22 and Chromium with software WebGL.

| Suite | Tests | Passed | Failed |
|---|---|---|---|
| Unit and server, `npm test`, Node 22 | 155 | 155 | 0 |
| Same suite on Node 24 | 155 | 155 | 0 |
| Browser, `npm run test:e2e`, full run | 59 | 55 | 4 |
| Browser, the four failures after correction | 4 | 4 | 0 |

The full browser suite takes about half an hour here and was not run again from the start after the corrections. Only one line of game text and the tests themselves changed in between.

### The four failures

| Test | Cause | Correction |
|---|---|---|
| Classic duty asks once for a name | The new practice question no longer began with the expected words | Game text |
| 1920×1080 layout | Drawing was so slow that the officer was suspended for standing still during the measurements | Test keeps his job safe while it measures |
| Hold for tea money | The test's prepared scene kept the previous car, which had no offer, so the button wrote a fake case | Test clears the old car. Then passed three times in a row |
| Repeated restarts and GPU memory | The count was compared before every kind of vehicle had appeared once. Over 26 restarts it rose from 72 to 96 and then stayed there | Test now uses 22 restarts and checks that the count levels off |

Eight of the browser tests use touch and screen sizes of 360×800, 390×844, 412×915, 800×360, 844×390, 915×412, 1366×768 and 1920×1080.

## New in version 2

**Survival rules.** The run has no time limit. Each ending fires once. Money from before a Game Over stays and the last deal is void. Treasury, bank and extras add up to the score once each. Letting go of the button pays nothing. Witnesses need a clear view, and a wall or bus blocks it. Every street event, snack, VIP answer and crowd stage was started and finished, and thieves were arrested, sold and let go. The eight criminal kinds share that code and were not each tested by name. Damaged or extended ledgers are refused.

**Leaderboard.** Single runs of ৳40,000, ৳25,000 and ৳65,000 leave one entry of ৳65,000. A lower later run changes nothing. Also covered: ties, the week change on Friday 00:00 in Dhaka, separate modes and seasons, old clients, repeated and simultaneous submissions, rank beyond 100, names that look like code, challenge links, and a lost connection.

**Voices.** All 186 lines have a real, non-empty file. No line repeats until its group has been used up. The browser test measures that a clip really plays, one at a time, while other sounds get quieter.

**Upgrade.** A version 1 save keeps its career, bests and settings. A new deployment replaces the old files.

**Simulation.** 216 runs without errors, see [BALANCE_REPORT.md](BALANCE_REPORT.md).

## Still covered from version 1

Time and the day cycle in the classic modes, documents, bosses, ambulance, chases, all 12 maps, identity and cookies, altered scores, cross-site posts, floods, no database and outages, every menu page, touch and keyboard play, left-handed layout, a lost graphics context, sound and mute, card download, two tabs, offline play, and a search of the shipped files for credentials and test hooks.

Two real-time ranked duties of 480 seconds were played through the real API handlers for version 1. That was not repeated for version 2, whose finished runs were speeded up in a test build.

## Production build

`npm run build` succeeds.

```
✓ 80 modules transformed.
dist/index.html                    2.18 kB │ gzip:   0.88 kB
dist/assets/*.woff2 (6 files)    225.51 kB
dist/assets/index-*.css           52.02 kB │ gzip:  12.23 kB
dist/assets/index-*.js         1,110.81 kB │ gzip: 332.46 kB
dist/audio (186 clips)              2.1 MB, loaded one by one when needed
```

The official Vercel builder (`vercel build`) was run offline on a clean copy and finished without errors: the static site and five functions. Three of them (challenge, ranking, own profile) were then called without a database and answered correctly.

## Not tested

- **No physical device.** Phone and tablet results come from Chromium with emulated screens and touch. Safari was not run.
- **Frame rate.** Without a graphics card the 30 and 60 FPS targets could not be measured. Choose Low graphics if a phone struggles.
- **How the voices sound to a person.** A speech recogniser could read them back (average character error 7%). Nobody has judged the acting.
- **Balance with real players.** The figures come from scripted ones.
- **Upstash's cloud.** The server tests used a real Redis server and the real Upstash client, joined by a small local bridge.
- **Vibration, fullscreen, the share sheet and home-screen installation** on real devices.
- No test score was sent to the public leaderboard.

## Known limitations

- Flyovers and the metro line are scenery; you cannot drive on them.
- About 140 older driver lines have no recording. They use a Bangla voice on the device, or a murmur with subtitles.
- No browser game can be made fully cheat-proof. The server rejects impossible, altered and repeated scores, but a determined cheat could still submit a plausible one.
- Clearing browser data, private browsing, or changing browser or domain creates a new anonymous player.
- The production bundle is one JavaScript file of about 1.1 MB (0.33 MB compressed), above Vite's default size warning.
