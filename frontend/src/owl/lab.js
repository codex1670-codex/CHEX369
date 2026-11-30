// Dev-only harness (npm run dev → /owl-lab.html). Drives the real OwlEngine so you can eyeball every owl / state and read live
// performance numbers on a real phone or desktop. Not part of the production build.
import { getEngine, STATES } from './OwlEngine.js';
import { LEGACY_OWLS as OWLS } from './owlCatalog.js';
import { TIERS, resolveTier, readEnv } from './owlQuality.js';

const eng = getEngine(); const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const tierId = q.get('tier') || 'normal';
const t0 = performance.now();
const ok = eng.init($('c'), resolveTier(tierId, null, { ...readEnv(), dpr: devicePixelRatio }));
const mk = (host, items, fn) => items.forEach((x) => { const b = document.createElement('button'); b.textContent = x; b.onclick = () => fn(x); $(host).appendChild(b); });
window.__lab = { eng, TIERS, ready: false, t0 };
if (!ok) { $('hud').textContent = 'WebGL unavailable'; } else {
  mk('owls', OWLS.map((o) => o.id), (id) => eng.setOwl(id));
  mk('tiers', Object.keys(TIERS), (id) => eng.setTier(resolveTier(id, null, { ...readEnv(), dpr: devicePixelRatio })));
  mk('states', Object.keys(STATES), (s) => eng.play(s));
  let talk = false; $('talk').onclick = () => { talk = !talk; eng.setTalking(talk); };
  $('pulse').onclick = () => eng.pulseMouth(1);
  $('hid').onclick = () => { eng.setVisible(!eng.visible); };
  eng.setOwl(q.get('owl') || OWLS[0].id).then(() => { eng.play(q.get('state') || 'idle', { fade: 0 }); window.__lab.ready = true; window.__lab.loadMs = performance.now() - t0; });
  setInterval(() => {
    const s = eng.stats(); const m = performance.memory;
    $('hud').textContent = s ? `tier ${s.tier} | state ${s.state} | loop ${s.running ? 'RUNNING' : 'stopped'}\nfps ${s.fps.toFixed(1)}  cpu/frame avg ${s.cpuMsAvg.toFixed(2)}ms p95 ${s.cpuMsP95.toFixed(2)}ms\ndraw calls ${s.calls}  tris ${s.triangles}  geometries ${s.geometries}  textures ${s.textures}\ncanvas ${s.canvas}  owls cached ${s.owls}\n${m ? `JS heap ${(m.usedJSHeapSize / 1048576).toFixed(1)} MB` : ''}` : 'no frames yet';
  }, 500);
}
