# CHEX 3D pets

9 real 3D companions (owl / cat / fox × kid / teen / adult), `public/pets/<id>.glb`.

- `npm run pets:build` — regenerates the GLBs + `src/pets/petAnchors.json` from `src/pets/petDefs.json` (plain Node, no deps).
- `npm run pets:optimize` — weld + quantize + Meshopt compression in place (needs `npm install` once).
- `npm run pets:import -- file.glb petId [--install]` — validate (and install) an artist-made GLB against the model contract in `docs/PET_ART_DIRECTION.md`.
- `npm run pets:preview` — software contact sheet (python3 + numpy + Pillow) to eyeball models without a browser.
  `python3 scripts/pets/preview.py out.png <clip> <time> [ids…]` shows any clip, e.g. `wave 0.5 foxy`.

Runtime: the existing `OwlEngine` (one WebGL renderer, one loop, paced by the quality tier) drives the pets through the shared face rig.
Wardrobe (`src/pets/petWardrobe.js`) is generated at runtime from the pet's measurements and merged into ≤ 2 draw calls.
Settings → CHEX Companion → "Look: 3D or 2D" and "Outfit & accessories".

## Reference previews

Software-rendered contact sheets of the current (soft-fur) GLBs live in `scripts/pets/previews/`:

| File | What it shows |
| --- | --- |
| `pets-idle-contact-sheet.png` | All 9 pets (rows: owl / cat / fox, columns: kid / teen / adult), `idle` at 0.4 s |
| `pets-curious.png` | `curious` clip: foxy, mimi, ollie |
| `pets-sad.png` | `sad` clip: foxy, kitty, ollie |

Regenerate with `python3 scripts/pets/preview.py <out.png> <clip> <time> [ids…]`, e.g. `preview.py pets-sad.png sad 0.5 foxy kitty ollie`.
