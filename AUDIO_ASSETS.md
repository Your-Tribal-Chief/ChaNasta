# Audio assets

## Spoken lines

186 original Bangla lines, and all 186 have a real audio file. They were written for this game, except the one line the owner supplied in the brief ("আর মানুষ পান নাই, বারবার শুধু আমারে ওপরে? কেনো? কেনো?") and the category lists in the brief.

| | |
|---|---|
| Files | `public/audio/voices/<speaker>/<id>.mp3`, mono, 22 kHz, 40 kbit/s |
| Total | 186 clips, about 5.7 minutes, 2.1 MB |
| Longest / average | 3.5 s / 1.8 s |
| Speakers | officer and control room, drivers, journalists, content creators, criminals, public, VIP, game over |

**How they were made.** Synthetic speech, not human actors. A Bangla VITS voice (Apache-2.0, see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)) spoke each line, then pitch, formants, intonation and speed were changed to give each character its own fictional voice. The control room has a radio filter. Nobody real is imitated. No sound was taken from another game, a video or a song.

**How they were checked.** A separate Bangla speech recogniser listened to every clip. Lines it misheard were rendered again up to six times and the clearest version was kept. The final average character error is about 7%. No human has reviewed the acting, and a few clips (for example "ধর ধর ধর!" and "সব কাম শেষ!") are less clear than the rest. Subtitles or speech bubbles always show the words.

About 140 older driver lines from version 1 have text only. For those the game uses the phone's own Bangla voice if there is one, otherwise a cartoon murmur.

To make the clips again: `scripts/make-voices.py`. The script text is `scripts/voice-lines.txt`.

## Reactions and sound effects

Everything else is synthesised in the browser with Web Audio, with no files: laughter, crowd laughter, crying, nervous laugh, gasp, surprise, snoring, humming, tea sipping, awkward silence, punchline sting, cash, bank message, handcuffs, bike kick-start and stall, camera beep, drone, sirens, horns, whistles, engines, rain and the music.

## Adding your own recordings

You need the right to use the recording.

1. Put a short `.mp3` in `public/audio/memes/`.
2. Add an entry to `src/data/meme-clips.json`:

```json
[
  { "id": "my-line-1", "cat": "bribe", "folder": "memes", "file": "memes/my-line-1.mp3", "bn": "বাংলা সাবটাইটেল", "en": "English subtitle", "p": 5, "cool": 6, "when": "a driver offers tea money", "sec": 1.8, "prob": 1, "vol": 1 }
]
```

| Field | Meaning |
|---|---|
| `cat` | the moment it belongs to; use one from `scripts/voice-lines.txt` |
| `p` | priority: 1 game over, 2 journalist, 3 mission, 4 chase, 5 driver, 6 ambient |
| `cool` | seconds before the same category may speak again |
| `prob` | chance from 0 to 1 that it is used when drawn (optional) |
| `vol` | volume from 0 to 1 (optional) |
| `sec` | length in seconds; `null` means text only |

No code changes are needed. Each category is a shuffled bag, so a line does not repeat until the others have been used. Only one line is spoken at a time, a more important one interrupts, and other sounds step back while someone talks.

## Loading

Clips are fetched the first time they are needed and kept in their own cache, so they do not slow the first load.
