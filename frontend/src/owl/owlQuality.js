// Owl quality tiers. Pure functions (no three.js) so the settings UI and tests can use them without loading 3D.
// Frame-rate targets are divisors of 60 / 120 Hz (10, 15, 20, 30, 60) so pacing is even instead of alternating 33 / 50 ms.
//   eco     – smallest canvas, 1x pixels, lowest frame rates, cheapest (Lambert) shading, one light
//   normal  – balanced: crisp on phones, 2 lights, standard shading, capped pixel ratio
//   ultra   – sharp: up to 2x pixels, 60 fps while animating, glossy eyes, rim light, real backdrop blur on bubbles
// 'auto' follows the app's own device profile (perf/perfProfile.js: lite / balanced / ultra) and the saver / reduced-motion flags.
export const QUALITY_MODES = ['auto', 'eco', 'normal', 'ultra'];

export const TIERS = {
  eco:    { id: 'eco',    size: 112, dpr: 1,   idleFps: 10, activeFps: 20, antialias: false, shading: 'lambert',  rim: false, lights: 2, blur: false, power: 'low-power' },
  normal: { id: 'normal', size: 152, dpr: 1.5, idleFps: 15, activeFps: 30, antialias: true,  shading: 'standard', rim: false, lights: 3, blur: false, power: 'low-power' },
  ultra:  { id: 'ultra',  size: 176, dpr: 2,   idleFps: 30, activeFps: 60, antialias: true,  shading: 'standard', rim: true,  lights: 4, blur: true,  power: 'default' },
};

const FROM_LEVEL = { lite: 'eco', balanced: 'normal', ultra: 'ultra' };

/** perf = snapshot from perf/usePerf (may be undefined); env = { saver, reduced, deviceMemory, cores, dpr } */
export function resolveTier(mode = 'auto', perf = null, env = {}) {
  let id;
  if (mode === 'eco' || mode === 'normal' || mode === 'ultra') id = mode;
  else {
    id = FROM_LEVEL[perf?.level] || 'normal';
    // the owl never needs more than the page around it can hold
    if (env.deviceMemory && env.deviceMemory <= 2) id = 'eco';
    if (env.cores && env.cores <= 2 && id !== 'eco') id = 'eco';
    if (id === 'ultra') id = 'normal';                 // Auto defaults to Eco / Normal; Ultra is a deliberate choice
  }
  if (env.saver && mode === 'auto') id = 'eco';
  if (env.reduced && id === 'ultra') id = 'normal';
  const t = { ...TIERS[id] };
  t.dpr = Math.min(t.dpr, Math.max(1, env.dpr || 1));
  if (perf?.fps && perf.fps < 45) { t.activeFps = Math.min(t.activeFps, 30); t.idleFps = Math.min(t.idleFps, 15); }
  return t;
}

export function stepDownTier(id) { return id === 'ultra' ? 'normal' : id === 'normal' ? 'eco' : null; }

export function readEnv() {
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  const win = typeof window !== 'undefined' ? window : {};
  let reduced = false; try { reduced = !!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { /* ignore */ }
  return { saver: !!nav.connection?.saveData, reduced, deviceMemory: nav.deviceMemory, cores: nav.hardwareConcurrency, dpr: win.devicePixelRatio || 1 };
}
