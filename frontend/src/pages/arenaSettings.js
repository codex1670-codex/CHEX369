// Per-device arena settings. The default graphics level follows what the phone reports about itself.
const KEY = 'chex_arena_settings';
export const QUALITY = {
  low: { ratio: 1, antialias: false, sparks: 8, shadows: false },
  medium: { ratio: 1.5, antialias: true, sparks: 18, shadows: true },
  high: { ratio: 2, antialias: true, sparks: 36, shadows: true },
};
export const autoQuality = (memory, cores) => ((memory && memory <= 3) || (cores && cores <= 4) ? 'low' : 'medium');
export function readSettings() {
  const base = { quality: autoQuality(navigator.deviceMemory, navigator.hardwareConcurrency), tolerance: 'normal', sound: true };
  try {
    const v = { ...base, ...JSON.parse(localStorage.getItem(KEY)) };
    return QUALITY[v.quality] ? v : { ...v, quality: base.quality };
  } catch { return base; }
}
export function saveSettings(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* not remembered */ } }
