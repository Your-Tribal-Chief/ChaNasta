# Third-party notices

The models, city, signs, logo, icons, animations, written dialogue, music and sound effects were made for this project in code. It uses no downloaded models, textures, recordings or music. The spoken lines are synthetic speech; see below.

These third-party packages are part of what is deployed:

| Package | Used for | Licence |
|---|---|---|
| [three](https://github.com/mrdoob/three.js) 0.188 | WebGL rendering, in the browser bundle | MIT, © three.js authors |
| [@upstash/redis](https://github.com/upstash/redis-js) 1.41 | Redis REST client, server functions only | MIT, © Upstash, Inc. |
| [uncrypto](https://github.com/unjs/uncrypto) 0.1 | dependency of the client above | MIT, © Pooya Parsa |
| [Hind Siliguri](https://fonts.google.com/specimen/Hind+Siliguri) | body text, self-hosted | SIL Open Font License 1.1, © Indian Type Foundry |
| [Baloo Da 2](https://github.com/EkType/Baloo2) | headings, self-hosted | SIL Open Font License 1.1, © The Baloo 2 Project Authors |

## Synthetic voice

The 186 clips in `public/audio/voices` are output of a Bangla VITS text-to-speech model, changed further by this project. Only the audio is shipped, not the model.

| Item | Used for | Licence |
|---|---|---|
| [Comprehensive Bangla TTS](https://github.com/mobassir94/comprehensive-bangla-tts), female VITS voice by @mobassir94, published through Coqui TTS and packaged by [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) | speaking the game's own lines | Apache-2.0 |
| [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx), [WORLD / pyworld](https://github.com/JeremyCCHsu/Python-Wrapper-for-World-Vocoder), FFmpeg | tools on the build machine only | Apache-2.0, MIT / modified BSD, LGPL |

Full licence texts for the browser-side items are in [`public/licenses`](public/licenses) and are served at `/licenses/`.

Used only for development and not deployed: Vite, Vitest, tsx, @types/node, @types/three and the Fontsource packaging (MIT or OFL), TypeScript and Playwright (Apache-2.0).

People, police insignia, news channels, companies and bus routes in the game are fictional. Map names refer to real parts of Dhaka, but the layouts are invented.
