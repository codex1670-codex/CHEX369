// Builds public/pets/<id>.glb for every pet in src/pets/petDefs.json, plus src/pets/petAnchors.json (body / head measurements the
// runtime wardrobe uses to fit hats, glasses, scarves…).   Run:  node scripts/pets/build-pets.mjs   (plain Node, no dependencies)
// Then compress:  node scripts/pets/optimize-pets.mjs   (weld + quantize + EXT_meshopt_compression — needs `npm install` once)
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { buildPet, MATERIALS } from './pets.mjs'; import { buildClips } from './clips.mjs'; import { writeGLB } from './glb.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const defs = JSON.parse(fs.readFileSync(path.join(here, '../../src/pets/petDefs.json'), 'utf8'));
const outDir = path.join(here, '../../public/pets'); fs.mkdirSync(outDir, { recursive: true });
const only = process.argv.slice(2); const anchors = {};
const r3 = (v) => (Array.isArray(v) ? v.map(r3) : typeof v === 'number' ? Math.round(v * 1000) / 1000 : v);
for (const def of defs.pets) {
  if (only.length && !only.includes(def.id)) continue;
  const t0 = Date.now(); const pet = buildPet(def); const clips = buildClips(def.species);
  const glb = writeGLB({ name: def.id, bones: pet.bones, prims: pet.prims, materials: MATERIALS, clips, extras: { pet: def.id, species: def.species, stage: def.stage, version: defs.version } });
  fs.writeFileSync(path.join(outDir, `${def.id}.glb`), glb);
  anchors[def.id] = Object.fromEntries(Object.entries(pet.anchors).map(([k, v]) => [k, r3(v)]));
  console.log(`${def.id.padEnd(10)} ${(glb.length / 1024).toFixed(0).padStart(5)} KB  ${String(pet.tris).padStart(5)} tris  ${String(pet.verts).padStart(5)} verts  ${pet.bones.length} bones  ${clips.length} clips  ${Date.now() - t0} ms`);
}
if (!only.length) fs.writeFileSync(path.join(here, '../../src/pets/petAnchors.json'), JSON.stringify(anchors, null, 1) + '\n');
