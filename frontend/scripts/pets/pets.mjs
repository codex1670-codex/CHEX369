// CHEX PETS — procedural geometry for baby / teen / adult owls, cats and foxes.
// One skinned mesh per pet (5 primitives = 5 draw calls: fur, eyes+nose gloss, iris, highlights). Vertex colours only, so there are
// no textures to download or decode; fluffiness comes from hundreds of tiny overlapping fur locks. Facing +Z, up +Y, pet's left = +X.
// Every pet shares the owl rig's FACE bones (eyeL/irisL/pupilL/lidL/browL/tuftL/jaw...) so the existing OwlEngine expression layer
// (blink, gaze, brows, ears, speech-driven mouth) drives all of them unchanged.
import { V } from './glb.mjs';

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const mix = V.mix;
const nv = (a) => { a.x = a[0]; a.y = a[1]; a.z = a[2]; return a; };
export const hex = (h) => { const n = parseInt(h.replace('#', ''), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
function rng(seed) { let s = seed >>> 0; return () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

class Part {
  constructor(boneIdx) { this.pos = []; this.nor = []; this.col = []; this.idx = []; this.sk = []; this.bi = boneIdx; }
  get n() { return this.pos.length / 3; }
  vert(p, n, c, skin) {
    this.pos.push(p[0], p[1], p[2]); const nn = V.norm(n); this.nor.push(nn[0], nn[1], nn[2]); this.col.push(c[0], c[1], c[2]);
    const s = skin.slice().filter((x) => x[1] > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4); const t = s.reduce((a, x) => a + x[1], 0) || 1;
    if (!s.length) s.push(['root', 1]);
    while (s.length < 4) s.push(['root', 0]);
    this.sk.push(s.map((x) => [this.bi[x[0]] ?? 0, x[1] / t]));
    return this.n - 1;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  finish(name, material) {
    return { name, material, pos: new Float32Array(this.pos), nor: new Float32Array(this.nor), col: new Float32Array(this.col),
      joints: new Uint8Array(this.sk.flatMap((s) => s.map((x) => x[0]))), weights: new Float32Array(this.sk.flatMap((s) => s.map((x) => x[1]))), idx: new Uint32Array(this.idx) };
  }
}

// ---------------------------------------------------------------- primitives
function ellipsoid(part, { c, r, ws = 16, hs = 10, thetaMax = Math.PI, color, skin }) {
  const base = part.n;
  for (let iy = 0; iy <= hs; iy++) {
    const th = (iy / hs) * thetaMax;
    for (let ix = 0; ix <= ws; ix++) {
      const ph = (ix / ws) * Math.PI * 2; const d = [Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph)];
      const p = [c[0] + d[0] * r[0], c[1] + d[1] * r[1], c[2] + d[2] * r[2]]; const nn = V.norm([d[0] / r[0], d[1] / r[1], d[2] / r[2]]);
      part.vert(p, nn, color(p, nv(nn), d), skin(p));
    }
  }
  for (let iy = 0; iy < hs; iy++) for (let ix = 0; ix < ws; ix++) { const a = base + iy * (ws + 1) + ix, b = a + ws + 1; part.tri(a, b, a + 1); part.tri(a + 1, b, b + 1); }
}

// Elliptical tapered horn / ear / beak along a straight axis. wAxis = which way the wide side faces.
function taper(part, { base, dir, wAxis = [1, 0, 0], w0, w1, d0, d1, len, seg = 10, rings = 4, bend = 0, color, skin, cap = true }) {
  const D = V.norm(dir); let Wd = V.sub(wAxis, V.mul(D, V.dot(wAxis, D))); Wd = V.norm(Wd); const P = V.norm(V.cross(D, Wd));
  const b0 = part.n;
  for (let k = 0; k <= rings; k++) {
    const s = k / rings; const w = w0 + (w1 - w0) * s, d = d0 + (d1 - d0) * s; const ctr = V.madd(V.madd(base, D, len * s), P, bend * s * s);
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2; const off = V.add(V.mul(Wd, Math.cos(a) * w), V.mul(P, Math.sin(a) * d));
      part.vert(V.add(ctr, off), V.add(V.mul(Wd, Math.cos(a) / Math.max(w, 1e-3)), V.mul(P, Math.sin(a) / Math.max(d, 1e-3))), color(s, a), skin(ctr, s));
    }
  }
  for (let k = 0; k < rings; k++) for (let j = 0; j < seg; j++) { const a = b0 + k * seg + j, b = b0 + k * seg + (j + 1) % seg, c = a + seg, d = b + seg; part.tri(a, c, b); part.tri(b, c, d); }
  if (cap) { const tip = part.vert(V.madd(V.madd(base, D, len), P, bend), D, color(1, 0), skin(base, 1)); const last = b0 + rings * seg; for (let j = 0; j < seg; j++) part.tri(last + j, tip, last + (j + 1) % seg); }
}

// Tube along a polyline with per-point radius (tails, arms).
function tube(part, { pts, radii, seg = 8, color, skin, flat = 1 }) {
  const b0 = part.n; const n = pts.length; let ref = [0, 0, 1];
  for (let i = 0; i < n; i++) {
    const T = V.norm(V.sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]));
    if (Math.abs(V.dot(T, ref)) > 0.92) ref = [1, 0, 0];
    const A = V.norm(V.cross(T, ref)), B = V.norm(V.cross(T, A)); const s = i / (n - 1);
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2; const off = V.add(V.mul(A, Math.cos(a)), V.mul(B, Math.sin(a) * flat)); const p = V.madd(pts[i], off, radii[i]);
      part.vert(p, off, color(s, a, p), skin(p, s));
    }
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { const a = b0 + i * seg + j, b = b0 + i * seg + (j + 1) % seg, c = a + seg, d = b + seg; part.tri(a, c, b); part.tri(b, c, d); }
  const tipI = part.vert(V.madd(pts[n - 1], V.norm(V.sub(pts[n - 1], pts[n - 2])), radii[n - 1] * 0.7), V.sub(pts[n - 1], pts[n - 2]), color(1, 0, pts[n - 1]), skin(pts[n - 1], 1));
  for (let j = 0; j < seg; j++) part.tri(b0 + (n - 1) * seg + j, tipI, b0 + (n - 1) * seg + (j + 1) % seg);
}

// A fur lock: pointed, slightly lifted sliver. 5 vertices, 3 triangles. The whole "fluffy" look is made of these.
function lock(part, { p, n, d, w, len, lift, c0, c1, skin }) {
  // SOFT TUFT: a wide, rounded, nearly flat-lying fur lock (no spikes). Normals follow the surface so the shading blends into the body,
  // and the root colour is pulled toward the tip colour so tufts melt into the coat instead of reading as dark triangles.
  const N = V.norm(n), D = V.norm(V.madd(d, N, lift * 0.45)); const W = V.norm(V.cross(N, D));
  const r0 = mix(c0, c1, 0.45), rm = mix(c0, c1, 0.75), L = len * 0.78, ww = w * 1.35;
  const b0 = V.madd(p, N, 0.004); const at = (t, dn) => V.madd(V.madd(b0, D, L * t), N, L * dn + 0.004);
  const row = (t, dn, hw, col, nn) => [part.vert(V.madd(at(t, dn), W, -hw), nn, col, skin(p)), part.vert(V.madd(at(t, dn), W, hw), nn, col, skin(p))];
  const nSoft = V.norm(V.madd(N, D, 0.18));
  const A = row(0, 0, ww * 0.5, r0, N), B = row(0.38, 0.05, ww * 0.46, rm, N), C = row(0.7, 0.1, ww * 0.34, c1, nSoft), E = row(0.9, 0.13, ww * 0.16, c1, nSoft);
  const tip = part.vert(at(1, 0.15), nSoft, c1, skin(p));
  part.tri(A[0], A[1], B[0]); part.tri(A[1], B[1], B[0]); part.tri(B[0], B[1], C[0]); part.tri(B[1], C[1], C[0]);
  part.tri(C[0], C[1], E[0]); part.tri(C[1], E[1], E[0]); part.tri(E[0], E[1], tip);
}
function lockShell(part, { c, r, rows, perRow, y0, y1, skip = () => false, w, len, lift = 0.35, color, skin, R }) {
  for (let k = 0; k < rows; k++) {
    const y = y0 + (rows === 1 ? 0 : (k / (rows - 1)) * (y1 - y0)); const t = (y - c[1]) / r[1]; if (Math.abs(t) >= 0.96) continue;
    const kf = Math.sqrt(1 - t * t); const count = Math.max(5, Math.round(perRow * kf)); const off = k % 2 ? 0.5 : 0;
    for (let i = 0; i < count; i++) {
      const ph = ((i + off + (R() - 0.5) * 0.35) / count) * Math.PI * 2; const sp = Math.sin(ph), cp = Math.cos(ph);
      const p = [c[0] + r[0] * kf * sp, y, c[2] + r[2] * kf * cp]; const n = V.norm([sp * kf / r[0], t / r[1], cp * kf / r[2]]);
      if (skip(p, nv(n), sp, cp, y)) continue;
      let d = V.add([0, -1, 0], V.mul(n, n[1])); if (V.len(d) < 0.25) d = [sp, 0.05, cp];
      d = V.norm(V.add(d, [(R() - 0.5) * 0.28, (R() - 0.5) * 0.12, (R() - 0.5) * 0.28]));
      const cc = color(p, nv(n), k, i); const ln = len * (0.8 + R() * 0.45);
      lock(part, { p, n, d, w: w * (0.85 + R() * 0.4), len: ln, lift, c0: V.mul(cc[0], 0.8), c1: cc[1], skin });
    }
  }
}

function blade(part, { o, d, w, len, width, bend = 0, c0, c1, skin, seg = 5, lift = 0 }) {
  const D = V.norm(d), Wv = V.norm(w), N = V.norm(V.cross(D, Wv)); const O = V.madd(o, N, lift); const base = part.n; const cols = 5;
  for (let k = 0; k <= seg; k++) {
    const s = k / seg; const prof = (0.4 + 0.6 * Math.sin(Math.min(1, s * 2.4) * Math.PI / 2)) * Math.sqrt(Math.max(0.03, 1 - Math.pow(s, 2.6)));
    for (let j = 0; j < cols; j++) {
      const u = (j / (cols - 1)) * 2 - 1; let p = V.madd(O, D, len * s); p = V.madd(p, Wv, width * u * prof); p = V.madd(p, N, bend * s * s - 0.004 * Math.abs(u));
      const nn = V.norm(V.madd(N, Wv, -u * 0.35)); const col = mix(c0, c1, sstep(0, 1, s)); const sh = 1 - 0.1 * Math.abs(u);
      part.vert(p, nn, [col[0] * sh, col[1] * sh, col[2] * sh], skin(p, s));
    }
  }
  for (let k = 0; k < seg; k++) for (let j = 0; j < cols - 1; j++) { const a = base + k * cols + j, b = a + cols; part.tri(a, b, a + 1); part.tri(a + 1, b, b + 1); }
}
function featherScale(part, { p, n, size, stretch = 1, c0, c1, skin }) {
  const N = V.norm(n); let dn = V.add([0, -1, 0], V.mul(N, N[1])); if (V.len(dn) < 1e-3) dn = [0, 0, -1]; dn = V.norm(dn); const sd = V.norm(V.cross(N, dn));
  const ci = part.vert(V.madd(p, N, 0.012), N, c0, skin(p)); const ring = 6;
  for (let k = 0; k < ring; k++) {
    const a = (k / ring) * Math.PI * 2; const sx = Math.cos(a) * size * 0.85, sy = Math.sin(a); const dy = sy * size * (sy > 0 ? 1.2 * stretch : 0.5);
    const q = V.madd(V.madd(V.madd(p, sd, sx), dn, dy), N, 0.002); part.vert(q, V.norm(V.add(N, V.add(V.mul(sd, sx * 1.5), V.mul(dn, dy * 0.8)))), c1, skin(q));
  }
  for (let k = 0; k < ring; k++) part.tri(ci, ci + 1 + k, ci + 1 + ((k + 1) % ring));
}

// ---------------------------------------------------------------- stages & helpers
export const STAGE = {
  kid:   { hs: 1.30, bs: 0.80, eye: 1.32, ear: 1.12, limb: 0.80, tail: 0.88, fluff: 0.9 },
  teen:  { hs: 1.13, bs: 0.95, eye: 1.14, ear: 1.04, limb: 0.95, tail: 1.0, fluff: 1.0 },
  adult: { hs: 1.00, bs: 1.08, eye: 1.00, ear: 1.00, limb: 1.05, tail: 1.1, fluff: 1.1 },
};
// skin weights that follow a chain of joints (hat-function blend between neighbouring joints)
const chainSkin = (joints, reach = 1) => (p) => {
  const L = []; let acc = 0; L.push(0); for (let i = 1; i < joints.length; i++) { acc += V.len(V.sub(joints[i][1], joints[i - 1][1])); L.push(acc); }
  let s = 0; { let best = 1e9; for (let i = 0; i < joints.length - 1; i++) { const a = joints[i][1], b = joints[i + 1][1]; const ab = V.sub(b, a); const t = clamp01(V.dot(V.sub(p, a), ab) / (V.dot(ab, ab) || 1)); const q = V.madd(a, ab, t); const dd = V.len(V.sub(p, q)); if (dd < best) { best = dd; s = L[i] + t * (L[i + 1] - L[i]); } } }
  const out = joints.map(([n], i) => { const span = (i === 0 ? L[1] : i === joints.length - 1 ? L[i] - L[i - 1] : Math.max(L[i + 1] - L[i], L[i] - L[i - 1])) * reach; return [n, Math.max(0, 1 - Math.abs(s - L[i]) / (span || 1))]; });
  return out.some((x) => x[1] > 0) ? out : [[joints[joints.length - 1][0], 1]];
};
const one = (b) => () => [[b, 1]];

export function buildPet(def) {
  const S = STAGE[def.stage]; const sp = def.species; const R = rng(def.seed || 7);
  const pal = Object.fromEntries(Object.entries(def.pal).map(([k, v]) => [k, hex(v)]));
  const bs = S.bs, hs = S.hs, lk = S.limb;
  // ---- proportions (all derived once, written to anchors for the runtime wardrobe) ----
  const Rb = [0.27 * bs, 0.31 * bs, 0.25 * bs];
  const bodyC = [0, 0.03 + Rb[1] * 0.98, 0];
  const hr = [0.37 * hs, 0.30 * hs, 0.32 * hs];
  const neckY = bodyC[1] + Rb[1] * 0.68;
  const headC = [0, bodyC[1] + Rb[1] * 0.78 + hr[1] * 0.6, 0.03];
  const er = (sp === 'owl' ? 0.104 : 0.098) * S.eye;
  const exx = hr[0] * (sp === 'owl' ? 0.41 : 0.45), eyy = headC[1] + hr[1] * (sp === 'owl' ? 0.04 : 0.06);
  const zs = (x, y) => headC[2] + hr[2] * Math.sqrt(Math.max(0.05, 1 - (x / hr[0]) ** 2 - ((y - headC[1]) / hr[1]) ** 2));
  const eyeZ = zs(exx, eyy) - er * 0.28;
  const muzzleC = [0, headC[1] - hr[1] * 0.36, headC[2] + hr[2] * 0.78];
  const mouthY = headC[1] - hr[1] * 0.52, mouthZ = headC[2] + hr[2] * 0.72;
  const earY = headC[1] + hr[1] * 0.74, earX = hr[0] * (sp === 'fox' ? 0.56 : 0.58);
  const shoulder = (sd) => (sp === 'owl' ? [sd * Rb[0] * 1.02, bodyC[1] + Rb[1] * 0.42, Rb[2] * 0.30] : [sd * Rb[0] * 0.86, bodyC[1] + Rb[1] * 0.42, Rb[2] * 0.52]);
  const armL = 0.15 * lk;
  const tailRoot = [0, bodyC[1] - Rb[1] * 0.55, -Rb[2] * 0.82];

  // ---- skeleton ----
  const bones = [];
  const B = (name, parent, world) => bones.push({ name, parent, world });
  B('root', null, [0, 0, 0]); B('body', 'root', bodyC);
  B('tail', 'body', tailRoot);
  let tailPts = null;
  if (sp !== 'owl') {
    const tl = (sp === 'fox' ? 0.62 : 0.5) * S.tail;
    const curl = sp === 'fox' ? 0.5 : 0.8;
    tailPts = Array.from({ length: 9 }, (_, i) => { const s = i / 8; return [tailRoot[0] + 0.40 * Math.sin(s * 1.5) * (0.5 + 0.5 * s) * (sp === 'fox' ? 0.95 : 1), tailRoot[1] + 0.02 + tl * 0.55 * Math.pow(s, sp === 'fox' ? 1.15 : 1.35) * (1 + curl * 0.35 * s), tailRoot[2] - 0.12 * Math.sin(s * Math.PI) - 0.02 * s]; });
    B('tail2', 'tail', tailPts[3]); B('tail3', 'tail2', tailPts[6]);
  }
  B('legL', 'root', [Rb[0] * 0.62, 0.08, Rb[2] * 0.5]); B('legR', 'root', [-Rb[0] * 0.62, 0.08, Rb[2] * 0.5]);
  B('head', 'body', [0, neckY, 0.0]); B('jaw', 'head', [0, mouthY, mouthZ - 0.05]);
  B('tuftL', 'head', [earX, earY, headC[2] - hr[2] * 0.05]); B('tuftR', 'head', [-earX, earY, headC[2] - hr[2] * 0.05]);
  const browY = eyy + er * 1.45;
  B('browL', 'head', [exx, browY, eyeZ + er * 0.5]); B('browR', 'head', [-exx, browY, eyeZ + er * 0.5]);
  for (const [sd, S2] of [[1, 'L'], [-1, 'R']]) {
    B(`eye${S2}`, 'head', [sd * exx, eyy, eyeZ]); B(`iris${S2}`, `eye${S2}`, [sd * exx, eyy, eyeZ + er * 0.74]); B(`pupil${S2}`, `iris${S2}`, [sd * exx, eyy, eyeZ + er * 0.82]);
  }
  B('lidL', 'head', [exx, eyy, eyeZ]); B('lidR', 'head', [-exx, eyy, eyeZ]);
  const limb = sp === 'owl' ? 'wing' : 'arm';
  const armJ = {};
  for (const [sd, S2] of [[1, 'L'], [-1, 'R']]) {
    const s0 = shoulder(sd); const L = sp === 'owl' ? 0.78 * (def.wing || 1) * (0.7 + 0.3 * bs) : armL * 2.2;
    const j = sp === 'owl' ? [s0, V.add(s0, [sd * 0.03, -0.37 * (L / 0.78) * 0.9, -0.06]), V.add(s0, [sd * 0.05, -0.37 * (L / 0.78) * 1.5, -0.1])] : [s0, V.add(s0, [-sd * 0.012, -armL * 0.9, 0.05]), V.add(s0, [-sd * 0.03, -armL * 1.7, 0.1])];
    armJ[S2] = j; B(`${limb}${S2}1`, 'body', j[0]); B(`${limb}${S2}2`, `${limb}${S2}1`, j[1]); B(`${limb}${S2}3`, `${limb}${S2}2`, j[2]);
  }
  const bi = Object.fromEntries(bones.map((b, i) => [b.name, i]));
  const fur = new Part(bi), eyes = new Part(bi), iris = new Part(bi), shine = new Part(bi);

  const torsoSkin = (p) => { const h = sstep(neckY - 0.07, neckY + 0.09, p[1]); return [['body', 1 - h], ['head', h]]; };
  const headSkin = (p) => { const h = sstep(neckY - 0.1, neckY + 0.05, p[1]); return [['body', 1 - h], ['head', h]]; };
  const topY = headC[1] + hr[1];

  if (sp === 'owl') buildOwl();
  else buildFurry();

  // =========================================================== OWL
  function buildOwl() {
    const style = def.style || 'scalloped';
    const front = (n) => sstep(-0.1, 0.75, n.z) * (1 - sstep(0.1, 0.95, Math.abs(n.x)));
    ellipsoid(fur, { c: bodyC, r: Rb, ws: 22, hs: 14, skin: torsoSkin, color: (p, n) => mix(mix(pal.dark, pal.base, sstep(0, 0.9, n.y * 0.5 + 0.5 - (n.z < 0 ? 0.15 : 0))), pal.belly, front(n)) });
    ellipsoid(fur, { c: headC, r: hr, ws: 24, hs: 16, skin: headSkin, color: (p, n) => mix(pal.base, pal.dark, 0.22 * (1 - clamp01(n.y * 0.5 + 0.5))) });
    for (const sx of [1, -1]) ellipsoid(fur, { c: [sx * exx * 0.95, eyy - hr[1] * 0.02, headC[2] + hr[2] * 0.76], r: [hr[0] * 0.55, hr[1] * 0.7, 0.085], ws: 16, hs: 10, skin: one('head'), color: (p, n, d) => mix(pal.face, pal.faceRim || pal.dark, sstep(0.55, 1.0, Math.hypot(d[0], d[1]))) });
    ellipsoid(fur, { c: [0, eyy + hr[1] * 0.12, headC[2] + hr[2] * 0.9], r: [0.06, 0.1, 0.05], ws: 8, hs: 6, skin: one('head'), color: () => pal.face });
    // plumage: overlapping feather scales over body + crown
    const rows = Math.round(10 * Math.max(0.8, bs));
    for (let r = 0; r < rows; r++) {
      const y = bodyC[1] - Rb[1] * 0.75 + (r / (rows - 1)) * Rb[1] * 1.75; const t = (y - bodyC[1]) / Rb[1]; if (Math.abs(t) >= 0.97) continue;
      const k = Math.sqrt(1 - t * t); const count = Math.max(7, Math.round(22 * k * bs)); const off = r % 2 ? 0.5 : 0;
      for (let i = 0; i < count; i++) {
        const ph = ((i + off) / count) * Math.PI * 2; const sn = Math.sin(ph), cs = Math.cos(ph);
        const p = [Rb[0] * k * sn, y, Rb[2] * k * cs]; const n = V.norm([sn * k / Rb[0], t / Rb[1], cs * k / Rb[2]]); const fr = cs > 0.1 && Math.abs(sn) < 0.8;
        const j = (R() - 0.5) * 0.12; let c0, c1;
        if (fr) { c0 = mix(pal.belly, pal.accent, style === 'spotted' ? 0.7 + j : 0.06 + j + (r % 2) * 0.06); c1 = mix(pal.belly, pal.base, 0.4); }
        else { c0 = mix(pal.base, pal.dark, 0.12 + j + (r % 2) * 0.08); c1 = mix(pal.base, pal.accent, 0.4 + (R() < 0.15 ? 0.4 : 0)); }
        featherScale(fur, { p, n, size: 0.052 * (1 + (1 - k) * 0.3) * (0.8 + 0.25 * bs), c0, c1, skin: torsoSkin });
      }
    }
    for (let r = 0; r < 6; r++) {
      const y = headC[1] - hr[1] * 0.1 + (r / 5) * hr[1] * 1.0; const t = (y - headC[1]) / hr[1]; if (Math.abs(t) >= 0.96) continue;
      const k = Math.sqrt(1 - t * t); const count = Math.max(6, Math.round(20 * k * hs)); const off = r % 2 ? 0.5 : 0;
      for (let i = 0; i < count; i++) {
        const ph = ((i + off) / count) * Math.PI * 2; const sn = Math.sin(ph), cs = Math.cos(ph); if (cs > 0.0) continue;
        const p = [headC[0] + hr[0] * k * sn, y, headC[2] + hr[2] * k * cs]; const n = V.norm([sn * k / hr[0], t / hr[1], cs * k / hr[2]]);
        featherScale(fur, { p, n, size: 0.046 * hs ** 0.5, c0: mix(pal.base, pal.dark, 0.2), c1: mix(pal.base, pal.accent, 0.4), skin: headSkin });
      }
    }
    // ear tufts
    const tl = (def.tuft ?? 0.08) * S.ear;
    for (const [sd, bn] of [[1, 'tuftL'], [-1, 'tuftR']]) taper(fur, { base: [sd * earX * 0.8, topY - 0.06, headC[2] - 0.02], dir: [sd * 0.25, 1, -0.15], wAxis: [1, 0, 0], w0: 0.055, w1: 0.008, d0: 0.04, d1: 0.006, len: tl + 0.04, seg: 8, rings: 3, skin: one(bn), color: (s) => mix(pal.tuft || pal.dark, pal.dark, s * 0.6) });
    // brows
    for (const [sd, bn] of [[1, 'browL'], [-1, 'browR']]) blade(fur, { o: [sd * exx * 0.55, browY, eyeZ + er * 0.4], d: [sd, 0.18, 0], w: [0, 0, 1], len: 0.16, width: 0.03 * (def.brow || 1) + 0.01, bend: 0.02, c0: pal.dark, c1: mix(pal.dark, pal.base, 0.5), skin: one(bn), seg: 3 });
    // beak
    const beakC = (s) => mix(pal.nose, mix(pal.nose, [0, 0, 0], 0.35), s * s);
    taper(fur, { base: [0, eyy - hr[1] * 0.2, headC[2] + hr[2] * 0.98], dir: [0, -0.2, 1], w0: 0.05, w1: 0.008, d0: 0.05, d1: 0.008, len: 0.1, seg: 8, rings: 3, color: beakC, skin: one('head') });
    taper(fur, { base: [0, mouthY, mouthZ + 0.1], dir: [0, -0.05, 1], w0: 0.04, w1: 0.008, d0: 0.026, d1: 0.006, len: 0.06, seg: 8, rings: 2, color: beakC, skin: one('jaw') });
    // feet + toes
    for (const [sd, bn] of [[1, 'legL'], [-1, 'legR']]) {
      ellipsoid(fur, { c: [sd * Rb[0] * 0.62, 0.085, Rb[2] * 0.5], r: [0.07, 0.09, 0.08], ws: 10, hs: 7, skin: one(bn), color: () => mix(pal.belly, pal.base, 0.3) });
      for (const a of [-0.45, 0, 0.45]) taper(fur, { base: [sd * (Rb[0] * 0.62 + a * 0.05), 0.04, Rb[2] * 0.5 + 0.04], dir: [sd * a * 0.6, -0.1, 1], w0: 0.024, w1: 0.013, d0: 0.022, d1: 0.012, len: 0.1, seg: 6, rings: 2, color: () => pal.nose, skin: one(bn) });
    }
    // tail fan
    for (let i = 0; i < 7; i++) {
      const a = ((i / 6) * 2 - 1) * 0.55; blade(fur, { o: [Math.sin(a) * 0.03, tailRoot[1], tailRoot[2]], d: [Math.sin(a), -0.55, -Math.cos(a)], w: [Math.cos(a), 0, Math.sin(a)], len: (0.28 - Math.abs(a) * 0.1) * S.tail, width: 0.05, bend: -0.03, seg: 5, c0: mix(pal.base, pal.dark, 0.3), c1: i % 2 ? pal.tip : mix(pal.tip, pal.accent, 0.35), skin: one('tail'), lift: i * 0.002 });
    }
    // wings (3-bone chain): arm shell + coverts + flight feathers
    for (const sd of [1, -1]) {
      const S2 = sd > 0 ? 'L' : 'R'; const j = armJ[S2]; const sk = chainSkin([[`wing${S2}1`, j[0]], [`wing${S2}2`, j[1]], [`wing${S2}3`, j[2]]]);
      const Lw = V.len(V.sub(j[2], j[0])) * 1.25;
      ellipsoid(fur, { c: V.mix(j[0], j[1], 0.55), r: [0.07 * lk, Lw * 0.3, 0.13], ws: 12, hs: 8, skin: sk, color: (p, n) => mix(pal.wing, pal.base, 0.35 + 0.3 * clamp01(n.y)) });
      for (let i = 0; i < 8; i++) {
        const t = i / 7; const fan = -0.1 + t * 0.5; const len = (0.16 + 0.15 * (1 - Math.abs(t - 0.35) * 0.9)) * (0.6 + 0.4 * bs);
        blade(fur, { o: [j[0][0] + sd * (0.04 + 0.003 * i), j[0][1] - 0.1 - t * 0.1, j[0][2] - 0.02 - t * 0.12], d: [sd * 0.05, -Math.cos(fan), -Math.sin(fan)], w: [0, -Math.sin(fan), Math.cos(fan)], len, width: 0.04, bend: sd * 0.03, seg: 5,
          c0: mix(pal.wing, pal.base, 0.2), c1: i % 3 === 0 ? pal.tip : mix(pal.wing, pal.tip, 0.55), skin: sk, lift: i * 0.0025 });
      }
    }
    eyesAndMore(true);
  }

  // =========================================================== CAT / FOX
  function buildFurry() {
    const fox = sp === 'fox';
    const stripe = def.pattern === 'tabby';
    const tabby = (p, n, c) => { const ang = Math.atan2(p[0], p[2] + 1e-3); const s = Math.sin(ang * 6 + Math.sin(p[1] * 11) * 1.4); const k = sstep(0.62, 0.86, s) * (1 - sstep(0.35, 0.8, n.z)); return mix(c, pal.dark, k * 0.65); };
    const bibMix = (n, p) => sstep(0.05, 0.6, n.z) * (1 - sstep(0.35, 0.95, Math.abs(n.x))) * sstep(bodyC[1] - Rb[1] * 0.9, bodyC[1] + Rb[1] * 0.2, p[1] + 0.12);
    const bodyCol = (p, n) => { let c = mix(pal.dark, pal.base, 0.55 + 0.45 * clamp01(n.y * 0.5 + 0.5)); if (stripe) c = tabby(p, n, c); return mix(c, pal.belly, bibMix(n, p)); };
    // torso + haunches
    ellipsoid(fur, { c: bodyC, r: Rb, ws: 20, hs: 14, skin: torsoSkin, color: bodyCol });
    for (const sd of [1, -1]) ellipsoid(fur, { c: [sd * Rb[0] * 0.78, bodyC[1] - Rb[1] * 0.45, -Rb[2] * 0.1], r: [Rb[0] * 0.5, Rb[1] * 0.5, Rb[2] * 0.7], ws: 12, hs: 8, skin: one('body'), color: (p, n) => { const c = mix(pal.dark, pal.base, 0.6 + 0.4 * clamp01(n.y * 0.5 + 0.5)); return stripe ? tabby(p, n, c) : c; } });
    // head
    const headCol = (p, n) => { let c = mix(pal.base, pal.dark, 0.18 * (1 - clamp01(n.y * 0.5 + 0.5))); if (stripe) { const m = sstep(0.8, 1.0, n.y) * sstep(-0.3, 0.2, Math.abs(Math.sin((p[0]) * 26))); c = mix(c, pal.dark, m * 0.55); } return c; };
    ellipsoid(fur, { c: headC, r: hr, ws: 24, hs: 16, skin: headSkin, color: headCol });
    // cheek fluff (wide, light) + muzzle + chin
    for (const sd of [1, -1]) ellipsoid(fur, { c: [sd * hr[0] * 0.62, headC[1] - hr[1] * 0.3, headC[2] + hr[2] * 0.3], r: [hr[0] * 0.34, hr[1] * 0.3, hr[2] * 0.34], ws: 12, hs: 8, skin: one('head'), color: (p, n) => mix(pal.base, pal.face, 0.55 + 0.4 * clamp01(n.z)) });
    ellipsoid(fur, { c: muzzleC, r: [hr[0] * (fox ? 0.27 : 0.32), hr[1] * (fox ? 0.21 : 0.22), hr[2] * (fox ? 0.34 : 0.27)], ws: 16, hs: 10, skin: one('head'), color: (p, n) => mix(pal.face, pal.belly, 0.4 + 0.4 * clamp01(n.y)) });
    // mouth interior + lower jaw (rotates open while the pet speaks)
    ellipsoid(fur, { c: [0, mouthY + 0.01, mouthZ - 0.02], r: [hr[0] * 0.17, hr[1] * 0.07, hr[2] * 0.18], ws: 10, hs: 6, skin: one('head'), color: () => hex('#7a2f3f') });
    ellipsoid(fur, { c: [0, mouthY - 0.005, mouthZ + 0.015], r: [hr[0] * 0.19, hr[1] * 0.075, hr[2] * 0.2], ws: 12, hs: 8, skin: one('jaw'), color: (p, n) => mix(pal.belly, pal.face, 0.5) });
    // nose (glossy) + tiny whisker-pad dots
    const noseC = [0, headC[1] - hr[1] * 0.26, muzzleC[2] + hr[2] * (fox ? 0.32 : 0.26)];
    ellipsoid(eyes, { c: noseC, r: [hr[0] * (fox ? 0.08 : 0.075), hr[1] * 0.06, hr[2] * 0.05], ws: 12, hs: 8, skin: one('head'), color: (p, n) => mix(pal.nose, [1, 1, 1], 0.12 * clamp01(n.y)) });
    ellipsoid(shine, { c: [noseC[0] - 0.012, noseC[1] + 0.012, noseC[2] + hr[2] * 0.035], r: [0.011, 0.007, 0.006], ws: 6, hs: 4, skin: one('head'), color: () => [1, 1, 1] });
    for (const sd of [1, -1]) for (let k = 0; k < 3; k++) ellipsoid(fur, { c: [sd * (hr[0] * 0.17 + k * 0.012), muzzleC[1] + 0.002 - k * 0.012, muzzleC[2] + hr[2] * 0.19 - k * 0.004], r: [0.006, 0.006, 0.004], ws: 5, hs: 3, skin: one('head'), color: () => mix(pal.dark, pal.face, 0.2) });
    // blush (kids)
    if (def.stage === 'kid') for (const sd of [1, -1]) ellipsoid(fur, { c: [sd * exx * 1.5, eyy - er * 1.5, zs(sd * exx * 1.5, eyy - er * 1.5) - 0.012], r: [0.05, 0.028, 0.012], ws: 8, hs: 5, skin: one('head'), color: () => mix(pal.face, hex('#ff8fa8'), 0.7) });
    // ears
    const el = (fox ? 0.27 : 0.19) * S.ear; const ew = (fox ? 0.12 : 0.12) * S.ear * (def.stage === 'kid' ? 1.08 : 1);
    for (const [sd, bn] of [[1, 'tuftL'], [-1, 'tuftR']]) {
      const base = [sd * earX, earY - 0.07, headC[2] - hr[2] * 0.08]; const dir = [sd * (fox ? 0.28 : 0.36), 1, -0.16];
      taper(fur, { base, dir, wAxis: [1, 0, 0], w0: ew, w1: 0.012, d0: 0.045, d1: 0.01, len: el, seg: 10, rings: 4, skin: one(bn), color: (s) => (fox ? mix(pal.base, pal.dark, sstep(0.55, 1, s)) : mix(pal.base, pal.dark, s * 0.3)) });
      taper(fur, { base: V.add(base, [sd * 0.002, 0.012, 0.028]), dir, wAxis: [1, 0, 0], w0: ew * 0.66, w1: 0.008, d0: 0.02, d1: 0.006, len: el * 0.82, seg: 8, rings: 3, skin: one(bn), color: (s) => mix(pal.inner, pal.belly, s * 0.5) });
    }
    // brows: cat = dark tabby dash, fox = pale eyebrow dot
    for (const [sd, bn] of [[1, 'browL'], [-1, 'browR']]) ellipsoid(fur, { c: [sd * exx, browY, eyeZ + er * 0.45], r: [er * (fox ? 0.5 : 0.65), er * 0.2, er * 0.25], ws: 8, hs: 5, skin: one(bn), color: () => (fox ? pal.belly : mix(pal.dark, pal.base, 0.35)) });
    // fur locks: head (back / top / sides / cheek ruff), body, chest ruff
    const F = S.fluff; const lockW = 0.05 * (0.9 + 0.15 * hs), lockL = 0.075 * F;
    const faceZone = (p, n, sp_, cp, y) => cp > 0.2 && y < headC[1] + hr[1] * 0.62 && Math.abs(sp_) < 0.97;
    lockShell(fur, { c: headC, r: hr, rows: 8, perRow: 26, y0: headC[1] - hr[1] * 0.55, y1: headC[1] + hr[1] * 0.92, skip: faceZone, w: lockW * 1.4, len: lockL * 0.85, lift: 0.22, R, skin: headSkin,
      color: (p, n) => [mix(pal.base, pal.dark, 0.25), mix(pal.base, pal.face, 0.35 + 0.3 * clamp01(n.y))] });
    for (const sd of [1, -1]) lockShell(fur, { c: [sd * hr[0] * 0.66, headC[1] - hr[1] * 0.3, headC[2] + hr[2] * 0.16], r: [hr[0] * 0.38, hr[1] * 0.3, hr[2] * 0.4], rows: 4, perRow: 12, y0: headC[1] - hr[1] * 0.5, y1: headC[1] - hr[1] * 0.08, skip: (p, n) => n.z > 0.55 || n.x * sd < 0.1, w: lockW * 1.6, len: lockL * 1.15, lift: 0.5, R, skin: one('head'),
      color: () => [mix(pal.base, pal.face, 0.5), mix(pal.face, pal.belly, 0.55)] });
    lockShell(fur, { c: bodyC, r: Rb, rows: 8, perRow: 24, y0: bodyC[1] - Rb[1] * 0.78, y1: bodyC[1] + Rb[1] * 0.8, w: lockW * 1.45, len: lockL * 0.9, lift: 0.2, R, skin: torsoSkin,
      skip: (p, n, s_, c_) => c_ > 0.55 && Math.abs(s_) < 0.7 && p[1] < bodyC[1] + Rb[1] * 0.3 && false,
      color: (p, n) => { const c = bodyCol(p, n); return [mix(c, pal.dark, 0.15), mix(c, pal.belly, 0.06 + 0.5 * bibMix(n, p))]; } });
    // chest ruff (big, soft, light)
    lockShell(fur, { c: [0, bodyC[1] + Rb[1] * 0.45, Rb[2] * 0.2], r: [Rb[0] * 0.9, Rb[1] * 0.38, Rb[2] * 0.8], rows: 4, perRow: 16, y0: bodyC[1] + Rb[1] * 0.2, y1: bodyC[1] + Rb[1] * 0.6, skip: (p, n) => n.z < 0.2, w: lockW * 1.6, len: lockL * 1.1, lift: 0.4, R, skin: torsoSkin,
      color: () => [mix(pal.belly, pal.base, 0.45), mix(pal.belly, pal.base, 0.1)] });

    // arms (front paws): 3-bone tube + paw
    for (const sd of [1, -1]) {
      const S2 = sd > 0 ? 'L' : 'R'; const j = armJ[S2]; const sk = chainSkin([[`arm${S2}1`, j[0]], [`arm${S2}2`, j[1]], [`arm${S2}3`, j[2]]]);
      const tip = V.add(j[2], [0, -armL * 0.35, 0.05]);
      const pts = [V.add(j[0], [0, 0.03, 0]), j[0], j[1], j[2], tip]; const rad = [0.055 * lk, 0.058 * lk, 0.05 * lk, 0.048 * lk, 0.05 * lk];
      const sock = fox ? pal.dark : mix(pal.base, pal.belly, 0.75);
      tube(fur, { pts, radii: rad, seg: 8, skin: sk, color: (s) => mix(mix(pal.base, pal.dark, 0.1), sock, sstep(0.45, 0.85, s)) });
      ellipsoid(fur, { c: V.add(tip, [0, -0.005, 0.015]), r: [0.056 * lk, 0.045 * lk, 0.062 * lk], ws: 10, hs: 7, skin: one(`arm${S2}3`), color: () => sock });
      for (const o of [-1, 0, 1]) ellipsoid(fur, { c: V.add(tip, [o * 0.026 * lk, -0.014, 0.05 * lk]), r: [0.017 * lk, 0.016 * lk, 0.017 * lk], ws: 6, hs: 4, skin: one(`arm${S2}3`), color: () => mix(sock, [0, 0, 0], 0.08) });
    }
    // hind paws (seated) with toe beans
    for (const [sd, bn] of [[1, 'legL'], [-1, 'legR']]) {
      const c = [sd * Rb[0] * 0.66, 0.06, Rb[2] * 0.62]; const sock = fox ? pal.dark : mix(pal.base, pal.belly, 0.75);
      ellipsoid(fur, { c, r: [0.085 * lk, 0.065 * lk, 0.12 * lk], ws: 12, hs: 8, skin: one(bn), color: () => sock });
      for (const o of [-1, 0, 1]) ellipsoid(fur, { c: [c[0] + o * 0.03 * lk, 0.035, c[2] + 0.105 * lk], r: [0.02 * lk, 0.018 * lk, 0.02 * lk], ws: 6, hs: 4, skin: one(bn), color: () => mix(sock, [0, 0, 0], 0.06) });
    }
    // tail: tapered tube + fluffy locks; fox gets a white tip, cat a darker ringed tail
    const tj = [['tail', tailRoot], ['tail2', tailPts[3]], ['tail3', tailPts[6]]]; const tsk = chainSkin(tj, 1.1);
    const tr0 = (fox ? 0.075 : 0.045) * S.tail, trm = (fox ? 0.125 : 0.05) * S.tail, trt = (fox ? 0.045 : 0.032) * S.tail;
    const radii = tailPts.map((_, i) => { const s = i / 8; return s < 0.55 ? tr0 + (trm - tr0) * (s / 0.55) : trm + (trt - trm) * ((s - 0.55) / 0.45) ** 1.3; });
    const tailCol = (s, a, p) => { let c = mix(pal.base, pal.dark, 0.15); if (fox) return mix(c, pal.tip, sstep(0.72, 0.84, s)); if (stripe) c = mix(c, pal.dark, 0.55 * sstep(0.5, 0.8, Math.sin(s * 30))); return mix(c, pal.dark, sstep(0.88, 1, s) * 0.5); };
    tube(fur, { pts: tailPts, radii, seg: 10, skin: tsk, color: tailCol });
    const tn = tailPts.length;
    for (let i = 1; i < tn; i++) for (let j = 0; j < (fox ? 9 : 5); j++) {
      const T = V.norm(V.sub(tailPts[Math.min(tn - 1, i + 1)], tailPts[i - 1])); const ref = Math.abs(T[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]; const A = V.norm(V.cross(T, ref)), Bv = V.norm(V.cross(T, A));
      const a = (j / (fox ? 9 : 5)) * Math.PI * 2 + i * 0.7; const nrm = V.add(V.mul(A, Math.cos(a)), V.mul(Bv, Math.sin(a))); const p = V.madd(tailPts[i], nrm, radii[i]);
      const cc = tailCol(i / 8, a, p); lock(fur, { p, n: nrm, d: V.add(T, V.mul(nrm, 0.25)), w: 0.045 * S.tail, len: (fox ? 0.1 : 0.06) * S.tail * (0.8 + R() * 0.5), lift: 0.35, c0: V.mul(cc, 0.82), c1: mix(cc, [1, 1, 1], 0.1), skin: tsk });
    }
    eyesAndMore(false);
  }

  // =========================================================== EYES (shared)
  function eyesAndMore(isOwl) {
    const ir = isOwl ? er * 0.8 : er * 0.88;
    for (const [sd, e, irs, pu, lid] of [[1, 'eyeL', 'irisL', 'pupilL', 'lidL'], [-1, 'eyeR', 'irisR', 'pupilR', 'lidR']]) {
      const ec = [sd * exx, eyy, eyeZ];
      ellipsoid(eyes, { c: ec, r: [er, er * (isOwl ? 1 : 1.06), er], ws: 18, hs: 12, skin: one(e), color: (p, n) => mix(pal.white, mix(pal.white, pal.faceRim || pal.face, 0.5), 1 - clamp01(n.z * 1.2)) });
      const ic = [ec[0], ec[1], ec[2] + er * 0.7];
      ellipsoid(iris, { c: ic, r: [ir, ir * (isOwl ? 1 : 1.06), ir * 0.55], ws: 20, hs: 10, skin: one(irs), color: (p, n, d) => mix(pal.iris, pal.irisRim, sstep(0.3, 0.95, Math.hypot(d[0], d[1]))) });
      const pc = [ic[0], ic[1], ic[2] + ir * 0.22];
      ellipsoid(eyes, { c: pc, r: [ir * (isOwl ? 0.52 : 0.56), ir * (isOwl ? 0.52 : 0.62), ir * 0.4], ws: 14, hs: 8, skin: one(pu), color: () => [0.02, 0.02, 0.03] });
      // wet highlights stay on the eyeball (they don't follow the iris)
      ellipsoid(shine, { c: [ec[0] + sd * -0.03, ec[1] + er * 0.42, ec[2] + er * 0.97], r: [er * 0.27, er * 0.3, er * 0.14], ws: 8, hs: 5, skin: one(e), color: () => [1, 1, 1] });
      ellipsoid(shine, { c: [ec[0] + sd * 0.035, ec[1] - er * 0.36, ec[2] + er * 0.98], r: [er * 0.12, er * 0.12, er * 0.08], ws: 6, hs: 4, skin: one(e), color: () => [0.95, 0.98, 1] });
      // eyelid cap — rotated away when open, comes down for calm / sleepy
      ellipsoid(fur, { c: ec, r: [er * 1.1, er * 1.12, er * 1.1], ws: 14, hs: 8, thetaMax: Math.PI * 0.5, skin: one(lid), color: (p, n, d) => mix(pal.faceRim || pal.base, pal.base, 0.5 + 0.5 * clamp01(d[1])) });
    }
  }

  const prims = [fur.finish('fur', 'fur'), eyes.finish('eyes', 'eyes'), iris.finish('iris', 'iris'), shine.finish('shine', 'shine')];
  const anchors = {
    species: sp, stage: def.stage, bodyC, bodyR: Rb, headC, headR: hr, neckY, topY, eye: [exx, eyy, eyeZ], eyeR: er, muzzle: muzzleC, earBase: [earX, earY], shoulderY: bodyC[1] + Rb[1] * 0.42,
    round: (n = 3) => 0,
  };
  delete anchors.round;
  return { bones, prims, anchors, tris: prims.reduce((a, p) => a + p.idx.length / 3, 0), verts: prims.reduce((a, p) => a + p.pos.length / 3, 0) };
}

export const MATERIALS = [
  { name: 'fur', rough: 0.9, doubleSided: true }, { name: 'eyes', rough: 0.14 }, { name: 'iris', rough: 0.2 }, { name: 'shine', unlit: true },
];
export const _helpers = { hex, mix };
