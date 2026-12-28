# Balance report

## Version 2.1, 28 December 2026

The rules and amounts did not change. New trouble now waits until the player's hands are free, so there is less of it at once. The same 108 seeds in both versions, stopped at ten minutes, without errors:

| | 2.0 | 2.1 |
|---|---|---|
| Honest, per minute | ৳54,600 | ৳61,700 |
| Mixed risk | ৳61,400 | ৳55,200 |
| Evasive | ৳47,000 | ৳56,000 |
| Fake cases only | ৳76,000 | ৳83,500 |
| Motorcycle only | ৳27,600 | ৳26,100 |
| Danger within 30 s | 94% of runs | 92% |
| Crimes a minute | 2.55 | 2.18 |
| Convoys a minute | 0.85 | 0.75 |
| Random events a minute | 1.67 | 0.93 |

With twelve runs for each habit, differences of this size are partly chance. The shape stayed the same: fake cases pay fastest and end soonest, honest work lasts longest.

The figures below are from version 2.0.

Measured on 27 December 2026 with scripted players on the real simulation, without graphics. Nothing here was sent to a leaderboard. The players press the same buttons a person has and react after a short delay. They are not people, so read the numbers as comparisons.

Reproduce: `npx tsx scripts/balance.ts 2 900 out.json`

## Version 1 against version 2

The same reckless habit in both: write an invented case at every chance, for at most 90 seconds, 12 fixed seeds per map.

| Map | | Runs ended by being caught | Runs with no camera within 40 m | First score |
|---|---|---|---|---|
| Mirpur 10 | V1 | 0 of 12 | 8 | 8.4 s |
| | V2 | 12 of 12, after 34 s on average | 0 | 1.7 s |
| Technical | V1 | 4 of 12 | 2 | 21.1 s |
| | V2 | 12 of 12, after 30 s | 0 | 1.7 s |
| Farmgate | V1 | 2 of 12 | 2 | 16.6 s |
| | V2 | 12 of 12, after 31 s | 0 | 1.7 s |

## Final pass: 216 runs

12 maps, 9 habits, 2 rounds, 216 different seeds, day and night, stopped at 15 minutes. **No errors**, and every ledger replayed to the same score.

| Habit | Survival, median (10th to 90th percentile) | Median score | Per minute | How runs ended |
|---|---|---|---|---|
| Honest | 10:53 (4:37 to over 15:00) | ৳676,430 | ৳67,000 | suspended 19, still going 5 |
| Evasive, takes bribes only when unseen | 8:20 (4:17 to over 15:00) | ৳455,490 | ৳55,000 | suspended 21, still going 3 |
| Thief catcher | 6:38 (3:12 to over 15:00) | ৳264,780 | ৳59,000 | suspended 21, still going 3 |
| Mixed risk | 4:22 (2:19 to 6:30) | ৳247,290 | ৳55,000 | suspended 24 |
| Motorcycle only | 3:34 (2:22 to 5:14) | ৳77,340 | ৳27,000 | suspended 24 |
| Fake cases only | 0:30 (0:19 to 0:51) | ৳36,850 | ৳82,000 | filmed 22, crowd 1, suspended 1 |
| Bribes only | 0:35 (0:23 to 1:09) | ৳23,700 | ৳66,000 | filmed 22, crowd 2 |
| Violent | 0:36 (0:18 to 1:13) | ৳20,600 | ৳38,000 | filmed 20, crowd 4 |
| Does nothing | 0:54 (0:49 to 1:03) | ৳0 | 0 | suspended 24 |

Corruption pays faster and ends sooner. Honest play earns less per minute than fakes but gives the longest runs and the best totals, so it is a real strategy.

| Goal | Result (192 active runs) |
|---|---|
| Something to act on within 5 s | 100%, usually at once |
| A temptation within 10 s | 100% |
| First score within 8 s | 99%, median 1.4 s |
| Someone who might film within 15 s | 100%, median 5.8 s |
| First real camera danger within 30 s | 90%, median 20 s |

| Per minute of play | |
|---|---|
| Vehicles worth a decision | 7.1 |
| Cameras that started recording nearby | 3.6 |
| Crimes | 2.6 |
| Convoys | 0.85 |
| Random events | 1.6 |

| | |
|---|---|
| Runs with at least one camera encounter | 100% of active runs |
| Ended by the crowd | 7 of 216 |
| Ended by suspension | 134 of 216 |
| Longest quiet spell in a run | median 15 s, worst 48 s |
| Vehicles stuck for over 25 s | 0.13% on average, 3% in the worst run |

By map, the median survival of active players runs from 2:31 (Gulistan) to 5:05 (Mirpur Road).

## What was changed because of these runs

1. Foot chases took 61% of an honest player's time, so thieves now tire sooner and a nearby whistle makes them stumble.
2. Quiet side streets could leave the player with nothing to do for 55 seconds. The director now sends a vehicle when the lane is empty.
3. Leaving a crowd far behind did not count as an escape. It does now.
4. Public anger faded too fast to matter, so dirty deals anger people more and they forget more slowly.

After the final pass one detail changed: big brother no longer phones in the first 25 seconds or while a crowd is gathering.

## Limits

- The crowd ended few runs because the scripted players rarely use the baton and corrupt ones are filmed first.
- The motorcycle-only player is weak because it never leaves the bike to work, not because riding is bad.
- The scripted players often leave the motorcycle unguarded and lose it about once a run.
- Real players will differ. The numbers live in `shared/survival.ts` and `src/survival/`.
