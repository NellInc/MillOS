# Third-party notices

Everything in MillOS that somebody else made, with the licence it came under and where that
licence is recorded. Paths are in this repository. The songs under
`public/audio/millos-originals` are MillOS's own and are not listed.

`scripts/lib/third-party.test.mjs` fails when a font, a downloadable AI model, a runtime
library or a licensed 3D model has no entry here.

## Fonts

| Font | Files | Licence | Where found |
|---|---|---|---|
| Inter | `public/fonts`, `public/landing/fonts`, `src/assets/fonts` | SIL Open Font License 1.1 | `Inter-OFL.txt` beside each; the fonts' own name tables |
| JetBrains Mono | `src/assets/fonts` | SIL Open Font License 1.1 | `JetBrainsMono-OFL.txt` there and in `public/fonts`; the fonts' own name tables |
| MedievalSharp | `public/fonts` | SIL Open Font License 1.1 | `public/fonts/MedievalSharp-OFL.txt`; the font's own name table |
| Riverside Rosario, a modified Rosario | `public/fonts` | SIL Open Font License 1.1 | `public/fonts/RiversideRosario-OFL.txt` |
| Space Grotesk | `public/landing/fonts` | SIL Open Font License 1.1 | `public/landing/fonts/SpaceGrotesk-OFL.txt`; the fonts' own name tables |
| Shrikhand and Caveat Brush, as painted lettering only | `public/textures/signage` | SIL Open Font License 1.1 | `public/textures/signage/PROVENANCE.json` |

## Music

The current version does not play or ship these. They belong to the archived versions 0.10
and 0.20, and stay in `public/` for them.

By Kevin MacLeod (https://incompetech.com), CC BY 4.0
(https://creativecommons.org/licenses/by/4.0/). The artist is in most files' own tags; the
licence is recorded in the About box.

- Boogie Party
- Cloud Dancer
- Fuzzball Parade
- I Got a Stick, with James Gavins and Bryan Teoh
- Neon Laser Horizon
- Newer Wave
- Space Jazz
- The Builder
- Upbeat Forever
- Voxel Revolution
- Fanfare for Space (version 0.20 only)

## The announcer's voice

Downloaded by the player's browser from Hugging Face when sound is on; not stored here.

| Item | Licence | Where found |
|---|---|---|
| Phonon 40M voice models, English and Portuguese, by Gradium (`gradium/phonon-40m-en`, `gradium/phonon-40m-pt`, converted in `blixt/phonon-40m-webgpu`) | CC BY-NC 4.0: not for commercial use | `node_modules/phonon-webgpu/src/files.ts` |
| Phonon voice catalogue, by Gradium (`gradium/phonon-voices`) | Apache-2.0 | `node_modules/phonon-webgpu/NOTICE` |
| phonon-webgpu, by Blixt | Apache-2.0 | its `package.json` and `NOTICE` |

## AI models a player can download

Chosen in AI settings, downloaded by the player's browser from Hugging Face; not stored here.

| Model | Licence | Where found |
|---|---|---|
| `Qwen3.5-4B-q4f16_1-MLC`, built by mlc-ai from Qwen3.5-4B | Apache-2.0 for Qwen3.5-4B; mlc-ai states none for its build | `Qwen/Qwen3.5-4B` and `mlc-ai/Qwen3.5-4B-q4f16_1-MLC` on huggingface.co, read 2026-12-24 |
| `Qwen3-4B-q4f16_1-MLC`, built by mlc-ai from Qwen3-4B | Apache-2.0 for Qwen3-4B; mlc-ai states none for its build | `Qwen/Qwen3-4B` and `mlc-ai/Qwen3-4B-q4f16_1-MLC` on huggingface.co, read 2026-12-24 |
| `Qwen3.5-4B-millos-routing-q4f16_1-MLC`, tuned for MillOS from Qwen3.5-4B | Apache-2.0 | `scripts/local-router-tune/MODEL_CARD.md` |
| `Qwen3.5-2B-millos-routing-q4f16_1-MLC`, tuned for MillOS from Qwen3.5-2B | Apache-2.0 | `scripts/local-router-tune/small_card.py` |
| `Qwen3.5-0.8B-millos-routing-q4f16_1-MLC`, tuned for MillOS from Qwen3.5-0.8B | Apache-2.0 | `scripts/local-router-tune/small_card.py` |

Their WebGPU programs come from mlc-ai's `binary-mlc-llm-libs` on GitHub, which states no
licence (read 2026-12-24).

## 3D models

`public/models/asset-manifest.json` records the source and licence of every model file.

| Item | Licence | Where found |
|---|---|---|
| Forklift by Mantas Stankaitis (https://sketchfab.com/3d-models/forklift-d40cae50e04145dd997cdca415cd72ad), modified: MillOS made a new body shell and overhead guard | CC BY 4.0 | the manifest; the About box |
| People: Ultimate Modular Men and Ultimate Modular Women by Quaternius | CC0 1.0 | `public/models/worker/LICENSE-QUATERNIUS.txt` |
| Trees and plants grown with ProcThreeTree (threejs-tree-gen 2.2.0) by SamG-Coder and contributors | MIT | the manifest; `vendor/threejs-tree-gen-2.2.0.tgz`; full text below |
| Scene, village and farm models generated for MillOS with Tripo3D | Tripo3D API-plan output | the manifest |

## Textures and light

| Item | Licence | Where found |
|---|---|---|
| Machine, floor, clothing and pallet textures from ambientCG (https://ambientcg.com) | CC0 1.0 | `public/textures/machines/README.md` |
| Stone textures made for MillOS with Material Maker, by Rodolphe Suescun and contributors | MIT (the tool) | `assets/source/textures/material-maker/TOOL-LICENSE.txt` |
| `public/hdri/warehouse.hdr`, used for reflections: Empty Warehouse 01 by Sergej Majboroda, from Poly Haven | CC0 1.0 | https://polyhaven.com/a/empty_warehouse_01, whose 1K file is the same byte for byte (SHA-256 `9b3d611c…`) |

## Libraries that run in the browser

| Library | Licence | Where found |
|---|---|---|
| react, react-dom | MIT | each `package.json` |
| three | MIT | its `package.json` |
| @react-three/fiber, @react-three/drei, @react-three/postprocessing | MIT | each `package.json` |
| @react-three/rapier, by Poimandres | MIT | `LICENSE` at https://github.com/pmndrs/react-three-rapier; the installed package names none |
| Rapier, by Dimforge (`@dimforge/rapier3d-compat`) | Apache-2.0 | its `package.json` |
| postprocessing | Zlib | its `package.json` |
| maath, framer-motion, recharts, zustand | MIT | each `package.json` |
| lucide-react | ISC | its `package.json` |
| @mlc-ai/web-llm | Apache-2.0 | its `package.json` |
| suspend-react, troika-three-text | MIT | each `package.json` |
| Draco decoder, by Google (`public/draco`) | Apache-2.0 | `node_modules/three/examples/jsm/libs/draco/README.md` |
| Basis Universal transcoder, by Binomial (`public/libs/basis`) | Apache-2.0 | `node_modules/three/examples/jsm/libs/basis/README.md` |

Three more dependencies never reach the browser: @tailwindcss/postcss (MIT) builds the
stylesheet, and jose (MIT) and @napi-rs/keyring (MIT) run the local ChatGPT server.

## Shader code and tools, with their full licences

### ProcThreeTree (threejs-tree-gen)

```text
MIT License

Copyright (c) 2026 SamG-Coder and contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

### gokayfem/glsl-studies

Field logic in these files is adapted from https://github.com/gokayfem/glsl-studies
(wear/lib 04, 06, 09, 12, 13, 16; sculpt/lib/18_peellayer; liquids/lib/14_rain_rings_on_a_pond;
volumes/lib/00_common and 06_slatted_window). Each file names the studies it draws on.

- `src/utils/surfaceAgeing.ts`
- `src/shaders/rainRings.ts`
- `src/components/environment/SunShafts.tsx`

```text
MIT License

Copyright (c) 2026 Gökay Aydoğan

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### David Hoskins, Hash without Sine

`millosRainHash` in `src/shaders/rainRings.ts` is the vec2-to-float form of this hash
(the same form as `millosWaterHash` in `src/components/FactoryExterior.tsx`).
https://www.shadertoy.com/view/4djSRW

```text
Copyright (c)2014 David Hoskins.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
