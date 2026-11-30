# CHEX AI Pets — art direction & model contract

Reference images (strict visual target): `docs/pets/reference/`.
Nine companions: **Adults** Foxy, Mimi, Ollie · **Teens** Teen Foxy, Teen Mimi, Teen Ollie · **Kids** Baby Foxy, Kitty, Baby Ollie.

## Look (from the reference)
- Premium cinematic 3D animated-film characters: large rounded heads, full cheeks, small noses, big glossy eyes with detailed irises, lids and reflections, expressive brows.
- Soft, dense, groomed fur with fluffy cheek tufts; layered owl feathers; knitted sweaters, scarves, hoodies, jackets. PBR materials, subtle roughness, soft highlights.
- Never: low-poly primitives, sharp triangular fur, flat textures, stiff poses, robotic eyes, 2D sprites, CSS shapes.
- Adults: mature proportions, elegant outfits (Foxy black hoodie, Mimi cream knit + round glasses, Ollie blue scarf + round glasses).
  Teens: youthful proportions, trendy clothes (Teen Foxy red varsity jacket + headphones, Teen Mimi pink hoodie, Teen Ollie goggles + jacket).
  Kids: rounder, fluffier, playful (Baby Foxy, Kitty with bell collar, Baby Ollie with bow tie).
  All three collections share the same rendering quality and animation standard.

## Model contract (what the app needs from a GLB)
Checked by `npm run pets:import -- <file.glb> <petId>`; add `--install` to copy it into `public/pets/<petId>.glb`.
- One skinned mesh, Y up, facing +Z, pet's left = +X, roughly 1 unit tall.
- Nodes (the face/body rig `OwlEngine` drives): `root body head jaw tuftL tuftR browL browR eyeL eyeR irisL irisR pupilL pupilR lidL lidR` (+ `tail*`, `arm*`, `leg*` as needed).
- Clips (names exact): required `idle listen think speak happy sad curious excited sleep`; optional `calm explain surprised confused fly takeoff land wave welcome celebrate point pointL`.
- Budget: <= 30k triangles, <= 6 draw calls, <= 6 textures at <= 2048 px (KTX2/Basis), meshopt geometry, file <= 1.5 MB, <= 80 joints.
- No real-time fur simulation: fur is baked into textures / alpha cards.
- Outfits and accessories may be baked into the model; the runtime wardrobe (`src/pets/petWardrobe.js`) still adds optional ones.

## Workflow
1. Artist delivers `<petId>.glb` per the contract. 2. `npm run pets:import -- file.glb petId --install`. 3. Compress: `npm run pets:optimize`.
4. Bump `version` in `src/pets/petDefs.json` (cache-busts `?v=`). 5. Eyeball with `npm run pets:preview`.
Pets without an artist model keep using the procedural generator (`npm run pets:build`).

## Runtime performance rules (already in place — keep them)
One shared WebGL renderer, selected-pet-only rendering, lazy chunk loading, quality tiers (Eco/Normal/Ultra/Auto), render loop paused when hidden/asleep, GPU resources disposed when the pet is off.

## Heads-up for textured models
`frontend/test/pets.test.js` currently asserts "vertex colours only" (no textures/images), <= 5 primitives, < 12k triangles and <= 32 joints for every pet GLB. Installing an authored, textured model means relaxing those assertions for that pet (e.g. allow KTX2 textures and the budgets in the contract above) in the same change.
