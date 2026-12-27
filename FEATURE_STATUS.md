# Feature status

Every feature in the request, with its real state and how it was checked.

**Checked by**

- **T**: automated unit or server test
- **E**: automated browser test in Chromium
- **S**: complete duties played by a scripted player, without graphics
- **V**: looked at in browser screenshots
- **C**: in the code and used by the game, but not checked by a test or by eye

"Done" means it is implemented and works in the checks listed. Nothing here was checked on a physical phone; see [TEST_REPORT.md](TEST_REPORT.md).

## Time and Game Over (sections 4, 5, 13, 14)

| Feature | State | Checked |
|---|---|---|
| 480 active seconds, 1 s = 1 game minute, independent of frame rate | Done | T S E |
| Day 10:00–18:00, night 22:00–06:00 across midnight, random shift | Done | T E |
| Pause and hidden page stop the clock; the device clock has no effect | Done | T E |
| No power-up, mode or event extends the duty | Done | T |
| Game Over A: duty completed, with report | Done | T E V |
| Game Over B: fake case recorded by a journalist | Done | T E V |
| Only those two; crash, stamina, reputation, failed chase and wrong paper never end a duty | Done | T |
| A recorded fake case wins over completion at the final bell, one ending only | Done | T |
| Quitting abandons the duty and submits nothing | Done | E |
| Camera range, direction, field of view, line of sight, vehicle and building obstruction, half a second of footage | Done | T V |
| Seven journalist states, five fictional channels, warnings in the HUD | Done | S V |
| Breaking news: freeze, viewfinder, shutter, captured scene, ticker, embarrassed officer, disqualified slip | Done | E V |
| A caught duty scores zero and keeps the earlier best | Done | T E |

## Officer and motorcycle (7, 8, 9)

| Feature | State | Checked |
|---|---|---|
| Articulated officer with uniform, vest, cap, whistle, radio, ticket book, pen, sunglasses, facial expressions | Done | V |
| All 22 requested animations, procedural | Done | V for walking, stopping, writing, riding, whistle and embarrassment; C for the rest |
| Standing duty and motorcycle duty, smooth switch, bike stays parked in the world | Done | T E V |
| Arcade riding with lean, steering bars, wheels, suspension, brake lights, beacons, smoke | Done | T V |
| Chase: marked suspect, distance, arrow, time left, clean stop reward, crash recovery and penalty | Done | T S V |

## Vehicles, violations and cases (10, 11, 12)

| Feature | State | Checked |
|---|---|---|
| 20 vehicle categories with drivers, passengers, plates, lamps and Bangla lettering | Done | V |
| 10 driver personalities | Done | T S |
| Lanes, signals, overtaking, jams, illegal parking, sudden stops, turns, U-turns, wrong-way driving, pedestrians, obstacles | Done | T S |
| No permanent deadlock | Done, by give-way rules and by recycling hopeless tangles out of view | S |
| All 17 fines, several charges on one vehicle, visible faults match the model | Done | T |
| An 18th fine for mismatched papers (৳3,000) | Added, because the document game needs it | T |
| Resolved vehicles cannot be charged again | Done | T |
| Fake case with hold to confirm, ৳3,000–8,000, suspicion meter, unsupported extra charge counts as fake | Done | T E V |

## Scoring, tea and events (15 to 24)

| Feature | State | Checked |
|---|---|---|
| Streak from ×1 to ×10, 12-second window, bounded grace during a chase | Done | T V |
| Tea meter and all 8 power-ups, no unlimited stacking | Done | T E V |
| 141 Bangla driver lines with speech bubbles and few repeats | Done | T V |
| Bangla speech | Partly. Uses a Bangla voice when the device has one; otherwise a synthesised murmur with subtitles. There are no recorded voice actors | C |
| বড় ভাইয়ের ফোন with three answers | Done | T V |
| 8 boss vehicles with their own look, behaviour, announcement and reward | Done | T S V |
| Live-stream overlay, comments and reputation | Done | T V |
| Document game with five documents and six kinds of fault | Done | T E V |
| Ambulance mission with median gate, ৳25,000, full cup and streak shield | Done | T S V |
| Rain, fog, load shedding, signal failure, rush hour, school, Eid, construction, VIP, bus race, animals, blockage, night market | Done, each with an effect on play | T S |
| 12 maps with different road layouts | Done | T S E |
| Flyovers and metro line | Scenery only. You ride under them, not on them | V |
| Footbridges, stalls, signs, billboards, wires, drains, potholes, speed breakers and the other listed street furniture | Done | V |

## Modes, progress and interface (25 to 30, 35, 36)

| Feature | State | Checked |
|---|---|---|
| Classic, Endless, Highway, Daily, VIP, Eid | Done | T S E |
| Daily challenge is the same for everyone on a Dhaka date | Done | T |
| 10 ranks, 11 achievements, 34 cosmetic items with no gameplay advantage | Done | V |
| Animated 3D menu, original logo, palette and all 8 menu buttons | Done | E V |
| HUD as specified, minimap, safe areas | Done | E V |
| Touch controls, multitouch, left-handed layout, portrait and landscape | Done | E V |
| Keyboard controls and remapping | Done | E |
| Vibration and fullscreen | Done where the browser supports them. iPhone Safari does not vibrate and limits fullscreen | C |
| Practice in six steps, can be skipped | Done | E |
| All requested sounds, synthesised, with separate volumes and mute | Done | E: every effect produces a signal and mute silences it. Nobody has judged how they sound |
| Duty report, performance title, PNG card, share, copy text | Done | E V for the report and card; C for the phone's share sheet and copying |
| Bangla and English, Bangla digits and grouping, self-hosted fonts | Done | T E V |

## Identity, ranking and offline (31 to 34, 38)

| Feature | State | Checked |
|---|---|---|
| Name asked once, same browser recognised later, rename keeps the entry, reset with confirmation | Done | T E |
| Random identity in an HttpOnly cookie, no fingerprinting | Done | T E |
| Global ranking for today, week from Friday, all time; top 100; own rank; each mode apart | Done | T, plus two full real-time duties in the browser. Used a real Redis server, not yet Upstash's cloud |
| One row per player, higher score only, atomic, fixed tie order | Done | T |
| One-time ranked sessions, server replays the score, rate limits, origin and size checks | Done | T |
| Playable with no database, during an outage or offline, with honest messages and safe retry | Done | T E |
| PWA: manifest, icons, offline play, versioned cache, API never cached | Done | E |

## Performance (37)

| Feature | State | Checked |
|---|---|---|
| Instancing, shared material, atlas, pooling, culling, detail levels, adaptive resolution | Done | V |
| Auto, Low, Medium, High; FPS limit; shadows, particles, detail, shake, reduced motion | Done | E for the presets; C for the finer options |
| Graphics level never changes traffic, violations or journalists | Done | E |
| Recovery after losing the graphics context, no leak after restarts | Done | E |
| Download under 10 MB | Done, about 1.2 MB | build output |
| 30 to 60 FPS on phones | **Not measured.** No phone or GPU was available | none |
