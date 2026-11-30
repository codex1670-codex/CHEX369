// Validate (and optionally install) an artist-made pet GLB so it can replace a procedural one.
//   node scripts/pets/import-glb.mjs path/to/foxy.glb [petId]          -> check only
//   node scripts/pets/import-glb.mjs path/to/foxy.glb foxy --install   -> check, then copy to public/pets/foxy.glb
// Plain Node, no dependencies. Contract: docs/PET_ART_DIRECTION.md. After installing, bump "version" in src/pets/petDefs.json.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const [file, idArg] = process.argv.slice(2).filter((a) => !a.startsWith('--')); const install = process.argv.includes('--install');
if (!file) { console.error('usage: import-glb.mjs <file.glb> [petId] [--install]'); process.exit(2); }
const IDS = ['babyollie', 'teenollie', 'ollie', 'kitty', 'teenmimi', 'mimi', 'babyfoxy', 'teenfoxy', 'foxy'];
const id = idArg || path.basename(file, '.glb');
// Bones the runtime face/body rig drives (OwlEngine). Missing ones = that part of the face/body will not animate.
const BONES = ['root', 'body', 'head', 'jaw', 'tuftL', 'tuftR', 'browL', 'browR', 'eyeL', 'eyeR', 'irisL', 'irisR', 'pupilL', 'pupilR', 'lidL', 'lidR'];
const CLIPS_REQUIRED = ['idle', 'listen', 'think', 'speak', 'happy', 'sad', 'curious', 'excited', 'sleep'];
const CLIPS_OPTIONAL = ['calm', 'explain', 'surprised', 'confused', 'fly', 'takeoff', 'land', 'wave', 'welcome', 'celebrate', 'point', 'pointL'];
const BUDGET = { tris: 30000, fileKB: 1500, drawCalls: 6, texPx: 2048, textures: 6, bones: 80 };

const errors = [], warns = [], ok = [];
if (!IDS.includes(id)) errors.push(`pet id "${id}" is not one of: ${IDS.join(', ')}`);
const buf = fs.readFileSync(file);
if (buf.readUInt32LE(0) !== 0x46546c67) { console.error('not a GLB file'); process.exit(1); }
const jl = buf.readUInt32LE(12); const j = JSON.parse(buf.slice(20, 20 + jl).toString());
const names = new Set((j.nodes || []).map((n) => n.name));
const missing = BONES.filter((b) => !names.has(b));
(missing.length ? errors : ok).push(missing.length ? `missing rig nodes: ${missing.join(', ')}` : `rig: all ${BONES.length} required nodes present`);
const clips = new Set((j.animations || []).map((a) => a.name));
const missClip = CLIPS_REQUIRED.filter((c) => !clips.has(c));
(missClip.length ? errors : ok).push(missClip.length ? `missing required clips: ${missClip.join(', ')}` : `clips: all ${CLIPS_REQUIRED.length} required present`);
const missOpt = CLIPS_OPTIONAL.filter((c) => !clips.has(c)); if (missOpt.length) warns.push(`optional clips absent (behaviour falls back to idle): ${missOpt.join(', ')}`);
if (!(j.skins || []).length) errors.push('no skin: the model must be skinned (skeletal animation)');
let tris = 0, prims = 0;
for (const m of j.meshes || []) for (const p of m.primitives) { prims++; const a = j.accessors[p.indices]; if (a) tris += a.count / 3; }
(tris > BUDGET.tris ? errors : ok).push(`${Math.round(tris)} triangles (budget ${BUDGET.tris})`);
(prims > BUDGET.drawCalls ? warns : ok).push(`${prims} draw calls (target <= ${BUDGET.drawCalls})`);
(buf.length / 1024 > BUDGET.fileKB ? warns : ok).push(`${(buf.length / 1024).toFixed(0)} KB file (target <= ${BUDGET.fileKB})`);
const imgs = j.images || []; (imgs.length > BUDGET.textures ? warns : ok).push(`${imgs.length} textures (target <= ${BUDGET.textures})`);
const ext = new Set([...(j.extensionsUsed || [])]);
if (imgs.length && !ext.has('KHR_texture_basisu')) warns.push('textures are not KTX2/Basis: compress them (gltf-transform ktx2) to cut GPU memory and download size');
if (!ext.has('EXT_meshopt_compression')) warns.push('geometry is not meshopt-compressed: run  npm run pets:optimize');
if ((j.skins || []).some((s) => s.joints.length > BUDGET.bones)) warns.push(`more than ${BUDGET.bones} joints in a skin`);
for (const l of ok) console.log('  ok   ', l); for (const l of warns) console.log('  warn ', l); for (const l of errors) console.log('  ERROR', l);
if (errors.length) { console.log(`\n${id}: NOT usable as-is (${errors.length} error${errors.length > 1 ? 's' : ''}).`); process.exit(1); }
console.log(`\n${id}: OK${warns.length ? ` (${warns.length} warning${warns.length > 1 ? 's' : ''})` : ''}.`);
if (install) { const dest = path.join(here, '../../public/pets', `${id}.glb`); fs.copyFileSync(file, dest); console.log(`installed -> ${path.relative(process.cwd(), dest)}\nNow bump "version" in src/pets/petDefs.json so browsers fetch the new model.`); }
