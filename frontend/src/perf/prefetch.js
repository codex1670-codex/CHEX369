// CHEX SMOOTH — warm up code-split pages while the phone is idle, so tapping them is instant.
// Never runs on data-saver / 2G / low-end devices (they load pages on demand), never competes with the first paint,
// and loads one chunk per idle slot so it can't cause a frame drop.

export function shouldPrefetch({ saveData = false, slowNet = false, tier = 'mid' } = {}) {
  return !saveData && !slowNet && tier !== 'low';
}

export function scheduleIdlePrefetch(loaders, opts = {}, win = typeof window !== 'undefined' ? window : null) {
  if (!win || !shouldPrefetch(opts)) return () => {};
  const queue = [...loaders];
  let cancelled = false;
  let handle = 0;
  const idle = win.requestIdleCallback
    ? (fn) => win.requestIdleCallback(fn, { timeout: 8000 })
    : (fn) => win.setTimeout(fn, 4000);
  const cancel = win.cancelIdleCallback ? (h) => win.cancelIdleCallback(h) : (h) => win.clearTimeout(h);
  const next = () => {
    if (cancelled || !queue.length) return;
    const load = queue.shift();
    Promise.resolve().then(load).catch(() => {}).finally(() => { if (!cancelled) handle = idle(next); });
  };
  handle = idle(next);
  return () => { cancelled = true; cancel(handle); };
}
