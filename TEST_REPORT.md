# Test report

Run on 27 December 2026 in a Linux container with two CPU cores and **no graphics card**, Node.js 22 and Chromium with software WebGL.

| Suite | Tests | Passed | Failed |
|---|---|---|---|
| Unit and server, `npm test`, Node 22 | 93 | 93 | 0 |
| Same suite on Node 24 | 93 | 93 | 0 |
| Browser, `npm run test:e2e` | 32 | 32 | 0 |

## What the tests cover

**Time.** 480 active seconds are eight game hours. Day ends at 18:00 and night at 06:00. 479.99 s does not finish a duty and 480 s does. The result is the same at different frame rates. Pausing uses no duty time, and no power-up changes the limit.

**Game Over.** A legitimate case in front of a camera is safe. A fake case is safe when no camera is near, when the camera is out of range or facing away, or when a bus blocks the view. A recorded one ends the duty at once with a zero score. An unsupported extra charge counts as fake. Crash, empty stamina, zero reputation, a failed chase and a wrong paper never end it. At the final bell only one ending fires. Quitting submits nothing.

**Gameplay.** Walking, riding, mounting, stopping, signals, visible offences, documents, phone calls, the eight bosses, the ambulance and its gate, every event, scoring, streaks, power-ups, 141 driver lines, and all 12 maps with connected and different roads.

**Identity and ranking.** Personal bests, ties, equal scores, duplicates, 12 simultaneous submissions, two players with one name, renaming, reset, top 100, rank beyond 100, Dhaka midnight, the Friday week, separate modes, daily challenge, altered or impossible scores, another player's session, expired sessions, cross-site posts, oversized bodies, floods, no database, and an outage followed by a retry.

**Browser.** First visit and return, every menu page, settings after a reload, five screen sizes, touch and keyboard play, pause, news sequence, practice, all six modes to the final bell, all 12 maps drawn, repeated restarts without growing memory, a lost graphics context, sound output and mute, left-handed layout, card download, two tabs, cookie flags, offline play, update after a new deployment, and a search of the shipped files for credentials and test hooks.

## Two real-time ranked duties

Two browsers played complete duties at normal speed at the same time, driven by a scripted player, using the real API handlers. Both lasted 480 seconds (measured 479.2 and 480.0) although the software renderer managed only 5 frames per second. Both scores were accepted and both appeared in the ranking in the right order.

A duty that the test had speeded up was rejected by the server as too fast, as intended.

## Balance runs

A scripted player completed simulated duties on every map by day and night, and in other modes. Every duty lasted exactly 28,800 steps, and the server-side replay matched the game's score. Early runs exposed gridlock at the Mirpur 10 roundabout, which was fixed.

## Production build

`npm run build` succeeds.

```
✓ 65 modules transformed.
dist/index.html                    2.10 kB │ gzip:   0.87 kB
dist/assets/*.woff2 (6 files)    225.51 kB
dist/assets/index-*.css           34.42 kB │ gzip:   8.57 kB
dist/assets/index-*.js           912.34 kB │ gzip: 270.38 kB
```

The whole site is about 1.3 MB on disk.

The official Vercel CLI builder (`vercel build`) was also run offline on a clean copy and finished without errors. It produced the static site and four functions. Three of those functions (ranking, own profile, session start) were then called directly, with and without a database, and answered correctly.

## Not tested

- **No physical device.** Phone and tablet results come from Chromium with emulated screens and touch. iPhone Safari itself was not run; the "iPhone-style" test only has that screen size.
- **Frame rate.** Without a graphics card the 30 and 60 FPS targets could not be measured. Try the game on a real phone, and choose Low graphics if needed.
- **Upstash's cloud.** The server tests used a real Redis server and the real Upstash client, joined by a small local bridge.
- **A live Vercel deployment.** This needs the owner's account.
- **Bangla speech, vibration, fullscreen, the share sheet and home-screen installation** on real devices.
- **Sound quality.** The tests confirm there is sound, not that it is pleasant.

## Known limitations

- Flyovers and the metro line are scenery; you cannot drive on them.
- Bangla speech depends on a voice installed on the device. Without one, drivers murmur and the subtitles carry the words.
- No browser game can be made fully cheat-proof. The server rejects impossible, altered and repeated scores, but a determined cheat could still submit a plausible one.
- Clearing browser data, private browsing, or changing browser or domain creates a new anonymous player.
- The production bundle is one JavaScript file of about 0.9 MB (0.27 MB compressed), above Vite's default size warning.
