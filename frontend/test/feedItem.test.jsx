import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import FeedItem, { windowMarginFor } from '../src/components/FeedItem.jsx';

class FakeIO {
  static all = [];
  constructor(cb, opts) { this.cb = cb; this.opts = opts; FakeIO.all.push(this); }
  observe() {} unobserve() {} disconnect() {}
  fire(el, isIntersecting) { this.cb([{ target: el, isIntersecting, intersectionRatio: isIntersecting ? 1 : 0 }]); }
}
const gone = (el) => FakeIO.all.forEach(io => io.fire(el, false));
const back = (el) => FakeIO.all.forEach(io => io.fire(el, true));

describe('<FeedItem> windowing', () => {
  beforeEach(() => {
    FakeIO.all = []; window.IntersectionObserver = FakeIO;
    Element.prototype.getBoundingClientRect = function () { return { height: 420, width: 300, top: 0, left: 0, right: 300, bottom: 420 }; };
  });
  afterEach(() => { delete window.IntersectionObserver; });

  it('without IntersectionObserver everything stays mounted (old behaviour)', () => {
    delete window.IntersectionObserver;
    render(<FeedItem><p>card</p></FeedItem>);
    expect(screen.getByText('card')).toBeTruthy();
  });

  it('eager items mount at once; others wait for the window and use a placeholder height', () => {
    const { container } = render(<><FeedItem eager><p>one</p></FeedItem><FeedItem><p>two</p></FeedItem></>);
    expect(screen.getByText('one')).toBeTruthy();
    expect(screen.queryByText('two')).toBeNull();
    const second = container.querySelectorAll('.feed-item')[1];
    expect(second.style.height).toBe('560px');
    expect(second.hasAttribute('data-windowed')).toBe(true);
  });

  it('unmounts when far away, keeping the MEASURED height, and remounts when it returns', () => {
    const { container } = render(<FeedItem eager><p>card</p></FeedItem>);
    const el = container.querySelector('.feed-item');
    act(() => gone(el));
    expect(screen.queryByText('card')).toBeNull();
    expect(el.style.height).toBe('420px');
    act(() => back(el));
    expect(screen.getByText('card')).toBeTruthy();
  });

  it('never unmounts a card that has interactive UI open or holds focus', () => {
    const { container } = render(<FeedItem eager><div data-keep-mounted=""><p>open comments</p></div></FeedItem>);
    act(() => gone(container.querySelector('.feed-item')));
    expect(screen.getByText('open comments')).toBeTruthy();

    const r2 = render(<FeedItem eager><input aria-label="draft" /></FeedItem>);
    screen.getByLabelText('draft').focus();
    act(() => gone(r2.container.querySelector('.feed-item')));
    expect(screen.getByLabelText('draft')).toBeTruthy();
  });

  it('uses a smaller window on low-end devices than on high-end ones', () => {
    expect(windowMarginFor('low')).toBeLessThan(windowMarginFor('mid'));
    expect(windowMarginFor('mid')).toBeLessThan(windowMarginFor('high'));
  });
});
