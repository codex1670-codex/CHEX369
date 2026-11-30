// CHEX SMOOTH — feed list helpers with structural sharing.
//
// The feed used to replace every post object on every live refresh, so React re-rendered every card (and every
// <video>/<img>) even when nothing had changed. These helpers keep the OLD object whenever the new one is deeply
// equal, so React.memo'd cards skip rendering and only genuinely changed posts update.
// Pure functions: no DOM, no React, fully unit-tested.

/** Deep equality for plain JSON-like data (what the API returns). */
export function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!deepEqual(a[i], b[i])) return false;
    return true;
  }
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) { if (!(k in b) || !deepEqual(a[k], b[k])) return false; }
  return true;
}

/** `next` reusing `prev` (same reference) when they are deeply equal. */
export const keepIfSame = (prev, next) => (prev && deepEqual(prev, next) ? prev : next);

/**
 * Merge a fresh first page into the list on screen (what a live refresh does).
 *   - fresh posts replace the head, but unchanged ones keep their old object
 *   - older loaded posts stay (minus anything fresh already covers, deleted, or from a gone account)
 */
export function mergeFirstPage(old, fresh, { goneId = null, goneUserId = null } = {}) {
  if (!old) return fresh;
  const byId = new Map(old.map((x) => [x.id, x]));
  const head = fresh.map((x) => keepIfSame(byId.get(x.id), x));
  const freshIds = new Set(fresh.map((x) => x.id));
  const tail = old.slice(fresh.length).filter((x) =>
    !freshIds.has(x.id) && x.id !== goneId && !(goneUserId && x.author?.id === goneUserId));
  const out = [...head, ...tail];
  // Nothing changed at all → hand back the same array so React does not even diff the list.
  if (out.length === old.length && out.every((x, i) => x === old[i])) return old;
  return out;
}

/** Append an older page, dropping anything already in the list (pagination + live refresh can overlap). */
export function appendPage(old, page) {
  const base = old || [];
  const seen = new Set(base.map((x) => x.id));
  const add = page.filter((x) => !seen.has(x.id));
  return add.length ? [...base, ...add] : base;
}

export const removeById = (list, id) => (list ? list.filter((x) => x.id !== id) : list);
