// CHEX OWL — procedural rig + geometry. Produces ONE skinned mesh (4 material groups = 4 draw calls) on a 31-bone skeleton.
// Facing +Z, up +Y, owl's left = +X. Rest pose = wings folded. All bone rotations in clips are deltas from rest.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const mir = (p) => [-p[0], p[1], p[2]];
export const BONES = [
  ['root', null, [0, 0, 0]],
  ['body', 'root', [0, 0.40, 0]],
  ['tail', 'body', [0, 0.22, -0.20]],
  ['legL', 'root', [0.12, 0.14, 0.04]], ['legR', 'root', [-0.12, 0.14, 0.04]],
  ['head', 'body', [0, 0.66, 0]],
  ['jaw', 'head', [0, 0.745, 0.30]],
  ['tuftL', 'head', [0.20, 0.98, 0]], ['tuftR', 'head', [-0.20, 0.98, 0]],
  ['browL', 'head', [0.15, 0.955, 0.29]], ['browR', 'head', [-0.15, 0.955, 0.29]],
  ['eyeL', 'head', [0.15, 0.84, 0.30]], ['irisL', 'eyeL', [0.15, 0.84, 0.395]], ['pupilL', 'irisL', [0.15, 0.84, 0.405]],
  ['eyeR', 'head', mir([0.15, 0.84, 0.30])], ['irisR', 'eyeR', mir([0.15, 0.84, 0.395])], ['pupilR', 'irisR', mir([0.15, 0.84, 0.405])],
  ['lidL', 'head', [0.15, 0.84, 0.30]], ['lidR', 'head', mir([0.15, 0.84, 0.30])],
  ['wingL1', 'body', [0.27, 0.58, -0.02]], ['wingL2', 'wingL1', [0.29, 0.38, -0.05]], ['wingL3', 'wingL2', [0.30, 0.21, -0.08]],
  ['wingR1', 'body', mir([0.27, 0.58, -0.02])], ['wingR2', 'wingR1', mir([0.29, 0.38, -0.05])], ['wingR3', 'wingR2', mir([0.30, 0.21, -0.08])],
];
export const IDX = Object.fromEntries(BONES.map((b, i) => [b[0], i]));
const W = Object.fromEntries(BONES.map((b) => [b[0], b[2]]));

export function buildSkeleton() {
  const bones = BONES.map(([name, , wp]) => { const b = new THREE.Bone(); b.name = name; b.userData.world = wp; return b; });
  BONES.forEach(([, parent, wp], i) => {
    const pw = parent ? W[parent] : [0, 0, 0];
    bones[i].position.set(wp[0] - pw[0], wp[1] - pw[1], wp[2] - pw[2]);
    if (parent) bones[IDX[parent]].add(bones[i]);
  });
  return bones;
}

// ---------- utils ----------
export const hex = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp01 = (x) => Math.min(1, Math.max(0, x));
function rng(seed) { let s = seed >>> 0; return () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

class Part {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.idx = []; this.sk = []; }
  get n() { return this.pos.length / 3; }
  vert(p, n, c, skin) {
    this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.col.push(c[0], c[1], c[2]);
    let s = skin.slice().sort((a, b) => b[1] - a[1]).slice(0, 4); const t = s.reduce((a, x) => a + x[1], 0) || 1;
    while (s.length < 4) s.push([0, 0]);
    this.sk.push(s.map((x) => [IDX[x[0]] ?? 0, x[1] / t]));
    return this.n - 1;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.sk.flatMap((s) => s.map((x) => x[0])), 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sk.flatMap((s) => s.map((x) => x[1])), 4));
    g.setIndex(this.idx);
    return g;
  }
}

// Ellipsoid (optionally a polar cap about +Y). Analytic normals so non-uniform scale shades correctly.
function ellipsoid(part, { c, r, ws = 22, hs = 14, thetaMax = Math.PI, color, skin }) {
  const base = part.n;
  for (let iy = 0; iy <= hs; iy++) {
    const th = (iy / hs) * thetaMax;
    for (let ix = 0; ix <= ws; ix++) {
      const ph = (ix / ws) * Math.PI * 2;
      const d = [Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph)];
      const p = [c[0] + d[0] * r[0], c[1] + d[1] * r[1], c[2] + d[2] * r[2]];
      const nn = new THREE.Vector3(d[0] / r[0], d[1] / r[1], d[2] / r[2]).normalize();
      part.vert(p, [nn.x, nn.y, nn.z], color(p, nn, d), skin(p));
    }
  }
  for (let iy = 0; iy < hs; iy++) for (let ix = 0; ix < ws; ix++) {
    const a = base + iy * (ws + 1) + ix, b = a + ws + 1;
    part.tri(a, b, a + 1); part.tri(a + 1, b, b + 1);
  }
}

// Tapered, slightly curved feather blade.
function blade(part, { o, d, w, len, width, bend = 0, c0, c1, skin, seg = 6, lift = 0 }) {
  const D = new THREE.Vector3(...d).normalize(), Wv = new THREE.Vector3(...w).normalize();
  const N = new THREE.Vector3().crossVectors(D, Wv).normalize();
  const O = new THREE.Vector3(...o).addScaledVector(N, lift);
  const base = part.n; const cols = 5;
  for (let k = 0; k <= seg; k++) {
    const s = k / seg;
    const prof = (0.4 + 0.6 * Math.sin(Math.min(1, s * 2.4) * Math.PI / 2)) * Math.sqrt(Math.max(0.03, 1 - Math.pow(s, 2.6)));
    for (let j = 0; j < cols; j++) {
      const u = (j / (cols - 1)) * 2 - 1;
      const p = O.clone().addScaledVector(D, len * s).addScaledVector(Wv, width * u * prof).addScaledVector(N, bend * s * s - 0.004 * Math.abs(u));
      const nn = N.clone().addScaledVector(Wv, -u * 0.35).normalize();
      const col = mix(c0, c1, sstep(0.0, 1.0, s)); const shade = 1 - 0.1 * Math.abs(u);
      part.vert([p.x, p.y, p.z], [nn.x, nn.y, nn.z], [col[0] * shade, col[1] * shade, col[2] * shade], skin([p.x, p.y, p.z], s));
    }
  }
  for (let k = 0; k < seg; k++) for (let j = 0; j < cols - 1; j++) {
    const a = base + k * cols + j, b = a + cols;
    part.tri(a, b, a + 1); part.tri(a + 1, b, b + 1);
  }
}

// Little overlapping feather "scale" laid on a surface (gives the plumage its texture).
function scale(part, { p, n, size, stretch = 1, c0, c1, skin, lift = 0.012 }) {
  const N = new THREE.Vector3(...n).normalize();
  let dn = new THREE.Vector3(0, -1, 0).addScaledVector(N, N.y); // -Y projected onto the surface
  if (dn.lengthSq() < 1e-4) dn = new THREE.Vector3(0, 0, -1);
  dn.normalize();
  const sd = new THREE.Vector3().crossVectors(N, dn).normalize();
  const P = new THREE.Vector3(...p);
  const ci = part.n; const cc = P.clone().addScaledVector(N, lift);
  part.vert([cc.x, cc.y, cc.z], [N.x, N.y, N.z], c0, skin([cc.x, cc.y, cc.z]));
  const ring = 7;
  for (let k = 0; k < ring; k++) {
    const a = (k / ring) * Math.PI * 2;
    const sx = Math.cos(a) * size * 0.85, sy = Math.sin(a);
    const dy = sy * size * (sy > 0 ? 1.2 * stretch : 0.5);
    const q = P.clone().addScaledVector(sd, sx).addScaledVector(dn, dy).addScaledVector(N, 0.002);
    const nn = N.clone().addScaledVector(sd, sx * 1.5).addScaledVector(dn, dy * 0.8).normalize();
    part.vert([q.x, q.y, q.z], [nn.x, nn.y, nn.z], c1, skin([q.x, q.y, q.z]));
  }
  for (let k = 0; k < ring; k++) part.tri(ci, ci + 1 + k, ci + 1 + ((k + 1) % ring));
}

function cone(part, { base, dir, r0, r1, len, seg = 10, color, skin, bend = 0, flat = 1 }) {
  const D = new THREE.Vector3(...dir).normalize();
  let U = new THREE.Vector3(0, 1, 0); if (Math.abs(D.y) > 0.9) U = new THREE.Vector3(1, 0, 0);
  const A = new THREE.Vector3().crossVectors(D, U).normalize(), B = new THREE.Vector3().crossVectors(D, A).normalize();
  const b0 = part.n; const rings = 4;
  for (let k = 0; k <= rings; k++) {
    const s = k / rings; const r = r0 + (r1 - r0) * s;
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const off = A.clone().multiplyScalar(Math.cos(a) * r).addScaledVector(B, Math.sin(a) * r * flat);
      const p = new THREE.Vector3(...base).addScaledVector(D, len * s).add(off).addScaledVector(B, -bend * s * s);
      const nn = off.clone().normalize();
      part.vert([p.x, p.y, p.z], [nn.x, nn.y, nn.z], color(s), skin([p.x, p.y, p.z]));
    }
  }
  for (let k = 0; k < rings; k++) for (let j = 0; j < seg; j++) {
    const a = b0 + k * seg + j, b = b0 + k * seg + (j + 1) % seg, c = a + seg, d = b + seg;
    part.tri(a, c, b); part.tri(b, c, d);
  }
}

// ---------- the owl ----------
export function buildOwlGeometry(def) {
  const g = def.gen, pal = Object.fromEntries(Object.entries(g.pal).map(([k, v]) => [k, hex(v)]));
  const R = rng(g.seed);
  const main = new Part(), eyes = new Part(), iris = new Part(), shine = new Part();
  const one = (b) => () => [[b, 1]];
  const hs = g.head;

  // Torso / head blend over the neck.
  const torsoSkin = (p) => { const h = sstep(0.52, 0.70, p[1]); return [['body', 1 - h], ['head', h]]; };
  const headSkin = (p) => { const h = sstep(0.46, 0.64, p[1]); return [['body', 1 - h], ['head', h]]; };
  const bodyC = [0, 0.38, 0], bodyR = [0.30, 0.36, 0.27];
  const headC = [0, 0.82, 0.0], headR = [0.37 * hs, 0.31 * hs, 0.31 * hs];

  ellipsoid(main, { c: bodyC, r: bodyR, ws: 26, hs: 16, skin: torsoSkin, color: (p, n) => {
    const front = sstep(-0.1, 0.75, n.z) * (1 - sstep(0.1, 0.95, Math.abs(n.x)));
    const c = mix(pal.dark, pal.base, sstep(0.0, 0.9, n.y * 0.5 + 0.5 - (n.z < 0 ? 0.15 : 0)));
    return mix(c, pal.belly, front);
  } });
  ellipsoid(main, { c: headC, r: headR, ws: 28, hs: 18, skin: headSkin, color: (p, n) => mix(pal.base, pal.dark, 0.22 * (1 - clamp01(n.y * 0.5 + 0.5))) });

  // Facial disc: two soft lobes + brow ridge.
  for (const sx of [1, -1]) {
    ellipsoid(main, { c: [sx * 0.15 * hs, 0.835 * 1, 0.245 * hs], r: [0.2 * hs, 0.215 * hs, 0.085], ws: 20, hs: 12, skin: one('head'),
      color: (p, n, d) => mix(pal.face, pal.faceRim, sstep(0.55, 1.0, Math.hypot(d[0], d[1]))) });
  }
  ellipsoid(main, { c: [0, 0.88, 0.285 * hs], r: [0.06, 0.1, 0.05], ws: 10, hs: 8, skin: one('head'), color: () => pal.face });

  // Plumage scales: body rows + crown/back of head.
  const rowsBody = 12;
  for (let r = 0; r < rowsBody; r++) {
    const y = 0.10 + (r / (rowsBody - 1)) * 0.60; const t = (y - bodyC[1]) / bodyR[1]; if (Math.abs(t) >= 0.98) continue;
    const k = Math.sqrt(1 - t * t); const rx = bodyR[0] * k, rz = bodyR[2] * k;
    const count = Math.max(8, Math.round(26 * k)); const off = r % 2 ? 0.5 : 0;
    for (let i = 0; i < count; i++) {
      const ph = ((i + off) / count) * Math.PI * 2; const sinp = Math.sin(ph), cosp = Math.cos(ph);
      const p = [bodyC[0] + rx * sinp, y, bodyC[2] + rz * cosp];
      const n = new THREE.Vector3(sinp / bodyR[0] * k, t / bodyR[1], cosp / bodyR[2] * k).normalize();
      const front = cosp > 0.1 && Math.abs(sinp) < 0.8;
      const ptn = plumage(g, pal, R, r, i, front, y);
      scale(main, { p, n: [n.x, n.y, n.z], size: 0.052 * (1 + (1 - k) * 0.3), stretch: g.style === 'streaked' ? 1.9 : 1, c0: ptn[0], c1: ptn[1], skin: torsoSkin });
    }
  }
  for (let r = 0; r < 8; r++) {
    const y = 0.62 + (r / 7) * 0.44; const t = (y - headC[1]) / headR[1]; if (Math.abs(t) >= 0.97) continue;
    const k = Math.sqrt(1 - t * t); const count = Math.max(6, Math.round(24 * k)); const off = r % 2 ? 0.5 : 0;
    for (let i = 0; i < count; i++) {
      const ph = ((i + off) / count) * Math.PI * 2; const sinp = Math.sin(ph), cosp = Math.cos(ph);
      if (cosp > -0.15 && y < 1.02 && Math.abs(sinp) < 0.97 * 1.0 && cosp > 0.0) continue; // leave the face disc bare
      const p = [headC[0] + headR[0] * k * sinp, y, headC[2] + headR[2] * k * cosp];
      const n = new THREE.Vector3(sinp * k / headR[0], t / headR[1], cosp * k / headR[2]).normalize();
      const ptn = plumage(g, pal, R, r, i, false, y);
      scale(main, { p, n: [n.x, n.y, n.z], size: 0.046, stretch: g.style === 'streaked' ? 1.6 : 1, c0: mix(ptn[0], pal.base, 0.3), c1: mix(ptn[1], pal.dark, 0.25), skin: headSkin });
    }
  }

  // Ear tufts (always present for a uniform rig; tiny when the owl has none).
  const tl = Math.max(0.012, g.tuft);
  for (const [side, bn] of [[1, 'tuftL'], [-1, 'tuftR']]) {
    cone(main, { base: [side * 0.2 * hs, 1.04 * 1, 0.0], dir: [side * g.tuftTilt, 1, -0.15], r0: 0.055, r1: 0.006, len: tl + 0.01, seg: 8, flat: 0.7,
      skin: () => [[bn, 1]], color: (s) => mix(pal.tuft, pal.dark, s * 0.6) });
  }

  // Brows (thick feather tufts that carry expression).
  for (const [side, bn] of [[1, 'browL'], [-1, 'browR']]) {
    blade(main, { o: [side * 0.07, 0.955, 0.285], d: [side * 1, 0.18, 0], w: [0, 0, 1], len: 0.17, width: 0.03 * g.brow + 0.01, bend: 0.02, c0: pal.brow, c1: mix(pal.brow, pal.base, 0.5), skin: () => [[bn, 1]], seg: 4 });
  }

  // Beak
  const beakC = (s) => mix(pal.beak, mix(pal.beak, [0, 0, 0], 0.35), s * s);
  cone(main, { base: [0, 0.775, 0.315], dir: [0, -0.18, 1], r0: 0.052, r1: 0.008, len: 0.105, seg: 10, flat: 0.95, bend: 0.03, color: beakC, skin: one('head') });
  cone(main, { base: [0, 0.74, 0.30], dir: [0, -0.05, 1], r0: 0.04, r1: 0.008, len: 0.07, seg: 8, flat: 0.7, color: beakC, skin: one('jaw') });

  // Feet (toes + claws) and leg fluff
  for (const [side, bn] of [[1, 'legL'], [-1, 'legR']]) {
    ellipsoid(main, { c: [side * 0.12, 0.10, 0.03], r: [0.075, 0.1, 0.075], ws: 12, hs: 8, skin: one(bn), color: (p, n) => mix(pal.belly, pal.base, 0.3) });
    for (const a of [-0.45, 0, 0.45]) {
      cone(main, { base: [side * 0.12 + side * a * 0.05, 0.035, 0.07], dir: [side * a * 0.6, -0.12, 1], r0: 0.026, r1: 0.014, len: 0.1, seg: 6, color: () => pal.feet, skin: one(bn) });
      cone(main, { base: [side * 0.12 + side * a * 0.115, 0.012, 0.165], dir: [side * a * 0.5, -0.6, 0.8], r0: 0.012, r1: 0.002, len: 0.04, seg: 5, color: () => [0.12, 0.1, 0.1], skin: one(bn) });
    }
  }

  // Tail fan
  const tailSkin = () => [['tail', 1]];
  const nt = 7;
  for (let i = 0; i < nt; i++) {
    const a = ((i / (nt - 1)) * 2 - 1) * 0.55; const L = (0.3 - Math.abs(a) * 0.12) * g.tail;
    blade(main, { o: [Math.sin(a) * 0.03, 0.24, -0.2], d: [Math.sin(a), -0.55, -Math.cos(a)], w: [Math.cos(a), 0, Math.sin(a)], len: L, width: 0.055, bend: -0.03, seg: 6,
      c0: mix(pal.base, pal.dark, 0.3), c1: i % 2 ? pal.tip : mix(pal.tip, pal.accent, 0.35), skin: tailSkin, lift: i * 0.002 });
  }

  // Wings: arm + coverts + flight feathers, skinned along the 3-bone chain.
  for (const side of [1, -1]) {
    const S = side > 0 ? 'L' : 'R'; const sh = [side * 0.27, 0.58, -0.02];
    const joints = [[`wing${S}1`, 0.0], [`wing${S}2`, 0.45], [`wing${S}3`, 0.8]];
    const chain = new THREE.Vector3(side * 0.03, -0.37, -0.06).normalize(); const Lw = 0.78 * g.wing;
    const wskin = (p) => {
      const q = new THREE.Vector3(p[0] - sh[0], p[1] - sh[1], p[2] - sh[2]); const t = q.dot(chain) / Lw;
      const ws = joints.map(([n, jp], i) => [n, Math.max(0, 1 - Math.abs(t - jp) / (i === 0 ? 0.45 : 0.4))]);
      return ws.some((x) => x[1] > 0) ? ws : [[joints[2][0], 1]];
    };
    ellipsoid(main, { c: [side * 0.30, 0.46, -0.03], r: [0.075, 0.2, 0.15], ws: 14, hs: 10, skin: wskin, color: (p, n) => mix(pal.wing, pal.base, 0.35 + 0.3 * clamp01(n.y)) });
    const nf = 10;
    for (let i = 0; i < nf; i++) {
      const t = i / (nf - 1); const fan = -0.1 + t * 0.55; const len = (0.3 + 0.32 * (1 - Math.abs(t - 0.35) * 0.9)) * g.wing;
      const o = [sh[0] + side * (0.035 + 0.003 * i), sh[1] - 0.15 - t * 0.13, sh[2] - 0.02 - t * 0.14];
      blade(main, { o, d: [side * 0.05, -Math.cos(fan), -Math.sin(fan)], w: [0, -Math.sin(fan), Math.cos(fan)], len, width: 0.045, bend: side * 0.03, seg: 7,
        c0: mix(pal.wing, pal.base, 0.2), c1: i % 3 === 0 ? pal.tip : mix(pal.wing, pal.tip, 0.55 + 0.1 * (i % 2)), skin: wskin, lift: i * 0.0025 });
    }
    const nc = 9;
    for (let i = 0; i < nc; i++) {
      const t = i / (nc - 1);
      const o = [sh[0] + side * 0.062, sh[1] - 0.02 - t * 0.2, sh[2] + 0.07 - t * 0.12];
      blade(main, { o, d: [side * 0.04, -1, -0.12 - t * 0.2], w: [0, -0.12, 1], len: 0.2 * g.wing, width: 0.04, bend: side * 0.02, seg: 5,
        c0: mix(pal.base, pal.wing, 0.5), c1: mix(plumage(g, pal, R, i, i, false, 0.5)[1], pal.wing, 0.35), skin: wskin, lift: 0.012 + i * 0.002 });
    }
  }

  // Eyes: sclera, iris (+pupil), highlights.
  for (const [side, e, ir, pu] of [[1, 'eyeL', 'irisL', 'pupilL'], [-1, 'eyeR', 'irisR', 'pupilR']]) {
    const ec = [side * 0.15 * hs, 0.84, 0.30 * hs];
    ellipsoid(eyes, { c: ec, r: [g.eye, g.eye, g.eye], ws: 20, hs: 14, skin: one(e), color: (p, n) => mix(pal.white, mix(pal.white, pal.faceRim, 0.5), 1 - clamp01(n.z * 1.2)) });
    const ic = [ec[0], ec[1], ec[2] + g.eye * 0.74];
    ellipsoid(iris, { c: ic, r: [g.iris, g.iris, g.iris * 0.55], ws: 22, hs: 12, skin: one(ir), color: (p, n, d) => mix(pal.iris, pal.irisRim, sstep(0.35, 0.95, Math.hypot(d[0], d[1]))) });
    const pc = [ic[0], ic[1], ic[2] + g.iris * 0.2];
    ellipsoid(eyes, { c: pc, r: [g.iris * 0.52, g.iris * 0.52, g.iris * 0.4], ws: 16, hs: 10, skin: one(pu), color: () => [0.02, 0.02, 0.03] });
    // highlights stay on the eyeball (they do not follow the iris) — that is what makes the eyes look wet and alive
    ellipsoid(shine, { c: [ec[0] - side * -0.03, ec[1] + 0.04, ec[2] + g.eye * 0.95], r: [0.026, 0.03, 0.014], ws: 10, hs: 6, skin: one(e), color: () => [1, 1, 1] });
    ellipsoid(shine, { c: [ec[0] + side * 0.035, ec[1] - 0.035, ec[2] + g.eye * 0.96], r: [0.012, 0.012, 0.008], ws: 8, hs: 5, skin: one(e), color: () => [0.95, 0.98, 1] });
    // eyelid cap — rotates away to open, comes down for sleepy / calm
    ellipsoid(main, { c: ec, r: [g.eye * 1.09, g.eye * 1.09, g.eye * 1.09], ws: 18, hs: 10, thetaMax: Math.PI * 0.5, skin: one(side > 0 ? 'lidL' : 'lidR'), color: (p, n, d) => mix(pal.faceRim, pal.base, 0.5 + 0.5 * clamp01(d[1])) });
  }
  // Galaxy sparkle freckles (Nova)
  for (let i = 0; i < g.stars; i++) {
    const ph = R() * Math.PI * 2, y = 0.16 + R() * 0.55; const t = (y - bodyC[1]) / bodyR[1]; if (Math.abs(t) > 0.95) continue;
    const k = Math.sqrt(1 - t * t); const p = [bodyC[0] + bodyR[0] * k * Math.sin(ph) * 1.03, y, bodyC[2] + bodyR[2] * k * Math.cos(ph) * 1.03];
    const sz = 0.008 + R() * 0.008;
    ellipsoid(shine, { c: p, r: [sz, sz, sz], ws: 6, hs: 4, skin: torsoSkin, color: () => mix([1, 1, 1], pal.iris, R() * 0.6) });
  }

  const groups = [main, eyes, iris, shine].map((p) => p.geometry());
  return mergeGeometries(groups, true);
}

function plumage(g, pal, R, row, i, front, y) {
  const jit = (R() - 0.5) * 0.12;
  if (front) {
    if (g.style === 'spotted') return [mix(pal.belly, pal.accent, 0.78 + jit), mix(pal.belly, pal.dark, 0.18)];
    if (g.style === 'streaked') return [mix(pal.accent, pal.belly, 0.2 + jit), mix(pal.belly, pal.base, 0.15)];
    return [mix(pal.belly, pal.accent, 0.04 + jit + (row % 2) * 0.06), mix(pal.belly, pal.base, 0.42)];
  }
  if (g.style === 'spotted') return [mix(pal.base, pal.dark, 0.1 + jit), mix(pal.base, pal.accent, 0.45 + (R() < 0.18 ? 0.4 : 0))];
  if (g.style === 'streaked') return [mix(pal.base, pal.accent, 0.55 + jit), mix(pal.base, pal.dark, 0.25)];
  return [mix(pal.base, pal.accent, 0.2 + jit + (row % 2) * 0.1), mix(pal.base, pal.dark, 0.5)];
}
