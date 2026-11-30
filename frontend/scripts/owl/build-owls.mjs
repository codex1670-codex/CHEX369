// Builds public/owls/*.glb from src/owl/owlDefs.json.   Run:  node scripts/owl/build-owls.mjs
// Each GLB = 1 SkinnedMesh (4 material groups) + 25-bone skeleton + 15 baked animation clips. No textures (vertex colours),
// so there is nothing to texture-compress; geometry/animation are compressed afterwards by scripts/owl/optimize-owls.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { buildSkeleton, buildOwlGeometry, BONES } from './rig.mjs';
import { buildClips } from './clips.mjs';

// GLTFExporter wants a browser FileReader to turn Blobs into ArrayBuffers.
globalThis.FileReader = class {
  readAsArrayBuffer(b) { b.arrayBuffer().then((r) => { this.result = r; this.onloadend?.(); }); }
  readAsDataURL(b) { b.arrayBuffer().then((r) => { this.result = `data:application/octet-stream;base64,${Buffer.from(r).toString('base64')}`; this.onloadend?.(); }); }
};

const here = path.dirname(fileURLToPath(import.meta.url));
const defs = JSON.parse(fs.readFileSync(path.join(here, '../../src/owl/owlDefs.json'), 'utf8'));
const outDir = path.join(here, '../../public/owls'); fs.mkdirSync(outDir, { recursive: true });

for (const def of defs.owls) {
  const geo = buildOwlGeometry(def);
  const bones = buildSkeleton();
  const root = new THREE.Group(); root.name = def.id;
  root.add(bones[0]);
  root.updateMatrixWorld(true);   // bind matrices are computed from world matrices: they must be current
  const skeleton = new THREE.Skeleton(bones);
  const mats = [
    new THREE.MeshStandardMaterial({ name: 'feather', vertexColors: true, roughness: 0.82, metalness: 0, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ name: 'eyes', vertexColors: true, roughness: 0.14, metalness: 0 }),
    new THREE.MeshStandardMaterial({ name: 'iris', vertexColors: true, roughness: 0.2, metalness: 0, emissive: def.gen.glow ? new THREE.Color(def.gen.pal.iris) : new THREE.Color(0), emissiveIntensity: def.gen.glow ? 0.55 : 0 }),
    new THREE.MeshBasicMaterial({ name: 'shine', vertexColors: true }),
  ];
  const mesh = new THREE.SkinnedMesh(geo, mats); mesh.name = 'owl';
  root.add(mesh); mesh.bind(skeleton);
  mesh.userData = { owl: def.id };
  root.userData = { owl: def.id, glow: !!def.gen.glow };

  const rest = Object.fromEntries(bones.map((b) => [b.name, b.position.clone()]));
  const clips = buildClips(rest);

  const glb = await new Promise((res, rej) => new GLTFExporter().parse(root, res, rej, { binary: true, animations: clips, onlyVisible: false }));
  const file = path.join(outDir, def.file); fs.writeFileSync(file, Buffer.from(glb));
  const tris = geo.index.count / 3;
  console.log(`${def.id.padEnd(6)} ${(glb.byteLength / 1024).toFixed(0).padStart(5)} KB  ${tris} tris  ${geo.attributes.position.count} verts  ${BONES.length} bones  ${clips.length} clips`);
}
