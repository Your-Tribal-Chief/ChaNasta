# Regression checklist

Bugs that were reproduced in 2.0, why they happened, and the test that fails if they return. Run `npm test` and `npm run test:e2e` before every release.

## Confirmed causes

| # | What players saw | Cause | Fix | Guarded by |
|---|---|---|---|---|
| 1 | "Submitted, rank #1" together with "nobody has played", or only their own score | The public list carried `stale-while-revalidate=60`. Chrome itself obeyed it: a list read before the run was shown again after it, although the server already had the score. Vercel's cache could add up to 80 s for strangers | Browsers must ask every time. Only Vercel's cache keeps a copy, for 10 s, and serves it for at most 20 s more. After a run the list is read past every cache | `ranking.spec`: a list that was empty before the run · `release21`: headers |
| 2 | Own rank and list disagreed | They were two requests answered at different moments | One script reads both at once. A row is marked "আপনি" only when the server says so, never by comparing names or scores | `ranking.spec`: same name and same score, stale copy · `release21` |
| 3 | A new name disappeared or never appeared | Renaming only worked after a first score, each finished run wrote its older name back, and a rename without an identity still answered "ok" | A rename always counts, a run only fills an empty name, and a missing identity is an error the game repairs | `ranking.spec`: names · `release21` |
| 4 | Runs stayed local for no visible reason | A forgotten second tab held a lock | Survival no longer needs the lock; the server gives each player one open run at a time | `ranking.spec`: a second tab |
| 5 | A short first run was never ranked | A server answer after 11 seconds, or after "again" was pressed, was thrown away | Every run keeps its own request, and a late answer still counts within the rules | `ranking.spec`: a late session, two starts |
| 6 | Unsent runs vanished | Every refusal was treated as final, and a repeated submission after expiry was called expired | Each refusal has its own reason and its own handling. A repeat always gets the first answer | `ranking.spec`: 400 to 503, lost answer, closed page · `release21` |
| 7 | Career or name went back after a reload | An older copy in IndexedDB could replace a newer one in localStorage | Saves are numbered and the newest wins | `ranking.spec`: reload in the middle of a submission |
| 8 | Text on text, buttons under dialogs | Five independent message systems shared the same corner | One queue with an order of importance, and fixed zones per screen shape | `controls.spec`: a question owns the screen, forty busy seconds · `survival.spec`: all eight sizes |
| 9 | A tap or key did something unintended | Dialogs left the other buttons alive, F and G had hidden default answers, and one touch was enough for a bribe | One list of allowed actions drives buttons, labels and keys. Crooked answers are held | `controls.spec`: holds, keys, a finger that can no longer be there · `focus.test` |
| 10 | Several demands at once | The director looked only at the clock | New trouble waits for free hands. Clocks behind a dialog stand still. A camera is never held back | `focus.test` · `monkey.test` |
| 11 | Officer or car out of view while deciding | One camera position for all screens | The camera aims at the free part of the screen | `controls.spec`: the first car on every map |
| 12 | Messages stuck on slow phones | Their time was counted in drawn frames | They follow the real clock | `survival.spec`: thief, VIP, nap |
| 13 | A VIP's ৳50,000 arrived without a word. Found during the 2.1 tests, about one time in three | The payment was queued as "a chance", behind any older remark, and expired there | It ranks as the result of the player's own action and comes first | `survival.spec`: thief, VIP, nap, with an older message forced in at the same moment |

## Suspected, not confirmed

| Suspicion | Result |
|---|---|
| Vercel's cache alone causes the empty list | No. It happened without Vercel. It could have made the delay longer for strangers |
| Scores are lost in Redis | No. The row was there each time the list looked empty |
| Honest runs are refused by the server | None of 144 simulated runs was refused |

## Before a release

1. `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e`, all without failures and without retries.
2. `npx tsx scripts/ranked-check.ts`: no rejected runs, every player correct.
3. After the push: compare the asset names on the live site with `dist/`, open the board, and open the site once in a browser that had the previous version.
4. Never send a made-up score to the public board.

## By hand on real devices

Not done yet for 2.1. No physical phone was available.

| Check | Android Chrome | iPhone Safari | Facebook / Messenger / Instagram browser |
|---|---|---|---|
| Menu, first run and Game Over fit with the address bar shown | ☐ | ☐ | ☐ |
| Hold the brown button while steering; letting go cancels | ☐ | ☐ | ☐ |
| No long-press menu, text selection or page zoom during play | ☐ | ☐ | ☐ |
| Rotate during a question | ☐ | ☐ | ☐ |
| Voice and sound start after the first tap; the silent switch is respected | ☐ | ☐ | ☐ |
| Switch to another app and back; the game is paused | ☐ | ☐ | ☐ |
| Finish a run, choose a name, find it on another phone | ☐ | ☐ | ☐ |
| Airplane mode: play, finish, reconnect; the run is submitted | ☐ | ☐ | ☐ |
| Add to the Home Screen and open offline | ☐ | ☐ | – |

In-app browsers keep their own cookies, so somebody who moves from Messenger to Chrome is a new player there.
