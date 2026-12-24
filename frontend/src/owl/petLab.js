// Dev-only: renders the REAL OwlEngine (same code, lights, materials, camera as the app) for the 3D pets at any size, so scripts/pets/render-real.py
// can screenshot exactly what CHEX draws. /pet-lab.html?tier=normal&size=640&dpr=1   -> window.__pet.show(id, state, lookOrNull)
import { getEngine } from './OwlEngine.js';
import { TIERS, resolveTier, readEnv } from './owlQuality.js';
const q = new URLSearchParams(location.search); const cv = document.getElementById('c'); const eng = getEngine();
const base = resolveTier(q.get('tier') || 'normal', null, { ...readEnv(), dpr: Number(q.get('dpr')) || 1 });
const tier = { ...base }; if (q.get('size')) tier.size = Number(q.get('size')); if (q.get('dpr')) tier.dpr = Number(q.get('dpr'));
cv.style.width = tier.size + 'px'; cv.style.height = tier.size + 'px';
const ok = eng.init(cv, tier);
const frames = (n) => new Promise((r) => { let i = 0; const f = () => (++i >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
window.__pet = { ok, tier, TIERS, eng, async show(id, state = 'idle', look = null, t = 0.4) {
  await eng.setOwl(id, look); eng.play(state, { fade: 0 }); eng.requestFrame?.(); await frames(18); return eng.stats?.() || null; } };
window.__petReady = true;
