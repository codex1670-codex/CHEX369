// Compresses public/owls/*.glb in place: weld + quantize + EXT_meshopt_compression (decoder ships with three.js).
// Run after build-owls.mjs:  node scripts/owl/optimize-owls.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMaterialsUnlit, KHRMeshQuantization } from '@gltf-transform/extensions';
import { weld, quantize, prune, dedup, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(here, process.argv[2] ? process.argv[2] : '../../public/owls');   // optional folder: `node optimize-owls.mjs ../../public/pets`
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMaterialsUnlit, KHRMeshQuantization])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.glb'))) {
  const p = path.join(dir, f); const before = fs.statSync(p).size;
  const doc = await io.read(p);
  await doc.transform(dedup(), prune(), weld({ tolerance: 0.0005 }),
    quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeColor: 8, quantizeWeight: 8, quantizeTexcoord: 12 }),
    meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  await io.write(p, doc);
  console.log(`${f.padEnd(10)} ${(before / 1024).toFixed(0)} KB -> ${(fs.statSync(p).size / 1024).toFixed(0)} KB`);
}
