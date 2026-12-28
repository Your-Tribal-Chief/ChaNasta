# চা-নাস্তা (Cha-Nasta)

**কামাই করেন, ধরা খাইয়েন না!**

A satirical 3D arcade game about a traffic officer in a fictional Dhaka. There is no clock: you earn until you get caught. Write honest cases, or press and hold for "tea money" and hope that no TV van, vlogger, drone or passer-by with a phone is looking. Chase thieves, wave through (or book) a VIP convoy, pretend to be asleep, keep your motorcycle from being stolen, and outrun an angry crowd.

Play it: <https://chanashta.vercel.app>

It runs in the browser on phones, tablets and computers, in Bangla (default) or English. Every person, organisation and taka in it is invented. The money is game points.

- [CHANGELOG.md](CHANGELOG.md): what changed in each version
- [FEATURE_STATUS.md](FEATURE_STATUS.md): every requested feature and its real state
- [TEST_REPORT.md](TEST_REPORT.md) and [BALANCE_REPORT.md](BALANCE_REPORT.md): what was tested and measured, and what was not
- [REGRESSION_CHECKLIST.md](REGRESSION_CHECKLIST.md): bugs found in 2.0, their causes, and the test that guards each fix
- [AUDIO_ASSETS.md](AUDIO_ASSETS.md): how the voices were made, and how to add your own
- [DEPLOYMENT.md](DEPLOYMENT.md): Vercel and Upstash, step by step in Bangla

## How a run works

| | |
|---|---|
| **Score** | treasury (honest work) + Mama's bank (corruption) + bonuses |
| **Caught** | the last deal is void, everything earned before it stays, and the run is ranked |
| **It ends when** | a camera records a whole misdeed, the crowd surrounds you, or job security reaches zero |
| **It never ends because of** | a crash, a lost chase, a wrong paper, rain or a stolen bike |
| **Leaderboard** | your best single run. Earnings are never added up |

The old eight-minute game is still there as "ক্লাসিক ৮ মিনিট" and "টানা ডিউটি", with its own rules and rankings.

## Controls

| Action | Keyboard | Touch |
|---|---|---|
| Move, or steer the bike | W A S D or arrows | joystick; push it all the way to run |
| **বাঁশি**: stop a vehicle, clear a jam, make a thief stumble | Q (or Space) | whistle |
| **মামলা**: book, arrest, stop a convoy | F | red button |
| **চা-নাস্তা**: tea money or a fake case. Hold; let go to cancel | hold G | hold the brown button |
| **ধাওয়া**: get on, get off or call the bike | R | blue button |
| Size of a fake case, or an answer | 1 to 4; hold for a crooked answer | tap; hold for a crooked answer |
| Papers / let go | E / X | on the card |
| Baton | B | appears when somebody is close |
| Tea and snacks | T | tea cup |
| Siren | H | appears on the bike |
| Camera: look back / centre / distance | hold V / Z / C | drag, or the round target button |
| Pause | Esc | pause button |

While a question, papers or a phone call is open, the other buttons are put away and only the answers work.

Keys can be changed in Settings. There is a left-handed layout, and a quiet screen with fewer pop-ups.

## Technology

TypeScript, Vite, Three.js (WebGL 2), hand-written vehicle physics and traffic, Web Audio synthesis, IndexedDB and LocalStorage, a service worker, Vercel Functions and Upstash Redis. No game engine, no UI framework, no downloaded art. The 186 spoken lines are synthetic speech made for this game.

The whole simulation runs on the player's device at a fixed 60 steps per second. The server only issues a ranked session, checks the result and stores the ranking.

## Local development

Node.js 22 or 24.

```bash
npm ci
npm run dev        # http://localhost:5173, API included
npm test           # unit and server tests (needs redis-server on PATH)
npx playwright install chromium
npm run test:e2e   # browser tests, builds first
```

`npx tsx scripts/balance.ts 2 900` plays survival with nine scripted habits on every map and prints the balance figures. `npx tsx scripts/sim-report.ts classic` does the same for the old mode. `npx tsx scripts/ranked-check.ts` sends simulated runs through the real server code into a temporary local Redis and compares the board with what was played. It never touches a remote database.

## Environment

Nothing is required. Without a database the game is fully playable and the ranking page says it is not connected.

For the online ranking the server needs `KV_REST_API_URL` and `KV_REST_API_TOKEN`, which the Vercel Marketplace adds by itself, or `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. See [.env.example](.env.example). Never give them a `VITE_` prefix.

## Production build

```bash
npm run build      # type-check, then dist/
npm run preview    # serves dist/ with the API on http://localhost:4173
```

## Vercel and the database

Import the repository into Vercel and deploy; `vercel.json` holds the settings. Then create a free Upstash Redis database from the project's Storage tab, connect it, and redeploy once. [DEPLOYMENT.md](DEPLOYMENT.md) has every step.

## How the ranking stays honest

- A player is a random 256-bit token in an HttpOnly cookie. Redis stores only its hash. There is no login and no device fingerprinting.
- Clearing browser data, private browsing, another browser or another domain means a new identity.
- `POST /api/session/start` issues a one-time run bound to player, mode, map and shift.
- `POST /api/score` receives a short list of scoring events. The server replays it with the same rules module the game uses ([`shared/survival.ts`](shared/survival.ts), or [`shared/scoring.ts`](shared/scoring.ts) for the old modes) and accepts only an exact match within the limits and the real elapsed time. A survival run must also end with one valid ending.
- Version 2 has its own boards (`cn:lb:v2:…`). The version 1 boards were not changed or deleted and can still be opened as "সিজন ১".
- A friend challenge made from a ranked run is stored by the server and shown as verified. Any other challenge link is labelled as unchecked.
- The board shows everybody first and asks who you are second. Rank and list come from one reading. A run that could not be sent is kept on the device, tried again, and listed with the reason.
- Rankings are separate per mode. Days reset at midnight in Dhaka and weeks on Friday, by key name, with no cron job.

A game that runs in the browser cannot be made cheat-proof. These checks stop impossible, repeated and edited scores, not a determined cheat who fakes a plausible run.

## Project structure

```
api/        Vercel Functions, thin wrappers
server/     identity, ranking, validation, security
shared/     rules, scoring, schemas and Dhaka time, used by game and server
src/game        game loop, world, duty clock
src/world       road graph, city layout, traffic, signals, pedestrians
src/systems     player, chase, case, documents, journalists, missions, bosses, events
src/survival    witnesses, director, crime, crowd, VIPs, street events
src/rendering   procedural models, city mesh, lighting, camera, effects
src/audio src/ui src/input src/storage src/data
tests/unit tests/server tests/e2e
```

## Licence

Code and original assets: [MIT](LICENSE). Libraries and fonts: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
