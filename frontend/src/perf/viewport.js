// CHEX SMOOTH — one shared IntersectionObserver per (rootMargin, threshold) pair.
//
// Before: every PostCard / ReelFeedCard created its own observer(s) — 2 per post, so a feed of 60 posts held 120
// observers, each one re-evaluated by the browser on every scroll frame. Now every element that wants the same
// margin/threshold shares ONE observer, and callbacks are dispatched from a single entry loop.
//
// Safe fallback: with no IntersectionObserver (old browser, jsdom) the callback is called once with a synthetic
// "fully visible" entry, so features degrade to "always on" instead of crashing.

const pools = new Map();   // key -> { io, targets: Map<Element, Set<fn>> }

const hasIO = () => typeof window !== 'undefined' && typeof window.IntersectionObserver === 'function';
const keyOf = (rootMargin, threshold) => `${rootMargin}|${[].concat(threshold).join(',')}`;

function poolFor(rootMargin, threshold) {
  const key = keyOf(rootMargin, threshold);
  let pool = pools.get(key);
  if (pool) return pool;
  const targets = new Map();
  const io = new window.IntersectionObserver((entries) => {
    for (const entry of entries) {
      const fns = targets.get(entry.target);
      if (!fns) continue;
      for (const fn of [...fns]) { try { fn(entry); } catch { /* one bad listener must not stop the others */ } }
    }
  }, { rootMargin, threshold });
  pool = { io, targets, key };
  pools.set(key, pool);
  return pool;
}

/**
 * Call `fn(entry)` whenever `el` crosses the given margin/threshold. Returns an unobserve function.
 * `entry` has { isIntersecting, intersectionRatio, target }.
 */
export function observeVisible(el, fn, { rootMargin = '0px', threshold = 0 } = {}) {
  if (!el) return () => {};
  if (!hasIO()) {
    const t = setTimeout(() => fn({ isIntersecting: true, intersectionRatio: 1, target: el }), 0);
    return () => clearTimeout(t);
  }
  const pool = poolFor(rootMargin, threshold);
  let fns = pool.targets.get(el);
  if (!fns) { fns = new Set(); pool.targets.set(el, fns); pool.io.observe(el); }
  fns.add(fn);
  return () => {
    const set = pool.targets.get(el);
    if (!set) return;
    set.delete(fn);
    if (set.size === 0) {
      pool.targets.delete(el);
      pool.io.unobserve(el);
      if (pool.targets.size === 0) { pool.io.disconnect(); pools.delete(pool.key); }   // free the observer when nobody uses it
    }
  };
}

/** For tests / diagnostics: how many observers and watched elements exist right now. */
export function viewportStats() {
  let elements = 0;
  for (const p of pools.values()) elements += p.targets.size;
  return { observers: pools.size, elements };
}
export const viewportSupported = hasIO;
