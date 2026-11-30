import { describe, it, expect, vi, beforeEach } from 'vitest';
import { api, inflightGetCount } from '../src/api.js';

const okJson = (data) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(data) });

describe('API in-flight GET dedupe', () => {
  beforeEach(() => { vi.restoreAllMocks(); });

  it('shares one network call between identical simultaneous GETs, with independent copies', async () => {
    let release; const gate = new Promise(r => { release = r; });
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => gate.then(() => ({ ok: true, status: 200, json: async () => ({ posts: [{ id: 1, tags: ['a'] }], nextCursor: null }) })));
    const p1 = api.feedFollowing(null); const p2 = api.feedFollowing(null);
    release();
    const [a, b] = await Promise.all([p1, p2]);
    expect(spy).toHaveBeenCalledTimes(1);
    a.posts[0].tags.push('mutated');
    expect(b.posts[0].tags).toEqual(['a']);          // one caller editing its data does not leak into the other
    expect(inflightGetCount()).toBe(0);               // nothing cached afterwards
  });

  it('does not dedupe different URLs, nor sequential requests (no stale cache)', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => okJson({ posts: [], nextCursor: null }));
    await Promise.all([api.feedFollowing(null), api.feedForYou(null)]);
    expect(spy).toHaveBeenCalledTimes(2);
    await api.feedFollowing(null); await api.feedFollowing(null);
    expect(spy).toHaveBeenCalledTimes(4);
  });

  it('never dedupes writes', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => okJson({ ok: true }));
    await Promise.all([api.createPost({ caption: 'x' }), api.createPost({ caption: 'x' })]);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('a failed shared request fails every caller and clears the slot', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve({ ok: false, status: 500, json: async () => ({ error: { message: 'boom' } }) }));
    const r = await Promise.allSettled([api.feedFollowing(null), api.feedFollowing(null)]);
    expect(r.every(x => x.status === 'rejected')).toBe(true);
    expect(inflightGetCount()).toBe(0);
  });
});
