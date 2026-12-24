// DEV ONLY. Builds the CHEX Pets fantasy world as a real lit 3D scene and renders it in layers (far / mid / near / podium) so
// scripts/pets/render-world.py can composite them (clouds, haze, glow, depth of field) into the optimized background images the page ships.
// /pets-world-lab.html?aspect=land|port&w=2560   ->  window.__world.render(layer)
import * as THREE from 'three';

const q = new URLSearchParams(location.search);
const PORT = q.get('aspect') === 'port';
const W = Number(q.get('w')) || (PORT ? 1440 : 2560), H = PORT ? Math.round(W * 16 / 9) : Math.round(W * 9 / 16);
const cv = document.getElementById('c'); cv.width = W; cv.height = H; cv.style.width = W + 'px'; cv.style.height = H + 'px';
const renderer = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(W, H, false); renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08;

// ---------- helpers ----------
const rng = (seed) => { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
const FOV = 32, CAMZ = 100, tanH = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const camera = new THREE.PerspectiveCamera(FOV, W / H, 1, 900); camera.position.set(0, 0, CAMZ); camera.lookAt(0, 0, 0);
const viewH = (z) => 2 * (CAMZ - z) * tanH, viewW = (z) => viewH(z) * (W / H);
const at = (fx, fy, z) => new THREE.Vector3((fx - 0.5) * viewW(z), (0.5 - fy) * viewH(z), z);   // screen fraction -> world, at depth z
const wfrac = (f, z) => f * viewW(z);                                                           // a size given as a fraction of screen width at depth z
const noise = (x, y, z, seed = 0) => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + seed * 4.1) * 43758.5453; return s - Math.floor(s); };
const smooth = (x, y, z, seed) => { const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z); const f = (t) => t * t * (3 - 2 * t); const xf = f(x - xi), yf = f(y - yi), zf = f(z - zi);
  const n = (a, b, c) => noise(xi + a, yi + b, zi + c, seed); const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(n(0, 0, 0), n(1, 0, 0), xf), l(n(0, 1, 0), n(1, 1, 0), xf), yf), l(l(n(0, 0, 1), n(1, 0, 1), xf), l(n(0, 1, 1), n(1, 1, 1), xf), yf), zf); };
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0, ...o });
const col = (hex) => new THREE.Color(hex);

// ---------- pieces ----------
function rockUnderside(r, depth, seed) {
  const g = new THREE.ConeGeometry(r, depth, 34, 9, true); g.rotateX(Math.PI);          // tip down
  const p = g.attributes.position, colors = new Float32Array(p.count * 3), top = col(0xc9b3ee), mid = col(0x8d6fcf), bot = col(0x4f3a93), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), t = 1 - (y + depth / 2) / depth;          // 0 at the rim, 1 at the tip
    const n = smooth(x * 0.5 / r * 4, y * 0.5 / r * 4, z * 0.5 / r * 4, seed) - 0.5; const k = 1 + n * 0.55 * (0.4 + t);
    p.setXYZ(i, x * k, y + n * depth * 0.1, z * k);
    c.copy(top).lerp(mid, Math.min(1, t * 1.6)).lerp(bot, Math.max(0, t - 0.45) * 1.5); c.offsetHSL(0, 0, (noise(i, seed, 1) - 0.5) * 0.07); colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3)); g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, side: THREE.DoubleSide }));
}
function blossomTree(h, seed, hue = 0) {
  const g = new THREE.Group(), r = rng(seed);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.045, h * 0.075, h * 0.62, 8), mat(0x8a5a58, { roughness: 0.9 })); trunk.position.y = h * 0.3; trunk.rotation.z = (r() - 0.5) * 0.18; g.add(trunk);
  const cols = [0xf7a8e4, 0xffc4ee, 0xe58bd8, 0xd9a2f3, 0xffd0f2, 0xf08fd0];
  for (let i = 0; i < 11; i++) {
    const s = h * (0.2 + r() * 0.2), m = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 2), mat(cols[(i + hue) % cols.length], { roughness: 0.7, emissive: 0xff7ad0, emissiveIntensity: 0.1 }));
    const a = r() * Math.PI * 2, d = h * (0.1 + r() * 0.34); m.position.set(Math.cos(a) * d, h * (0.62 + r() * 0.34), Math.sin(a) * d * 0.7); m.scale.y = 0.82; g.add(m);
  }
  return g;
}
function bush(s, seed) { const g = new THREE.Group(), r = rng(seed); for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(s * (0.55 + r() * 0.4), 1), mat(r() > 0.5 ? 0x3fc98f : 0x57dca0, { roughness: 0.8 })); m.position.set((r() - 0.5) * s * 1.3, s * 0.3, (r() - 0.5) * s); m.scale.y = 0.75; g.add(m); } return g; }
function flower(size, a, b, seed, petals = 10) {
  const g = new THREE.Group(), r = rng(seed);
  for (let ring = 0; ring < 2; ring++) for (let i = 0; i < petals; i++) {
    const ang = (i / petals) * Math.PI * 2 + ring * (Math.PI / petals), len = size * (ring ? 0.82 : 1);
    const p = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), mat(ring ? b : a, { roughness: 0.55, emissive: ring ? b : a, emissiveIntensity: 0.12, side: THREE.DoubleSide }));
    p.scale.set(len * 0.5, len * 0.19, len * 0.06); p.position.set(Math.cos(ang) * len * 0.5, Math.sin(ang) * len * 0.5, ring * -0.02 * size); p.rotation.z = ang; p.rotation.x = (r() - 0.5) * 0.25; g.add(p);
  }
  const c = new THREE.Mesh(new THREE.SphereGeometry(size * 0.15, 16, 12), mat(0xffd23f, { emissive: 0xff9a1f, emissiveIntensity: 0.3 })); c.position.z = size * 0.04; g.add(c);
  g.rotation.set((r() - 0.5) * 0.7, (r() - 0.5) * 0.7, r() * 6.28);
  return g;
}
function leaf(len, seed, c = 0x35bf86) { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), mat(c, { roughness: 0.6 })); m.scale.set(len * 0.5, len * 0.17, len * 0.04); m.rotation.z = rng(seed)() * 6.28; return m; }
function island(r, seed, { tree = 0, bushes = 3, flowers = 5, depthK = 1.25, tint = 0 } = {}) {
  const g = new THREE.Group(), rnd = rng(seed);
  const under = rockUnderside(r * 0.98, r * depthK, seed); under.position.set(0, -r * depthK / 2, 0); g.add(under);
  for (let i = 0; i < 7; i++) { const a = rnd() * 6.28, d = r * (0.2 + rnd() * 0.55), h = r * (0.35 + rnd() * 0.5); const sp = new THREE.Mesh(new THREE.ConeGeometry(r * 0.12, h, 7), new THREE.MeshStandardMaterial({ color: col(0x5a42a0).lerp(col(0x9a80da), rnd() * 0.5), flatShading: true, roughness: 0.9 })); sp.rotation.x = Math.PI; sp.position.set(Math.cos(a) * d, -r * depthK * 0.55 - h * 0.1, Math.sin(a) * d); g.add(sp); }
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.0, r * 0.97, r * 0.14, 40), mat(0x8a62c4, { roughness: 0.9 })); soil.position.y = -r * 0.05; g.add(soil);
  const grassGeo = new THREE.CylinderGeometry(r * 0.99, r * 1.0, r * 0.1, 44, 1);
  const gp = grassGeo.attributes.position; for (let i = 0; i < gp.count; i++) { const x = gp.getX(i), z = gp.getZ(i); const k = 1 + (smooth(x / r * 3, 0, z / r * 3, seed) - 0.5) * 0.08; gp.setX(i, x * k); gp.setZ(i, z * k); }
  grassGeo.computeVertexNormals();
  const grass = new THREE.Mesh(grassGeo, mat(0x5ddf8e, { roughness: 0.75, emissive: 0x2fbf70, emissiveIntensity: 0.08 })); grass.position.y = r * 0.04; g.add(grass);
  for (let i = 0; i < bushes; i++) { const b = bush(r * 0.14, seed + i * 7), a = rnd() * 6.28, d = r * (0.45 + rnd() * 0.45); b.position.set(Math.cos(a) * d, r * 0.08, Math.sin(a) * d); g.add(b); }
  for (let i = 0; i < flowers; i++) { const a = rnd() * 6.28, d = r * (0.2 + rnd() * 0.7), f = flower(r * 0.11, [0xff8fd6, 0xc75bf0, 0xffd0f0][i % 3], [0xffd0f0, 0xe9a9ff, 0xff7fcf][i % 3], seed + i * 3, 8); f.position.set(Math.cos(a) * d, r * 0.13, Math.sin(a) * d); f.rotation.set(-1.2 + rnd() * 0.3, 0, rnd() * 6); g.add(f); }
  for (let i = 0; i < tree; i++) { const t = blossomTree(r * 0.95, seed + 31 * i, tint + i); const a = i * 2.4 + 0.6; t.position.set(Math.cos(a) * r * (0.1 + 0.4 * (i % 2)), r * 0.06, Math.sin(a) * r * 0.25); g.add(t); }
  return g;
}
function castle(u) {                       // u = unit; the keep is ~ 6u wide
  const g = new THREE.Group(), wall = mat(0xffeaf8, { roughness: 0.55 }), tower = mat(0xffdcf3, { roughness: 0.5 }), gold = mat(0xffd45a, { roughness: 0.3, metalness: 0.5, emissive: 0xffb020, emissiveIntensity: 0.25 });
  const roofs = [0x9a5de0, 0xc76ad8, 0xb265e6, 0x8e5ad8, 0xd373d8], win = mat(0xffe38a, { emissive: 0xffc83a, emissiveIntensity: 1.6, roughness: 0.4 });
  const box = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); g.add(b); return b; };
  box(6 * u, 3.2 * u, 3 * u, wall, 0, 1.6 * u, 0);
  box(6.4 * u, 0.35 * u, 3.3 * u, tower, 0, 3.3 * u, 0);                               // battlement band
  for (let i = -5; i <= 5; i++) box(0.38 * u, 0.4 * u, 0.4 * u, tower, i * 0.6 * u, 3.7 * u, 1.55 * u);
  const spire = (x, z, rad, h, ri) => {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.05, h, 18), tower); t.position.set(x, h / 2, z); g.add(t);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(rad * 1.18, rad * 1.18, 0.22 * u, 18), wall); ring.position.set(x, h, z); g.add(ring);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(rad * 1.3, rad * 3.4, 18), mat(roofs[ri % roofs.length], { roughness: 0.4, emissive: roofs[ri % roofs.length], emissiveIntensity: 0.12 })); roof.position.set(x, h + rad * 1.7, z); g.add(roof);
    const fin = new THREE.Mesh(new THREE.SphereGeometry(rad * 0.22, 10, 8), gold); fin.position.set(x, h + rad * 3.5, z); g.add(fin);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * u, 0.03 * u, rad * 1.5, 5), gold); pole.position.set(x, h + rad * 4.1, z); g.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(rad * 1.2, rad * 0.7), new THREE.MeshStandardMaterial({ color: 0xff6fb5, side: THREE.DoubleSide, emissive: 0xff3a90, emissiveIntensity: 0.3 })); flag.position.set(x + rad * 0.62, h + rad * 4.5, z); g.add(flag);
    for (let k = 0; k < 3; k++) { const w = new THREE.Mesh(new THREE.BoxGeometry(0.22 * u, 0.5 * u, 0.1 * u), win); w.position.set(x, h * (0.35 + k * 0.22), z + rad * 1.02); g.add(w); }
  };
  spire(-3.1 * u, 0, 0.7 * u, 5.2 * u, 0); spire(3.1 * u, 0, 0.7 * u, 5.2 * u, 1);
  spire(-1.6 * u, -0.3 * u, 0.85 * u, 7.4 * u, 2); spire(1.6 * u, -0.3 * u, 0.85 * u, 7.4 * u, 3);
  spire(0, -0.5 * u, 1.05 * u, 9.6 * u, 4);
  const arch = new THREE.Mesh(new THREE.CylinderGeometry(0.75 * u, 0.75 * u, 0.3 * u, 24, 1, false, 0, Math.PI), mat(0x8b4fd8)); arch.rotation.set(Math.PI / 2, Math.PI / 2, 0); arch.position.set(0, 1.45 * u, 1.55 * u); g.add(arch);
  box(1.5 * u, 1.45 * u, 0.3 * u, mat(0x8b4fd8), 0, 0.72 * u, 1.55 * u);
  for (let i = 0; i < 6; i++) box(0.3 * u, 0.55 * u, 0.1 * u, win, -2.4 * u + i * 0.96 * u, 2.1 * u, 1.52 * u);
  return g;
}
function glowSprite(size, c1 = 'rgba(255,244,200,.95)', c2 = 'rgba(255,200,240,.45)', noDepth = false) {
  const cn = document.createElement('canvas'); cn.width = cn.height = 256; const x = cn.getContext('2d'); const gr = x.createRadialGradient(128, 128, 4, 128, 128, 128);
  gr.addColorStop(0, c1); gr.addColorStop(0.35, c2); gr.addColorStop(1, 'rgba(255,200,240,0)'); x.fillStyle = gr; x.fillRect(0, 0, 256, 256);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cn), transparent: true, depthWrite: false, depthTest: !noDepth, blending: THREE.AdditiveBlending })); s.scale.set(size, size, 1); return s;
}
function waterfall(w, len) {
  const cn = document.createElement('canvas'); cn.width = 64; cn.height = 256; const x = cn.getContext('2d'); const gr = x.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(0.7, 'rgba(225,205,255,.5)'); gr.addColorStop(1, 'rgba(225,205,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 256);
  x.fillStyle = 'rgba(255,255,255,.55)'; for (let i = 0; i < 9; i++) x.fillRect(8 + (i * 29) % 46, 0, 3, 256);
  return new THREE.Mesh(new THREE.PlaneGeometry(w, len), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cn), transparent: true, depthWrite: false }));
}

// ---------- layers ----------
const layers = { far: new THREE.Group(), mid: new THREE.Group(), near: new THREE.Group(), podium: new THREE.Group() };
const scene = new THREE.Scene(); Object.values(layers).forEach((l) => scene.add(l));
scene.add(new THREE.HemisphereLight(0xcfe0ff, 0xf2b5ee, 1.05));
const key = new THREE.DirectionalLight(0xfff1de, 2.6); key.position.set(-40, 60, 80); scene.add(key);
const rim = new THREE.DirectionalLight(0xffa8ee, 1.3); rim.position.set(50, 20, -60); scene.add(rim);
const fillL = new THREE.DirectionalLight(0xbcd2ff, 0.7); fillL.position.set(60, -10, 40); scene.add(fillL);

const L = PORT
  ? { castle: [0.5, 0.21, 0.165], islands: [[0.14, 0.12, 0.05, 1, 4], [0.86, 0.1, 0.035, 0, 5], [0.12, 0.34, 0.07, 1, 6], [0.9, 0.32, 0.05, 1, 7]], tinyCastle: null }
  : { castle: [0.615, 0.235, 0.068], islands: [[0.285, 0.21, 0.034, 1, 4], [0.85, 0.17, 0.028, 0, 5], [0.395, 0.5, 0.05, 1, 6], [0.645, 0.64, 0.062, 2, 7], [0.885, 0.43, 0.04, 1, 8]], tinyCastle: [0.44, 0.78] };

// far: castle island + small islands (+ distant castle in haze)
{
  const z = -60, [fx, fy, wf] = L.castle, r = wfrac(wf, z), isl = island(r, 11, { tree: 0, bushes: 4, flowers: 6, depthK: 1.5 }); isl.position.copy(at(fx, fy, z)); layers.far.add(isl);
  const u = r * 0.125, c = castle(u); c.position.copy(isl.position).add(new THREE.Vector3(0, r * 0.1, 0)); layers.far.add(c);
  const halo = glowSprite(r * 6.5); halo.position.copy(c.position).add(new THREE.Vector3(0, u * 6, -8)); layers.far.add(halo);
  const wf1 = waterfall(r * 0.22, r * 1.9); wf1.position.copy(isl.position).add(new THREE.Vector3(-r * 0.1, -r * 1.12, r * 0.4)); layers.far.add(wf1);
  L.islands.forEach(([ix, iy, iw, trees, seed], i) => { const zz = -70 - (i % 3) * 14, rr = wfrac(iw, zz), o = island(rr, seed * 13, { tree: trees, bushes: 2, flowers: 4 }); o.position.copy(at(ix, iy, zz)); o.rotation.y = i; layers.far.add(o); if (i === 3) { const w2 = waterfall(rr * 0.2, rr * 2.2); w2.position.copy(o.position).add(new THREE.Vector3(rr * 0.15, -rr * 1.25, rr * 0.3)); layers.far.add(w2); } });
  if (L.tinyCastle) { const zz = -190, rr = wfrac(0.04, zz), o = island(rr, 99, { tree: 0, bushes: 0, flowers: 0 }); o.position.copy(at(L.tinyCastle[0], L.tinyCastle[1], zz)); layers.far.add(o); const c2 = castle(rr * 0.2); c2.position.copy(o.position).add(new THREE.Vector3(0, rr * 0.1, 0)); layers.far.add(c2); }
}
// mid: framing blossom branches top-left / top-right
{
  const z = 8, add = (tr, fx, fy, hf, rot) => { tr.position.copy(at(fx, fy, z)); tr.scale.setScalar(1); tr.rotation.z = rot; layers.mid.add(tr); };
  const hh = wfrac(0.1, z);
  add(blossomTree(hh, 21, 0), PORT ? 0.02 : 0.03, PORT ? -0.1 : -0.09, hh, Math.PI - 0.5);
  add(blossomTree(hh * 0.85, 22, 2), PORT ? 0.98 : 0.97, PORT ? -0.09 : -0.07, hh, Math.PI + 0.45);
}
// near: big foreground flowers + leaves
{
  const z = 34, F = (fx, fy, sz, a, b, seed, petals = 10) => { const f = flower(wfrac(sz, z), a, b, seed, petals); f.position.copy(at(fx, fy, z + (seed % 5))); layers.near.add(f); };
  const Lf = (fx, fy, len, rot, seed, c) => { const l = leaf(wfrac(len, z), seed, c); l.position.copy(at(fx, fy, z - 2)); l.rotation.z = rot; layers.near.add(l); };
  if (!PORT) {
    Lf(0.03, 0.9, 0.16, 0.8, 1); Lf(0.1, 0.99, 0.15, 0.2, 2, 0x2fb27d); Lf(0.19, 0.97, 0.12, 0.5, 3); Lf(0.93, 0.93, 0.2, 2.5, 4); Lf(0.86, 1.0, 0.15, 2.9, 5, 0x52d29a);
    F(0.045, 0.82, 0.095, 0xc75bf0, 0xe9a9ff, 1, 10); F(0.15, 0.93, 0.075, 0xff6fc5, 0xffc3ea, 2, 9); F(0.01, 0.94, 0.07, 0xb45cf0, 0xdfa6ff, 3, 9); F(0.235, 1.0, 0.055, 0xff7fcf, 0xffd0f0, 4, 8); F(0.1, 1.03, 0.08, 0x9d5bf0, 0xd6b2ff, 5, 10);
    F(0.955, 0.86, 0.15, 0xff7fcf, 0xffc4ec, 6, 11); F(0.87, 0.99, 0.095, 0xff62b8, 0xffc3ea, 7, 10); F(0.78, 0.94, 0.05, 0xc75bf0, 0xe9a9ff, 8, 8); F(0.995, 0.66, 0.06, 0xff8fd6, 0xffd7f2, 9, 9);
    F(0.012, 0.6, 0.045, 0xd9a2f3, 0xffd0f0, 10, 8);
  } else {
    Lf(0.06, 0.96, 0.3, 0.8, 1); Lf(0.95, 0.97, 0.3, 2.5, 4, 0x52d29a);
    F(0.08, 0.93, 0.2, 0xc75bf0, 0xe9a9ff, 1); F(0.28, 1.0, 0.16, 0xff6fc5, 0xffc3ea, 2); F(0.92, 0.9, 0.26, 0xff7fcf, 0xffc4ec, 6, 11); F(0.72, 1.0, 0.16, 0xff62b8, 0xffc3ea, 7);
  }
}
// podium (own camera framing, below)
{
  const cn = document.createElement('canvas'); cn.width = 1024; cn.height = 256; const x = cn.getContext('2d'); x.fillStyle = '#6f58b8'; x.fillRect(0, 0, 1024, 256);
  const r = rng(3); for (let row = 0; row < 4; row++) { const bw = 96; for (let i = 0; i < 12; i++) { const ox = (row % 2) * 48 + i * bw - 48, hh = 242 / 4;
    const gr = x.createLinearGradient(0, row * 64, 0, row * 64 + 60); const h = 262 + r() * 18, l = 66 + r() * 9; gr.addColorStop(0, `hsl(${h},46%,${l + 8}%)`); gr.addColorStop(1, `hsl(${h},44%,${l - 6}%)`);
    x.fillStyle = gr; x.beginPath(); x.roundRect(ox + 3, row * 64 + 3, bw - 6, 58, 8); x.fill(); x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 2; x.beginPath(); x.moveTo(ox + 8, row * 64 + 6); x.lineTo(ox + bw - 10, row * 64 + 6); x.stroke(); } }
  const tex = new THREE.CanvasTexture(cn); tex.wrapS = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.repeat.set(3, 1); tex.anisotropy = 4;
  const stone = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 });
  const mk = (rt, rb, h, y, m = stone) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 72), m); c.position.y = y; layers.podium.add(c); return c; };
  mk(10.4, 10.9, 2.3, 1.15); mk(9.3, 9.6, 1.4, 3.0, new THREE.MeshStandardMaterial({ map: tex, color: 0xe6dcff, roughness: 0.75 })); mk(8.2, 8.5, 0.8, 4.1);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 7.5, 0.14, 72), new THREE.MeshStandardMaterial({ color: 0xcdb8ff, roughness: 0.5, emissive: 0x9a6cf0, emissiveIntensity: 0.28 })); top.position.y = 4.55; layers.podium.add(top);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(6.3, 0.09, 10, 120), new THREE.MeshBasicMaterial({ color: 0xf2e9ff })); ring.rotation.x = Math.PI / 2; ring.position.y = 4.66; layers.podium.add(ring);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(4.5, 0.06, 10, 120), new THREE.MeshBasicMaterial({ color: 0xffc8f4 })); ring2.rotation.x = Math.PI / 2; ring2.position.y = 4.66; layers.podium.add(ring2);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, rn = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.04, 0.85), new THREE.MeshBasicMaterial({ color: 0xf6eeff })); rn.position.set(Math.cos(a) * 5.4, 4.65, Math.sin(a) * 5.4); rn.rotation.y = -a; layers.podium.add(rn); }
  const glow = glowSprite(24, 'rgba(255,255,255,.28)', 'rgba(200,160,255,.16)', true); glow.position.set(0, 4.8, 0); layers.podium.add(glow);
}

window.__world = {
  W, H, PORT,
  render(layer) {
    Object.entries(layers).forEach(([k, g]) => { g.visible = k === layer; });
    if (layer === 'podium') { camera.fov = 26; camera.aspect = W / H; camera.position.set(0, 21, 52); camera.lookAt(0, 3, 0); }
    else { camera.fov = FOV; camera.position.set(0, 0, CAMZ); camera.lookAt(0, 0, 0); }
    camera.updateProjectionMatrix();
    scene.fog = layer === 'far' ? new THREE.Fog(0xd6bff8, 40, 420) : null;
    renderer.render(scene, camera); return true;
  },
};
window.__worldReady = true;
