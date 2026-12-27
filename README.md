# চা-নাস্তা (Cha-Nasta)

**মামলা যত, চা-নাস্তা তত!**

A satirical 3D traffic-duty arcade game set in a fictional Dhaka. You are the traffic officer. One duty lasts eight real minutes, which is eight hours on the game clock. Stop vehicles, read their papers, write cases, chase the ones that run, and keep the streak alive. You can also write a fake case, but if a news van's camera records it, the duty is over and the score is zero.

It runs in the browser on phones, tablets and computers, in Bangla (default) or English. All money is fictional game points.

- [DEPLOYMENT.md](DEPLOYMENT.md): putting it online with Vercel and Upstash, step by step in Bangla
- [FEATURE_STATUS.md](FEATURE_STATUS.md): every requested feature and its real state
- [TEST_REPORT.md](TEST_REPORT.md): what was tested, how, and what was not

## Controls

| Action | Keyboard | Touch |
|---|---|---|
| Move / steer | W A S D or arrows | joystick / steering buttons |
| Stop a vehicle, or brake | Space | hand / brake button |
| Inspect papers | E | desk button |
| Issue the case | F | desk button |
| Fake case | hold G | hold the button |
| Let the vehicle go | X | desk button |
| Whistle | Q | whistle button |
| Get on or off the motorcycle | R | motorcycle button |
| Run / accelerate | Shift | run button / throttle button |
| Siren | H | siren button |
| Tea and snacks | T, then 1–8 | tea cup |
| Camera | C | |
| Pause | Esc | pause button |

Keys can be changed in Settings. There is a left-handed touch layout.

## Technology

TypeScript, Vite, Three.js (WebGL 2), hand-written vehicle physics and traffic, Web Audio synthesis, IndexedDB and LocalStorage, a service worker, Vercel Functions and Upstash Redis. No game engine, no UI framework, no downloaded art or audio.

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

`npx tsx scripts/sim-report.ts classic` plays complete duties with a scripted player on every map and prints a balance report.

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
- `POST /api/score` receives a short list of scoring events. The server replays it with the same rules module the game uses ([`shared/scoring.ts`](shared/scoring.ts)) and accepts only an exact match within the limits and the real elapsed time.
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
src/rendering   procedural models, city mesh, lighting, camera, effects
src/audio src/ui src/input src/storage src/data
tests/unit tests/server tests/e2e
```

## Licence

Code and original assets: [MIT](LICENSE). Libraries and fonts: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
