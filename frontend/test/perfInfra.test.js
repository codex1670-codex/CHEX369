import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { observeVisible, viewportStats } from '../src/perf/viewport.js';
import { initRuntimePerf, SCROLL_IDLE_MS } from '../src/perf/runtime.js';
import { deepEqual, keepIfSame, mergeFirstPage, appendPage, removeById } from '../src/perf/feedMerge.js';
import { scheduleIdlePrefetch, shouldPrefetch } from '../src/perf/prefetch.js';

class FakeIO {
  static all = [];
  constructor(cb, opts) { this.cb = cb; this.opts = opts; this.els = new Set(); this.disconnected = false; FakeIO.all.push(this); }
  observe(el) { this.els.add(el); }
  unobserve(el) { this.els.delete(el); }
  disconnect() { this.disconnected = true; this.els.clear(); }
  fire(el, entry) { this.cb([{ target: el, isIntersecting: true, intersectionRatio: 1, ...entry }]); }
}

describe('shared viewport observer', () => {
  beforeEach(() => { FakeIO.all = []; window.IntersectionObserver = FakeIO; });
  afterEach(() => { delete window.IntersectionObserver; });

  it('uses ONE observer for many elements with the same options', () => {
    const els = Array.from({ length: 50 }, () => document.createElement('div'));
    const offs = els.map(e => observeVisible(e, () => {}, { threshold: [0.5] }));
    expect(FakeIO.all.length).toBe(1);
    expect(viewportStats()).toEqual({ observers: 1, elements: 50 });
    offs.forEach(o => o());
    expect(viewportStats()).toEqual({ observers: 0, elements: 0 });
    expect(FakeIO.all[0].disconnected).toBe(true);
  });

  it('separates observers by margin/threshold and dispatches to the right element', () => {
    const a = document.createElement('div'); const b = document.createElement('div');
    const fa = vi.fn(); const fb = vi.fn();
    const offA = observeVisible(a, fa, { threshold: [0.6] });
    const offB = observeVisible(b, fb, { threshold: [0, 0.5] });
    expect(FakeIO.all.length).toBe(2);
    FakeIO.all[0].fire(a, { intersectionRatio: 0.7 });
    expect(fa).toHaveBeenCalledWith(expect.objectContaining({ intersectionRatio: 0.7 }));
    expect(fb).not.toHaveBeenCalled();
    offA(); offB();
  });

  it('one throwing listener does not stop the others', () => {
    const el = document.createElement('div'); const ok = vi.fn();
    const o1 = observeVisible(el, () => { throw new Error('x'); });
    const o2 = observeVisible(el, ok);
    FakeIO.all[0].fire(el);
    expect(ok).toHaveBeenCalled();
    o1(); o2();
  });

  it('without IntersectionObserver it reports "visible" so features stay on', async () => {
    delete window.IntersectionObserver;
    const fn = vi.fn();
    observeVisible(document.createElement('div'), fn);
    await new Promise(r => setTimeout(r, 10));
    expect(fn).toHaveBeenCalledWith(expect.objectContaining({ isIntersecting: true }));
  });
});

describe('runtime flags', () => {
  it('sets data-scrolling during scroll and clears it after the idle delay', () => {
    vi.useFakeTimers();
    const off = initRuntimePerf();
    window.dispatchEvent(new Event('scroll'));
    expect(document.documentElement.hasAttribute('data-scrolling')).toBe(true);
    vi.advanceTimersByTime(SCROLL_IDLE_MS - 10);
    window.dispatchEvent(new Event('scroll'));          // keeps extending while the page keeps moving
    vi.advanceTimersByTime(SCROLL_IDLE_MS - 10);
    expect(document.documentElement.hasAttribute('data-scrolling')).toBe(true);
    vi.advanceTimersByTime(20);
    expect(document.documentElement.hasAttribute('data-scrolling')).toBe(false);
    off(); vi.useRealTimers();
  });

  it('marks the page hidden in the background and cleans up fully', () => {
    const off = initRuntimePerf();
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(document.documentElement.hasAttribute('data-page-hidden')).toBe(true);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(document.documentElement.hasAttribute('data-page-hidden')).toBe(false);
    off();
    window.dispatchEvent(new Event('scroll'));
    expect(document.documentElement.hasAttribute('data-scrolling')).toBe(false);
  });

  it('is idempotent: a second init does not add a second listener', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const off = initRuntimePerf(); const n = add.mock.calls.length;
    initRuntimePerf();
    expect(add.mock.calls.length).toBe(n);
    off(); add.mockRestore();
  });
});

const post = (id, extra = {}) => ({ id, kind: 'post', caption: id, likeCount: 0, author: { id: 'u1' }, reactions: [], ...extra });

describe('feed merge (structural sharing)', () => {
  it('deepEqual handles nesting, arrays and key sets', () => {
    expect(deepEqual({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toBe(true);
    expect(deepEqual({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(deepEqual([1, 2], [1, 3])).toBe(false);
    expect(deepEqual(null, {})).toBe(false);
  });
  it('keeps old object references for unchanged posts and swaps only changed ones', () => {
    const old = [post('a'), post('b'), post('c')];
    const fresh = [post('a'), post('b', { likeCount: 5 })];
    const out = mergeFirstPage(old, fresh);
    expect(out[0]).toBe(old[0]);
    expect(out[1]).not.toBe(old[1]); expect(out[1].likeCount).toBe(5);
    expect(out[2]).toBe(old[2]);
  });
  it('returns the SAME array when nothing changed (no re-render at all)', () => {
    const old = [post('a'), post('b')];
    expect(mergeFirstPage(old, [post('a'), post('b')])).toBe(old);
  });
  it('adds new posts on top, drops deleted ones and a removed account\'s posts', () => {
    const old = [post('a'), post('b'), post('c', { author: { id: 'gone' } })];
    const out = mergeFirstPage(old, [post('n'), post('a')], { goneId: 'b', goneUserId: 'gone' });
    expect(out.map(x => x.id)).toEqual(['n', 'a']);
  });
  it('null list passes the fresh page through', () => {
    const fresh = [post('a')];
    expect(mergeFirstPage(null, fresh)).toBe(fresh);
  });
  it('appendPage dedupes overlap between pagination and live refresh', () => {
    const base = [post('a'), post('b')];
    expect(appendPage(base, [post('b'), post('c')]).map(x => x.id)).toEqual(['a', 'b', 'c']);
    expect(appendPage(base, [post('a')])).toBe(base);
    expect(appendPage(null, [post('a')]).length).toBe(1);
  });
  it('removeById tolerates null', () => {
    expect(removeById(null, 'a')).toBe(null);
    expect(removeById([post('a'), post('b')], 'a').map(x => x.id)).toEqual(['b']);
    expect(keepIfSame(undefined, 5)).toBe(5);
  });
});

describe('idle prefetch', () => {
  it('is skipped on data-saver, slow networks and low-end devices', () => {
    expect(shouldPrefetch({ saveData: true })).toBe(false);
    expect(shouldPrefetch({ slowNet: true })).toBe(false);
    expect(shouldPrefetch({ tier: 'low' })).toBe(false);
    expect(shouldPrefetch({ tier: 'mid' })).toBe(true);
  });
  it('loads one chunk per idle slot, in order, and can be cancelled', async () => {
    const slots = []; const win = { requestIdleCallback: (fn) => { slots.push(fn); return slots.length; }, cancelIdleCallback: vi.fn() };
    const calls = [];
    const loaders = [() => calls.push('a'), () => calls.push('b'), () => calls.push('c')];
    const cancel = scheduleIdlePrefetch(loaders, { tier: 'high' }, win);
    expect(calls).toEqual([]);
    slots.shift()(); await new Promise(r => setTimeout(r, 0));
    expect(calls).toEqual(['a']);
    slots.shift()(); await new Promise(r => setTimeout(r, 0));
    expect(calls).toEqual(['a', 'b']);
    cancel();
    expect(win.cancelIdleCallback).toHaveBeenCalled();
    expect(scheduleIdlePrefetch(loaders, { saveData: true }, win)).toBeTypeOf('function');
  });
  it('a failing chunk does not stop the rest', async () => {
    const slots = []; const win = { requestIdleCallback: (fn) => { slots.push(fn); return 1; }, cancelIdleCallback() {} };
    const ok = vi.fn();
    scheduleIdlePrefetch([() => Promise.reject(new Error('net')), ok], {}, win);
    slots.shift()(); await new Promise(r => setTimeout(r, 5));
    slots.shift()(); await new Promise(r => setTimeout(r, 5));
    expect(ok).toHaveBeenCalled();
  });
});
