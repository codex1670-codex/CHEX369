import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';

const api = vi.hoisted(() => ({ feedFollowing: vi.fn(), feedForYou: vi.fn(), like: vi.fn(), unlike: vi.fn() }));
vi.mock('../src/api.js', () => ({ api, CLIENT_ID: 'test' }));
vi.mock('../src/AuthContext.jsx', () => ({ useAuth: () => ({ user: { id: 'me', username: 'me', isAdmin: false } }) }));
vi.mock('../src/live.js', () => ({ useLive: vi.fn() }));
vi.mock('../src/codexContext.js', () => ({ updateCodexContext: vi.fn() }));
vi.mock('../src/components/EditedMedia.jsx', () => ({ default: () => <div data-testid="media" /> }));
vi.mock('../src/components/FullscreenMediaViewer.jsx', () => ({ default: () => null }));
vi.mock('../src/components/Avatar.jsx', () => ({ default: () => null }));
vi.mock('../src/components/StoriesBar.jsx', () => ({ default: () => null }));
vi.mock('../src/components/MediaPicker.jsx', () => ({ default: () => null }));
vi.mock('../src/components/CameraCapture.jsx', () => ({ default: () => null, cameraSupported: () => false }));

const { default: Feed } = await import('../src/pages/Feed.jsx');

const post = (id, over = {}) => ({
  id, kind: 'post', caption: `caption-${id}`, mediaUrl: null, mediaType: null, edits: null, audience: 'public',
  likeCount: 0, commentCount: 0, likedByMe: false, savedByMe: false, reactions: [],
  author: { id: 'u2', username: 'amy', displayName: 'Amy' }, createdAt: new Date().toISOString(), ...over,
});

class FakeIO {
  static all = [];
  constructor(cb) { this.cb = cb; FakeIO.all.push(this); }
  observe() {} unobserve() {} disconnect() {}
}
const fireAll = (el, isIntersecting) => act(() => { FakeIO.all.forEach(io => io.cb([{ target: el, isIntersecting, intersectionRatio: isIntersecting ? 1 : 0 }])); });
const flush = () => act(async () => { await new Promise(r => setTimeout(r, 0)); });

beforeEach(() => {
  cleanup(); FakeIO.all = []; window.IntersectionObserver = FakeIO;
  Object.values(api).forEach(f => f.mockReset());
  Element.prototype.getBoundingClientRect = () => ({ height: 400, width: 300, top: 0, left: 0, right: 300, bottom: 400 });
});
afterEach(() => { delete window.IntersectionObserver; });

describe('Feed performance behaviour', () => {
  it('a slow answer for the tab you already left cannot overwrite the tab you are on', async () => {
    let slow; api.feedFollowing.mockImplementation(() => new Promise(r => { slow = r; }));
    api.feedForYou.mockResolvedValue({ posts: [post('fy')], nextCursor: null });
    render(<Feed />);
    fireEvent.click(screen.getByRole('button', { name: 'For You' }));
    await flush();
    expect(screen.getByText('caption-fy')).toBeTruthy();
    await act(async () => { slow({ posts: [post('late')], nextCursor: null }); });
    expect(screen.queryByText('caption-late')).toBeNull();
    expect(screen.getByText('caption-fy')).toBeTruthy();
  });

  it('a like survives the card being windowed out of the DOM and back', async () => {
    api.feedFollowing.mockResolvedValue({ posts: [post('p1')], nextCursor: null });
    api.like.mockResolvedValue({ post: post('p1', { likedByMe: true, likeCount: 1 }) });
    const { container } = render(<Feed />);
    await flush();
    fireEvent.click(container.querySelector('.post-actions button, button.liked, [class*="post-actions"] button') || screen.getAllByRole('button').find(b => /^[♡♥🤍❤]/.test(b.textContent)));
    await flush();
    expect(api.like).toHaveBeenCalledWith('p1');

    const item = container.querySelector('.feed-item');
    fireAll(item, false);                                   // scrolled far away → unmounted
    expect(screen.queryByText('caption-p1')).toBeNull();
    fireAll(item, true);                                    // scrolled back
    expect(screen.getByText('caption-p1')).toBeTruthy();
    expect(container.querySelector('button.liked')).toBeTruthy();   // still liked
  });

  it('later cards are not mounted until they approach the viewport', async () => {
    api.feedFollowing.mockResolvedValue({ posts: ['a', 'b', 'c', 'd', 'e', 'f'].map(i => post(i)), nextCursor: null });
    const { container } = render(<Feed />);
    await flush();
    expect(screen.getByText('caption-a')).toBeTruthy();
    expect(screen.getByText('caption-c')).toBeTruthy();
    expect(screen.queryByText('caption-f')).toBeNull();                    // far down: only a placeholder
    expect(container.querySelectorAll('.feed-item[data-windowed]').length).toBe(3);
    fireAll(container.querySelectorAll('.feed-item')[5], true);            // approaches the window
    expect(screen.getByText('caption-f')).toBeTruthy();
  });

  it('loads the next page without duplicating posts that appear on both pages', async () => {
    api.feedFollowing
      .mockResolvedValueOnce({ posts: [post('a'), post('b')], nextCursor: 'c1' })
      .mockResolvedValueOnce({ posts: [post('b'), post('c')], nextCursor: null });
    render(<Feed />);
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    await flush();
    expect(screen.getAllByText('caption-b')).toHaveLength(1);
    expect(screen.getByText('caption-c')).toBeTruthy();
  });

  it('shows a retry instead of an endless spinner when the first load fails', async () => {
    api.feedFollowing.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ posts: [post('a')], nextCursor: null });
    render(<Feed />);
    await flush();
    expect(screen.queryByText(/Loading feed/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await flush();
    expect(screen.getByText('caption-a')).toBeTruthy();
  });
});
