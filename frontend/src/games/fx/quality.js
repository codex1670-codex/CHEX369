// Which effects this device gets. Follows CHEX Smooth (<html data-perf>), the 3D switch and reduced motion.
export function fxLevel() {
  const root = document.documentElement;
  if (root.getAttribute('data-3d') === 'off') return 'off';
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return 'off';
  const perf = root.getAttribute('data-perf');
  if (perf === 'lite') return 'off';
  return perf === 'ultra' ? 'ultra' : 'balanced';
}

// Calls back now-and-later whenever the level changes.
export function watchFxLevel(cb) {
  let last = fxLevel();
  const mo = new MutationObserver(() => { const next = fxLevel(); if (next !== last) { last = next; cb(next); } });
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-perf', 'data-3d'] });
  return () => mo.disconnect();
}
