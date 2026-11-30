// Dependency-free helpers for the CHEX pet generator: tiny vector / quaternion maths and a binary glTF (GLB) writer for
// skinned meshes with baked skeletal animation. Runs on plain Node, so `npm run pets:build` needs nothing beyond Node itself.
export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  mix: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  madd: (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s],
};
// three.js Euler 'XYZ' -> quaternion [x,y,z,w]  (identical convention to the runtime engine, so clips and expression layer agree)
export function quatFromEuler([x, y, z]) {
  const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2), s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2);
  return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3];
}

const pad4 = (n) => (n + 3) & ~3;

/**
 * Write a GLB.
 *   bones:  [{ name, parent|null, world:[x,y,z] }]   (translation-only skeleton; first bone is the root)
 *   prims:  [{ name, material, pos:Float32Array, nor:Float32Array, col:Float32Array(rgb), joints:Uint8Array(4n), weights:Float32Array(4n), idx:Uint32Array }]
 *   materials: [{ name, rough, unlit, doubleSided, metal }]
 *   clips:  [{ name, loop, duration, fps, frames: (t)=>({bone:{r:[x,y,z],p:[x,y,z]}}) }]
 */
export function writeGLB({ name, bones, prims, materials, clips, extras = {} }) {
  const chunks = []; let byteLength = 0;
  const bufferViews = [], accessors = [];
  const addView = (buf, target) => {
    const off = pad4(byteLength); const padBytes = off - byteLength; if (padBytes) chunks.push(Buffer.alloc(padBytes));
    chunks.push(buf); byteLength = off + buf.length;
    bufferViews.push({ buffer: 0, byteOffset: off, byteLength: buf.length, ...(target ? { target } : {}) });
    return bufferViews.length - 1;
  };
  const addAcc = (view, componentType, count, type, extra = {}) => { accessors.push({ bufferView: view, componentType, count, type, ...extra }); return accessors.length - 1; };
  const F = 5126, UB = 5121, UI = 5125;
  const minmax = (arr, n) => { const mn = Array(n).fill(Infinity), mx = Array(n).fill(-Infinity); for (let i = 0; i < arr.length; i += n) for (let k = 0; k < n; k++) { mn[k] = Math.min(mn[k], arr[i + k]); mx[k] = Math.max(mx[k], arr[i + k]); } return { min: mn, max: mx }; };

  const nodes = []; const boneNode = {};
  nodes.push({ name, children: [] });                         // 0: group
  bones.forEach((b) => { boneNode[b.name] = nodes.length; nodes.push({ name: b.name, translation: [0, 0, 0], rotation: [0, 0, 0, 1] }); });
  const worldOf = Object.fromEntries(bones.map((b) => [b.name, b.world]));
  bones.forEach((b) => {
    const n = nodes[boneNode[b.name]]; const pw = b.parent ? worldOf[b.parent] : [0, 0, 0];
    n.translation = V.sub(b.world, pw).map((x) => +x.toFixed(6));
    if (b.parent) (nodes[boneNode[b.parent]].children ||= []).push(boneNode[b.name]);
  });
  nodes[0].children.push(boneNode[bones[0].name]);
  const meshNode = nodes.length; nodes.push({ name: 'pet', mesh: 0, skin: 0 }); nodes[0].children.push(meshNode);

  // inverse bind matrices (column-major, pure translation by -world)
  const ibm = new Float32Array(bones.length * 16);
  bones.forEach((b, i) => { ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -b.world[0], -b.world[1], -b.world[2], 1], i * 16); });
  const ibmAcc = addAcc(addView(Buffer.from(ibm.buffer)), F, bones.length, 'MAT4');

  const gPrims = prims.map((p) => {
    const n = p.pos.length / 3;
    const col = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { col[i * 4] = Math.round(Math.min(1, Math.max(0, p.col[i * 3])) * 255); col[i * 4 + 1] = Math.round(Math.min(1, Math.max(0, p.col[i * 3 + 1])) * 255); col[i * 4 + 2] = Math.round(Math.min(1, Math.max(0, p.col[i * 3 + 2])) * 255); col[i * 4 + 3] = 255; }
    const w8 = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      let s = 0; for (let k = 0; k < 4; k++) { w8[i * 4 + k] = Math.round(p.weights[i * 4 + k] * 255); s += w8[i * 4 + k]; }
      if (s !== 255) { let m = 0; for (let k = 1; k < 4; k++) if (w8[i * 4 + k] > w8[i * 4 + m]) m = k; w8[i * 4 + m] += 255 - s; }
    }
    const mm = minmax(p.pos, 3);
    return {
      attributes: {
        POSITION: addAcc(addView(Buffer.from(p.pos.buffer), 34962), F, n, 'VEC3', mm),
        NORMAL: addAcc(addView(Buffer.from(p.nor.buffer), 34962), F, n, 'VEC3'),
        COLOR_0: addAcc(addView(Buffer.from(col.buffer), 34962), UB, n, 'VEC4', { normalized: true }),
        JOINTS_0: addAcc(addView(Buffer.from(p.joints.buffer), 34962), UB, n, 'VEC4'),
        WEIGHTS_0: addAcc(addView(Buffer.from(w8.buffer), 34962), UB, n, 'VEC4', { normalized: true }),
      },
      indices: (() => { const small = n < 65535; const arr = small ? Uint16Array.from(p.idx) : p.idx; return addAcc(addView(Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), 34963), small ? 5123 : UI, p.idx.length, 'SCALAR'); })(),
      material: materials.findIndex((m) => m.name === p.material), mode: 4,
    };
  });

  // animations: sample every clip at its fps; only bones that actually move get tracks
  const animations = clips.map((c) => {
    const fps = c.fps || 24; const N = Math.max(2, Math.round(c.duration * fps) + 1);
    const times = new Float32Array(N); const per = {};
    for (let i = 0; i < N; i++) {
      const t = (i / (N - 1)) * c.duration; times[i] = t;
      const loopT = c.loop ? (i === N - 1 ? 0 : t) : t;          // exact loop closure
      const f = c.frames(loopT, c.duration);
      for (const [b, v] of Object.entries(f)) { (per[b] ||= { r: [], p: [] }); per[b].r[i] = quatFromEuler(v.r || [0, 0, 0]); per[b].p[i] = v.p || [0, 0, 0]; }
    }
    const timeAcc = addAcc(addView(Buffer.from(times.buffer)), F, N, 'SCALAR', { min: [0], max: [c.duration] });
    const samplers = [], channels = [];
    const rest = Object.fromEntries(bones.map((b) => [b.name, nodes[boneNode[b.name]].translation]));
    for (const [b, tr] of Object.entries(per)) {
      if (!boneNode[b]) continue;
      const still = tr.r.every((q) => !q || (Math.abs(q[0]) + Math.abs(q[1]) + Math.abs(q[2]) < 2e-3)) && tr.p.every((p) => !p || (Math.abs(p[0]) + Math.abs(p[1]) + Math.abs(p[2]) < 1e-4));
      if (still) continue;
      const fill = (arr, d) => Array.from({ length: N }, (_, i) => arr[i] || d);
      const rq = new Float32Array(fill(tr.r, [0, 0, 0, 1]).flat());
      samplers.push({ input: timeAcc, output: addAcc(addView(Buffer.from(rq.buffer)), F, N, 'VEC4'), interpolation: 'LINEAR' });
      channels.push({ sampler: samplers.length - 1, target: { node: boneNode[b], path: 'rotation' } });
      if (tr.p.some((p) => p && (p[0] || p[1] || p[2]))) {
        const pr = new Float32Array(fill(tr.p, [0, 0, 0]).flatMap((p) => [rest[b][0] + p[0], rest[b][1] + p[1], rest[b][2] + p[2]]));
        samplers.push({ input: timeAcc, output: addAcc(addView(Buffer.from(pr.buffer)), F, N, 'VEC3'), interpolation: 'LINEAR' });
        channels.push({ sampler: samplers.length - 1, target: { node: boneNode[b], path: 'translation' } });
      }
    }
    return { name: c.name, samplers, channels };
  });

  const gltf = {
    asset: { version: '2.0', generator: 'chex-pets' },
    extensionsUsed: ['KHR_materials_unlit'],
    scene: 0, scenes: [{ nodes: [0] }], nodes,
    skins: [{ joints: bones.map((b) => boneNode[b.name]), inverseBindMatrices: ibmAcc, skeleton: boneNode[bones[0].name] }],
    meshes: [{ name: 'pet', primitives: gPrims }],
    materials: materials.map((m) => ({ name: m.name, doubleSided: !!m.doubleSided, pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: m.metal || 0, roughnessFactor: m.rough ?? 0.8 }, ...(m.unlit ? { extensions: { KHR_materials_unlit: {} } } : {}) })),
    animations, accessors, bufferViews, buffers: [{ byteLength: pad4(byteLength) }], extras,
  };
  let json = Buffer.from(JSON.stringify(gltf)); const jpad = pad4(json.length) - json.length; json = Buffer.concat([json, Buffer.alloc(jpad, 0x20)]);
  const bin = Buffer.concat([...chunks, Buffer.alloc(pad4(byteLength) - byteLength)]);
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(json.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
  const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, jh, json, bh, bin]);
}
