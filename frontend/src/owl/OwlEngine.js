// CHEX OWL ENGINE — the one and only WebGL renderer for every owl in the app.
//   • ONE renderer / scene / camera for the whole session (module singleton; `getEngine()` never creates a second one).
//   • Owl GLBs are fetched lazily, parsed once, cached (max 2 resident; extras are disposed).
//   • Skeletal clips come pre-baked inside each GLB. On top of them a tiny "expression layer" drives eyelids, blink, pupils,
//     gaze, brows, ear tufts and the beak (from real speech events). No physics, no particles, no custom shaders, no post-processing.
//   • The render loop only runs while something is moving, is paced to the quality tier's frame rate, and stops completely when the
//     tab is hidden, the owl is asleep / disabled, or the context is lost. Nothing here touches React.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { getOwl } from './owlCatalog.js';
import { buildWardrobe, hasAnchors } from '../pets/petWardrobe.js';
import { COATS } from '../pets/petWardrobeData.js';   // outfits + accessories for the 3D pets (merged into <= 2 draw calls)

// ---- states: which baked clip, which face, which frame-rate class ---------------------------------------------------
export const STATES = {
  idle:      { clip: 'idle',      face: 'neutral',   rate: 'idle' },
  calm:      { clip: 'calm',      face: 'calm',      rate: 'idle' },
  listen:    { clip: 'listen',    face: 'listen',    rate: 'active' },
  think:     { clip: 'think',     face: 'think',     rate: 'active' },
  speak:     { clip: 'speak',     face: 'neutral',   rate: 'active' },
  explain:   { clip: 'explain',   face: 'explain',   rate: 'active' },
  happy:     { clip: 'happy',     face: 'happy',     rate: 'active' },
  excited:   { clip: 'excited',   face: 'excited',   rate: 'active' },
  surprised: { clip: 'surprised', face: 'surprised', rate: 'active', once: true, hold: 1.1 },
  confused:  { clip: 'confused',  face: 'confused',  rate: 'active' },
  sad:       { clip: 'sad',       face: 'sad',       rate: 'idle' },
  curious:   { clip: 'curious',   face: 'curious',   rate: 'active' },
  sleep:     { clip: 'sleep',     face: 'sleep',     rate: 'idle',   rest: true },
  fly:       { clip: 'fly',       face: 'fly',       rate: 'active', wide: 1 },
  land:      { clip: 'land',      face: 'excited',   rate: 'active', once: true, next: 'idle', wide: 0.35 },
  takeoff:   { clip: 'takeoff',   face: 'excited',   rate: 'active', once: true, next: 'fly', wide: 0.8 },
  wave:      { clip: 'wave',      face: 'happy',     rate: 'active', once: true, next: 'idle' },
  welcome:   { clip: 'welcome',   face: 'happy',     rate: 'active', once: true, next: 'idle' },
  celebrate: { clip: 'celebrate', face: 'excited',   rate: 'active', once: true, next: 'idle' },
  point:     { clip: 'point',     face: 'explain',   rate: 'active' },
  pointL:    { clip: 'pointL',    face: 'explain',   rate: 'active' },
};
// Face presets (deviation from neutral is scaled by the owl's "expressive" trait).
//   ey/ex eye height/width · pupil · lid (rad, −1.9 = fully open) · brow (+angry / −sad) · browY lift · tuft alert · jaw rest-open · gx/gy gaze
const NEUTRAL = { ey: 1, ex: 1, pupil: 1, lid: -1.8, brow: 0, browY: 0, tuft: 0, jaw: 0, gx: 0, gy: 0, eyAsym: 0, browAsym: 0 };
const FACES = {
  neutral:   {},
  happy:     { ey: 0.42, ex: 1.06, pupil: 1.1, browY: 0.012, tuft: 0.15 },
  excited:   { ey: 1.14, ex: 1.14, pupil: 1.28, browY: 0.022, tuft: 0.4 },
  surprised: { ey: 1.24, ex: 1.2, pupil: 0.55, browY: 0.04, jaw: 0.26, tuft: 0.6 },
  confused:  { ey: 0.98, ex: 1.0, pupil: 0.85, brow: 0.28, browY: 0.014, eyAsym: 0.16, browAsym: 0.03, gx: -0.2 },
  calm:      { ey: 0.85, lid: -0.45, browY: -0.008 },
  sad:       { ey: 0.9, pupil: 1.2, lid: -0.9, brow: -0.34, browY: -0.006, tuft: -0.5, gy: -0.5 },      // big wet eyes, brows tilted up-in, ears flat
  curious:   { ey: 1.12, ex: 1.08, pupil: 1.2, browY: 0.02, browAsym: 0.02, tuft: 0.5, gx: 0.5, gy: 0.15 },   // wide, one brow up, ears pricked
  think:     { ey: 0.95, lid: -1.0, pupil: 0.95, browY: 0.008, browAsym: 0.024, gx: -0.7, gy: 0.7 },
  listen:    { ey: 1.06, ex: 1.04, pupil: 1.12, browY: 0.012, tuft: 0.3 },
  explain:   { ey: 1.05, pupil: 1.05, browY: 0.01, tuft: 0.15 },
  sleep:     { ey: 0.05, lid: -0.1, pupil: 1 },
  fly:       { ey: 0.82, lid: -1.2, brow: 0.18, tuft: -0.2 },
};
// Pose time (s) to freeze each clip at in reduced-motion mode (a still, readable frame of the right gesture).
const POSE_T = { idle: 0.4, calm: 0.5, listen: 0.6, think: 0.8, speak: 0.2, explain: 0.5, happy: 0.25, excited: 0.15, surprised: 0.3, confused: 0.6, sad: 0.5, curious: 0.7, sleep: 0.3, fly: 0.2, land: 1.2, takeoff: 0.5, wave: 0.9, welcome: 0.9, celebrate: 0.5, point: 0.5, pointL: 0.5 };

const damp = (cur, tgt, k, dt) => cur + (tgt - cur) * (1 - Math.exp(-k * dt));
// API presence only: probing with getContext() would create (and waste) a second WebGL context. The one real renderer is the real test.
const WEBGL_OK = () => typeof window !== 'undefined' && !!(window.WebGL2RenderingContext || window.WebGLRenderingContext);
export const webglSupported = () => WEBGL_OK();

class OwlEngine {
  constructor() {
    this.canvas = null; this.renderer = null; this.scene = null; this.camera = null;
    this.tier = null; this.cache = new Map(); this.cur = null;            // cur = { id, gltf, bones, mixer, actions, materials }
    this.state = 'idle'; this.action = null; this.onceTimer = 0;
    this.running = false; this.raf = 0; this.last = 0; this.acc = 0; this.visible = true; this.frozen = false; this.lost = false; this.reduced = false;
    this.listeners = new Set(); this.look = null; this._tok = 0;
    // expression layer
    this.ex = { ...NEUTRAL }; this.exT = { ...NEUTRAL }; this.blinkV = 0; this.blinkT = 0; this.nextBlink = 2; this.time = 0;
    this.mouth = 0; this.pulse = 0; this.talking = false; this.talkGate = 0;
    this.look = { x: 0, y: 0, tx: 0, ty: 0 };
    this.yaw = 0; this.yawT = 0; this.wide = 0; this.wideT = 0;
    this.stat = { frames: 0, cpu: new Float32Array(120), dt: new Float32Array(120), n: 0, gpuMs: 0, q: null, rendered: 0 };
    this._tick = this._tick.bind(this);
  }

  // ---- lifecycle -----------------------------------------------------------------------------------------------
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(type, data) { this.listeners.forEach((f) => { try { f(type, data); } catch { /* listener bug must not stop the owl */ } }); }

  /** Attach the (single) canvas. Creates the renderer once; calling again with the same canvas is a no-op. */
  init(canvas, tier) {
    if (this.renderer) { if (tier) this.setTier(tier); return true; }
    if (!webglSupported()) return false;
    this.canvas = canvas; this.tier = tier;
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: !!tier.antialias, powerPreference: tier.power, stencil: false, depth: true, preserveDrawingBuffer: false });
    } catch { this.renderer = null; return false; }
    const r = this.renderer;
    r.outputColorSpace = THREE.SRGBColorSpace; r.setClearColor(0x000000, 0); r.shadowMap.enabled = false; r.info.autoReset = true;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 30);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x8f8aa8, 1.05);
    this.key = new THREE.DirectionalLight(0xfff2e0, 1.9); this.key.position.set(-1.2, 2.2, 3);
    this.fill = new THREE.DirectionalLight(0xbfd4ff, 0.55); this.fill.position.set(2, 0.5, 1.5);
    this.rim = new THREE.DirectionalLight(0xa8c4ff, 1.1); this.rim.position.set(1.5, 1.5, -2.5);
    this.scene.add(this.hemi, this.key, this.fill, this.rim);
    this.group = new THREE.Group(); this.scene.add(this.group);
    // soft contact shadow under the pet (one 64px gradient texture, one 2-triangle plane); hidden in Eco
    try {
      const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g2 = cv.getContext('2d');
      if (g2) { const gr = g2.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g2.fillStyle = gr; g2.fillRect(0, 0, 64, 64);
        this.shadowTex = new THREE.CanvasTexture(cv); this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.8), new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false }));
        this.shadow.rotation.x = -Math.PI / 2; this.shadow.position.set(0, 0.004, 0.03); this.scene.add(this.shadow); }
    } catch { this.shadow = null; }
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (this.disposed) return; this.lost = true; this._stopLoop(); this.emit('lost'); });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.emit('restored'); this.wake(); });
    this.loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    this._timer(tier);
    this.setTier(tier);
    return true;
  }

  setTier(tier) {
    if (!tier) return;
    this.tier = tier; this.stat.q = tier.id;
    if (!this.renderer) return;
    this.renderer.setPixelRatio(tier.dpr);
    this.renderer.setSize(tier.size, tier.size, false);
    this.rim.visible = !!tier.rim; this.fill.visible = tier.lights >= 3; this.key.visible = true;
    this.renderer.toneMapping = tier.id === 'eco' ? THREE.NoToneMapping : THREE.NeutralToneMapping; this.renderer.toneMappingExposure = 1.05;   // gentle filmic roll-off on Normal / Ultra
    if (this.shadow) this.shadow.visible = tier.id !== 'eco';
    this.hemi.intensity = tier.shading === 'lambert' ? 1.25 : 1.05;
    if (this.cur) this._shade(this.cur);
    this.camera.aspect = 1; this.camera.updateProjectionMatrix();
    this._frame(true); this.requestFrame();
  }
  setReduced(on) { this.reduced = !!on; if (this.cur) this.play(this.state, { fade: 0 }); }
  setVisible(v) { this.visible = !!v; if (v) this.wake(); else this._stopLoop(); }
  /** Yield the GPU / main thread while the person scrolls or types (the owl just holds its last frame), then resume. Idempotent and cheap. */
  pause() { if (this.paused) return; this.paused = true; this._stopLoop(); }
  resume() { if (!this.paused) return; this.paused = false; if (this.visible) this.wake(); }

  // ---- owls ----------------------------------------------------------------------------------------------------
  async setOwl(id, look) {
    if (!this.renderer) return false;
    if (look) this.look = look;
    if (this.cur?.id === id) { if (look) this._dress(this.cur, look); return true; }
    const tok = ++this._tok;                               // a quick A -> B -> C switch must end on C, never attach a stale pet
    const def = getOwl(id);
    let rec = this.cache.get(def.id);
    if (!rec) {
      const t0 = performance.now();
      const gltf = await this.loader.loadAsync(def.url);
      rec = this._prepare(def, gltf); rec.loadMs = performance.now() - t0; this.cache.set(def.id, rec);
    }
    if (tok !== this._tok || !this.renderer) return false;
    if (this.cur) this.group.remove(this.cur.root);
    this.cur = rec; this.group.add(rec.root); this._shade(rec); this._dress(rec, this.look);
    this._trim(def.id);                                   // after the swap, so the pet we just left is the one that gets freed
    this.behave = def.behave; this.action = null;
    this.play(this.state === 'fly' ? 'fly' : this.state, { fade: 0 });
    this.emit('owl', { id: def.id, loadMs: rec.loadMs });
    return true;
  }

  _prepare(def, gltf) {
    // three.js loads a multi-primitive glTF mesh as a Group of SkinnedMeshes (one per material), so keep ALL of them.
    const root = gltf.scene; const bones = {}; const meshes = [];
    root.traverse((o) => { if (o.isBone) bones[o.name] = o; if (o.isSkinnedMesh) { o.frustumCulled = false; meshes.push(o); } });
    const mixer = new THREE.AnimationMixer(root);
    const actions = {}; gltf.animations.forEach((c) => { actions[c.name] = mixer.clipAction(c); });
    mixer.addEventListener('finished', (e) => this._onFinished(e));
    const rest = {}; ['irisL', 'irisR', 'browL', 'browR', 'jaw'].forEach((n) => { if (bones[n]) rest[n] = bones[n].position.clone(); });
    return { id: def.id, gltf, root, bones, mixer, actions, meshes, rest, orig: meshes.map((m) => m.material), lambert: null, mode: null };
  }

  /** Cheap shading for Eco (Lambert), standard PBR otherwise. Materials are swapped, never re-created each frame. */
  _shade(rec) {
    const want = this.tier?.shading || 'standard';
    if (rec.mode === want) return;
    if (want === 'lambert') {
      if (!rec.lambert) rec.lambert = rec.orig.map((m) => (m.isMeshBasicMaterial ? m : new THREE.MeshLambertMaterial({ name: m.name, vertexColors: true, side: m.side, emissive: m.emissive?.clone?.() || new THREE.Color(0), emissiveIntensity: m.emissiveIntensity || 0 })));
      rec.meshes.forEach((m, i) => { m.material = rec.lambert[i]; });
    } else rec.meshes.forEach((m, i) => { m.material = rec.orig[i]; });
    rec.mode = want;
  }

  /** Put the pet's outfit + accessories on (rebuilds only the wardrobe; the model itself is untouched). Legacy owls have no anchors and are skipped. */
  _dress(rec, look) {
    rec.wardrobe?.dispose(); rec.wardrobe = null;
    if (!look || !hasAnchors(rec.id)) return;
    try { this._coat(rec, look.coat); } catch { /* the natural colours stay */ }
    try { rec.wardrobe = buildWardrobe(rec.id, look, rec.bones); } catch { rec.wardrobe = null; }   // a wardrobe bug must never take the pet down
    this.requestFrame();
  }
  /** Fur / feather colour: turn the hue and scale saturation / brightness of the FUR vertex colours (eyes, nose and highlights are separate and untouched). */
  _coat(rec, id) {
    const want = id && id !== 'natural' ? id : 'natural'; if ((rec.coat || 'natural') === want) return;
    const i = rec.orig.findIndex((m) => m.name === 'fur'); const mesh = rec.meshes[i]; const attr = mesh?.geometry?.attributes?.color; if (!attr) return;
    if (!rec.furOrig) { rec.furOrig = new Float32Array(attr.count * 3); for (let v = 0; v < attr.count; v++) { rec.furOrig[v * 3] = attr.getX(v); rec.furOrig[v * 3 + 1] = attr.getY(v); rec.furOrig[v * 3 + 2] = attr.getZ(v); } }
    const coat = COATS.find((c) => c.id === want); const c = new THREE.Color(), hsl = { h: 0, s: 0, l: 0 };
    for (let v = 0; v < attr.count; v++) {
      const r = rec.furOrig[v * 3], g = rec.furOrig[v * 3 + 1], b = rec.furOrig[v * 3 + 2];
      if (!coat || want === 'natural') attr.setXYZ(v, r, g, b);
      else { c.setRGB(r, g, b, THREE.LinearSRGBColorSpace).getHSL(hsl, THREE.LinearSRGBColorSpace); const sat = hsl.s < 0.08 && coat.hue ? Math.min(0.5, coat.sat * 0.5) * (1 - hsl.s) + hsl.s : hsl.s * coat.sat; c.setHSL((hsl.h + coat.hue / 360 + 1) % 1, Math.min(1, sat), Math.min(0.97, hsl.l * coat.light), THREE.LinearSRGBColorSpace); attr.setXYZ(v, c.r, c.g, c.b); }
    }
    attr.needsUpdate = true; rec.coat = want; this.requestFrame();
  }
  setLook(look) { this.look = look; if (this.cur) this._dress(this.cur, look); }

  /** Free every GPU object an owl owns (geometries, materials, the skeleton's bone texture, its wardrobe). */
  _free(rec) {
    rec.wardrobe?.dispose(); rec.wardrobe = null;
    rec.mixer.stopAllAction(); rec.mixer.uncacheRoot(rec.root);
    rec.meshes.forEach((m) => { m.geometry.dispose(); m.skeleton?.dispose(); });
    rec.orig.forEach((m) => m.dispose()); rec.lambert?.forEach((m) => m.dispose?.());
  }
  _trim(keep) {
    const cap = this.tier?.id === 'eco' ? 1 : 2;           // Eco keeps ONLY the selected pet resident; other tiers also keep the previous one for an instant switch back
    if (this.cache.size <= cap) return;
    for (const [id, rec] of this.cache) {
      if (id === keep || id === this.cur?.id) continue;
      this._free(rec); this.cache.delete(id); if (this.cache.size <= cap) break;
    }
  }

  // ---- states --------------------------------------------------------------------------------------------------
  /** Play a state (clip + face + frame-rate class). Cross-fades; once-clips return to `next` (default idle). */
  play(name, { fade = 0.28 } = {}) {
    const st = STATES[name] || STATES.idle; if (!this.cur) { this.state = name; return; }
    clearTimeout(this.onceTimer);
    this.state = name; this.def = st;
    const act = this.cur.actions[st.clip]; if (!act) return;
    const tempo = (this.behave?.tempo || 1) * (st.clip === 'fly' ? 1 : 1);
    act.reset(); act.enabled = true; act.setEffectiveWeight(1); act.setEffectiveTimeScale(tempo);
    if (st.once) { act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true; } else act.setLoop(THREE.LoopRepeat, Infinity);
    if (this.action && this.action !== act && fade > 0 && !this.reduced) { act.play(); this.action.crossFadeTo(act, fade, false); } else { this.cur.mixer.stopAllAction(); act.play(); }
    this.action = act;
    if (this.reduced) { act.paused = true; act.time = Math.min(POSE_T[st.clip] ?? 0.3, act.getClip().duration - 0.01); this.cur.mixer.update(0); }
    const f = { ...NEUTRAL, ...FACES[st.face] }; const ex = this.behave?.expressive ?? 1;
    for (const k of Object.keys(NEUTRAL)) this.exT[k] = NEUTRAL[k] + (f[k] - NEUTRAL[k]) * (k === 'lid' ? 1 : ex);
    this.wideT = st.wide ?? 0;
    this.frozen = false;
    if (st.once && st.hold && !this.reduced) this.onceTimer = setTimeout(() => this.play(st.next || 'idle'), (act.getClip().duration + st.hold) * 1000 / tempo);
    if (this.reduced) this._applyFace(0.016, true);
    this.wake(); this.emit('state', name);
  }
  _onFinished(e) {
    const st = this.def; if (!st?.once || e.action !== this.action) return;
    if (st.hold) return;                                  // held by timer
    this.play(st.next || 'idle', { fade: 0.25 });
  }
  setFacing(yaw) { this.yawT = yaw; this.requestFrame(); }
  setWide(w) { this.wideT = w; this.requestFrame(); }
  setLook(x, y) { this.look.tx = Math.max(-1, Math.min(1, x)); this.look.ty = Math.max(-1, Math.min(1, y)); }
  /** Beak control from REAL speech: talking(true) on utterance start, pulseMouth on each word boundary, talking(false) on end. */
  setTalking(on) { this.talking = !!on; if (on) this.wake(); }
  pulseMouth(a = 0.7) { this.pulse = Math.min(1, this.pulse + a); }
  setMouth(level) { this.mouth = level; }

  // ---- loop ----------------------------------------------------------------------------------------------------
  wake() { this.frozen = false; this.requestFrame(); }
  requestFrame() {
    if (!this.renderer || this.lost || !this.visible || this.paused || (typeof document !== 'undefined' && document.hidden)) return;
    if (this.reduced) { if (!this.raf) this.raf = requestAnimationFrame(this._once.bind(this)); return; }
    if (!this.running) { this.running = true; this.last = performance.now(); this.acc = 0; this.raf = requestAnimationFrame(this._tick); }
  }
  _once() { this.raf = 0; this._step(1 / 30); }
  _stopLoop() { this.running = false; if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; }
  _timer() {
    this._vis = () => { if (document.hidden) this._stopLoop(); else this.wake(); };
    document.addEventListener('visibilitychange', this._vis);
  }
  _tick(now) {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this._tick);
    const rate = this.def?.rate === 'active' || this.talking || this.pulse > 0.02 ? this.tier.activeFps : this.tier.idleFps;
    const dtMs = now - this.last;
    if (dtMs < 1000 / rate - 1.5) return;
    this.last = now; this._step(Math.min(0.1, dtMs / 1000));
    if (this.frozen) this._stopLoop();
  }

  _step(dt) {
    const rec = this.cur; if (!rec) return;
    const t0 = performance.now();
    this.time += dt;
    rec.mixer.update(this.reduced ? 0 : dt);
    this._applyFace(dt, false);
    this.yaw = damp(this.yaw, this.yawT, 7, dt); this.group.rotation.y = this.yaw;
    this.wide = damp(this.wide, this.wideT, 3.2, dt);
    this._frame(false);
    this.renderer.render(this.scene, this.camera);
    // stats
    const s = this.stat; const i = s.n % 120; s.cpu[i] = performance.now() - t0; s.dt[i] = dt * 1000; s.n++; s.rendered++;
    // settled in sleep → nothing left to draw: stop the loop entirely (0 CPU, 0 GPU until something wakes the owl)
    if (this.def?.rest && Math.abs(this.ex.ey - this.exT.ey) < 0.01 && this.time > 0) { this._settle = (this._settle || 0) + dt; if (this._settle > 1.4) { this.frozen = true; this._settle = 0; } } else this._settle = 0;
    if (this.reduced && !this._reducedSettled) { this._reducedSettled = true; }
    if (this.governor) this._govern();
  }

  _frame(snap) {
    const dist = 2.75 + this.wide * 2.2; const cy = 0.6 + this.wide * 0.05;
    this.camera.position.set(0, cy + 0.05, dist); this.camera.lookAt(0, cy, 0);
    if (snap) this.camera.updateMatrixWorld();
  }

  _applyFace(dt, snap) {
    const b = this.cur.bones, e = this.ex, T = this.exT, k = snap ? 100 : 11;
    for (const key in e) e[key] = damp(e[key], T[key], k, dt);
    // gaze eases to the pointer / target; expression gaze is added on top
    this.look.x = damp(this.look.x, this.look.tx, 6, dt); this.look.y = damp(this.look.y, this.look.ty, 6, dt);
    // blink (random, quicker while thinking; none while the eyes are already shut/squinting)
    if (!this.reduced) {
      this.nextBlink -= dt;
      const trait = this.behave?.blink || 1;
      if (this.nextBlink <= 0 && e.ey > 0.5) { this.blinkT = 0.17; this.nextBlink = (this.state === 'think' ? 1.3 : 2.4) / trait + Math.random() * 3.2 / trait; if (Math.random() < 0.18) this.nextBlink = 0.28; }
      if (this.blinkT > 0) { this.blinkT -= dt; const p = 1 - Math.max(0, this.blinkT) / 0.17; this.blinkV = Math.sin(Math.min(1, p) * Math.PI); } else this.blinkV = 0;
    } else this.blinkV = 0;
    // beak: real speech gates a syllable-rate flutter; word boundaries add punch; falls back to rest-open (surprise)
    this.pulse = Math.max(0, this.pulse - dt * 5.5);
    this.talkGate = damp(this.talkGate, this.talking ? 1 : 0, 14, dt);
    const syl = this.talkGate * (0.25 + 0.75 * Math.abs(Math.sin(this.time * 17.5 + Math.sin(this.time * 5.3) * 1.7)));
    const jaw = Math.min(1, Math.max(this.mouth, syl * 0.75 + this.pulse * 0.6)) * 0.5 + e.jaw;
    const eyH = Math.max(0.04, e.ey * (1 - 0.94 * this.blinkV));
    for (const [s, sd] of [['L', 1], ['R', -1]]) {
      const eye = b['eye' + s], iris = b['iris' + s], pupil = b['pupil' + s], lid = b['lid' + s], brow = b['brow' + s], tuft = b['tuft' + s];
      const asym = s === 'L' ? e.eyAsym : -e.eyAsym * 0.5;
      eye.scale.set(e.ex, Math.max(0.04, eyH + asym * eyH), e.ex);
      const gx = (e.gx + this.look.x * 1.2) * 0.026, gy = (e.gy + this.look.y * 1.2) * 0.022;
      iris.position.set(this.cur.rest['iris' + s].x + gx * 1, this.cur.rest['iris' + s].y + gy, this.cur.rest['iris' + s].z);
      pupil.scale.setScalar(e.pupil);
      lid.rotation.x = e.lid;
      brow.rotation.z = sd * e.brow;
      brow.position.y = this.cur.rest['brow' + s].y + e.browY + (s === 'L' ? e.browAsym : 0);
      tuft.rotation.x = -e.tuft * 0.35; tuft.rotation.z = -sd * e.tuft * 0.2;
    }
    b.jaw.rotation.x = jaw;
  }

  // ---- adaptive quality ------------------------------------------------------------------------------------------
  enableGovernor(on) { this.governor = on ? { n: 0 } : null; }
  _govern() {
    const g = this.governor; if (++g.n < 90) return; g.n = 0;
    const s = this.stat; const act = this.def?.rate === 'active'; if (!act) return;
    const want = 1000 / this.tier.activeFps; let avgDt = 0; for (let i = 0; i < 120; i++) avgDt += s.dt[i]; avgDt /= 120;
    let cpu = 0; for (let i = 0; i < 120; i++) cpu += s.cpu[i]; cpu /= 120;
    if (cpu > want * 0.45 || avgDt > want * 1.6) this.emit('slow', { cpu, avgDt, want });
  }

  stats() {
    const s = this.stat, n = Math.min(s.n, 120); if (!n) return null;
    const cpu = Array.from(s.cpu.slice(0, n)).sort((a, b) => a - b), dts = Array.from(s.dt.slice(0, n));
    const info = this.renderer.info;
    return {
      tier: this.tier.id, state: this.state, running: this.running, frames: s.rendered,
      cpuMsAvg: cpu.reduce((a, b) => a + b, 0) / n, cpuMsP95: cpu[Math.floor(n * 0.95)] ?? 0,
      fps: 1000 / (dts.reduce((a, b) => a + b, 0) / n),
      calls: info.render.calls, triangles: info.render.triangles, geometries: info.memory.geometries, textures: info.memory.textures, programs: info.programs?.length ?? 0,
      owls: this.cache.size, canvas: `${this.canvas.width}x${this.canvas.height}`,
    };
  }

  dispose() {
    // permanent teardown: free every GPU object and release the WebGL context itself
    this.disposed = true; this._stopLoop(); document.removeEventListener('visibilitychange', this._vis);
    this.cache.forEach((r) => this._free(r)); this.cache.clear(); this.cur = null;
    if (this.shadow) { this.shadow.geometry.dispose(); this.shadow.material.dispose(); this.shadowTex?.dispose(); this.shadow = null; }
    if (this.renderer) { this.renderer.dispose(); this.renderer.forceContextLoss(); }
    this.renderer = null; this.canvas = null; this.listeners.clear();
  }
}

let engine = null;
/** The singleton. There is never more than one OwlEngine (and therefore never more than one WebGL renderer for owls). */
export function getEngine() { if (!engine) engine = new OwlEngine(); return engine; }
export function hasEngine() { return !!engine; }
/** Permanently release the engine + WebGL context (owl switched off for good / app unmounted). A later getEngine() starts fresh. */
export function disposeOwlEngine() { if (engine) { engine.dispose(); engine = null; } }
export const _FACES = FACES;
