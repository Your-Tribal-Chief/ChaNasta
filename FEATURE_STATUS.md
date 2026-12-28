# Feature status

What was asked for in versions 2 and 2.1 and its real state. Section numbers are those of the requests.

**T** automated unit or server test · **E** automated browser test · **S** scripted players without graphics · **V** looked at in screenshots · **C** in the code, not checked separately

Nothing was checked on a physical phone. See [TEST_REPORT.md](TEST_REPORT.md).

## Game

| § | Feature | State | Checked |
|---|---|---|---|
| 4 | New name lines, seven rotating taglines, all listed labels | Done | E V |
| 5 | Endless Survival as the default, with elapsed time and no time limit | Done. A run is closed after five hours of play, as a technical limit | T E S |
| 6 | Difficulty that follows time, wealth, heat and how the player copes | Done | T S |
| 7 | A car already waiting, a temptation in 10 s, a witness in 15 s | Done | T S |
| 8 | Four kinds of Game Over, eight outcomes, one ending only | Done | T E |
| 9 | Earlier money kept, last deal cancelled | Done | T E |
| 10 | Two wallets and one formula, no double counting | Done | T |
| 11 | Fake cases in three sizes, hold and cancel | Done | T E V |
| 12 | Haggling with different outcomes | Done | S V |
| 13 | Eight kinds of criminal, victims, arrest or sale, returning thieves | Done | T E V |
| 14 | Police motorcycle theft and recovery | Done | T S |
| 15, 16 | Real and fake VIP convoys with clues | Done | T E V |
| 17 | Cartoon baton, no injury, never at children | Done | T |
| 18–20 | Ten witness types, line of sight, undercover reporters with clues | Done | T S V |
| 21 | Anger, gathering, pursuit and escape | Done | T E V |
| 22, 23 | Five heat levels and job security with warnings | Done | T S V |
| 24 | Eighteen street events, each changing play | Done | T |
| 25 | Five new power-ups; case, risk, arrest, clean-chase and rescue streaks | Done | T |
| 40 | Each map leans towards different trouble | Done, by likelihood. No map has an event that exists nowhere else | S |

## Sound, picture and controls

| § | Feature | State | Checked |
|---|---|---|---|
| 26, 27 | At least 150 original lines, 40 or more spoken | 186 lines, all with audio | T |
| 26 | Expressive comic voices | **Partly.** Synthetic speech shaped into characters, not human actors. Nobody has reviewed the acting | speech recogniser only |
| 28 | Registry, shuffle bags, cooldowns, priority, ducking, six volumes, subtitles | Done | T E |
| 26 | Adding your own meme clips without code | Done | C |
| 29 | Four context buttons, more only when needed | Done | E V |
| 30 | New officer, thief, crowd and camera poses | Done, procedural | V for most, C for some |
| 31 | Centre, look back, wider view in a chase | Done | E C |
| 45 | Eight screen sizes without overlaps | Done | E |
| 41 | 30 to 60 FPS on phones | **Not measured.** No phone or graphics card was available | none |

## Leaderboard and sharing

| § | Feature | State | Checked |
|---|---|---|---|
| 32 | Best single run only. 40,000, 25,000 and 65,000 rank as 65,000 | Done | T |
| 33 | New season, this week first, Friday 00:00 Dhaka, old boards kept | Done | T |
| 34 | Server check for runs of any length | Done | T |
| 35 | Own row marked, own rank beyond 100, refresh, pending and offline states | Done | T E |
| 36 | Challenge links, verified and unverified, safe against injected text | Done | T E |
| 37 | Record, Top 100 and friend notices from real data | Done. Top 100 appears only when 100 players exist | C |
| 38 | Report with all listed figures, restart in under two seconds | Done | E V |
| 39 | Newspaper card in 1080×1350, 1080×1080 and 1080×1920 | Done | E V |
| 42 | Old saves and settings carried over, new service worker | Done | E |

## Version 2.1

| Part | Feature | State | Checked |
|---|---|---|---|
| A, B | Public list first, one snapshot for list and own rank, stale copies noticed and re-read | Done | T E V |
| B | Names that stay, before and after the first run | Done | T E |
| B | Unsent runs kept with a reason, retried, and listed | Done | T E V |
| C | One objective, one arrow, one message at a time | Done | T E V |
| C | Dialogs own the screen; crooked answers are held | Done | T E V |
| C | Quiet screen, wallets and "কীভাবে খেলবেন" on the pause page, short report | Done | E V |
| D | Fuzzed controls in every mode and map, camera check on all 12 maps | Done | T E |
| E | Physical Android, iPhone and in-app browsers | **Not done.** No device was available. List in [REGRESSION_CHECKLIST.md](REGRESSION_CHECKLIST.md) | none |

## From version 1

All kept: 12 maps, 20 vehicle types, eight special vehicles, documents, ambulance mission, weather, gear, achievements, day and night, offline play, both languages, left-handed layout.

Classic and Endless Duty keep the old rules. Highway, Daily, VIP and Eid now use the survival rules; their old rankings are kept as Season 1.
