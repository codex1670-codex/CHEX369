import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({
  duoStatus: vi.fn(), duoCreateCode: vi.fn(), duoCancelCode: vi.fn(), duoConnect: vi.fn(), duoAccept: vi.fn(),
  duoDecline: vi.fn(), duoDisconnect: vi.fn(), duoSession: vi.fn(), duoActivity: vi.fn(), duoActivityMedia: vi.fn(),
}));
const sess = vi.hoisted(() => ({ token: null }));
const sock = vi.hoisted(() => ({ on: vi.fn(), off: vi.fn() }));
vi.mock('../src/api.js', () => ({ api, setDuoSyncSession: (t) => { sess.token = t; }, inDuoSync: () => !!sess.token }));
vi.mock('../src/socket.js', () => ({ reconnectSocket: vi.fn(), connectSocket: () => sock }));
vi.mock('../src/AuthContext.jsx', async () => {
  const { createContext } = await import('react');
  return { AuthContext: createContext({ user: { id: 'u1', username: 'ann' }, setUser: () => {}, logout: async () => {} }) };
});
vi.mock('../src/components/Avatar.jsx', () => ({ default: () => <span>AV</span> }));
vi.mock('../src/pages/Feed.jsx', () => ({ default: () => <div>FEED</div> }));
vi.mock('../src/pages/Search.jsx', () => ({ default: () => <div>SEARCH</div> }));
vi.mock('../src/pages/Reels.jsx', () => ({ default: () => <div>REELS</div> }));
vi.mock('../src/pages/Messages.jsx', () => ({ default: () => <div>MESSAGES</div> }));
vi.mock('../src/pages/Notifications.jsx', () => ({ default: () => <div>ALERTS</div> }));
vi.mock('../src/pages/Profile.jsx', () => ({ default: ({ username }) => <div>PROFILE {username}</div> }));

const { default: DuoSync } = await import('../src/pages/DuoSync.jsx');
const { formatCodeInput, isCompleteCode, describeActivity, isDeletionKind } = await import('../src/duosyncUi.js');

const partner = { id: 'u2', username: 'ben', displayName: 'Ben' };
const none = { link: null, code: null };
const active = { link: { id: 'L', status: 'active', partner, activatedAt: new Date().toISOString(), youConsented: true, partnerConsented: true, awaiting: null, partnerLive: { online: true, lastChangeAt: new Date().toISOString() }, partnerViewingYou: false }, code: null };

beforeEach(() => { cleanup(); Object.values(api).forEach(f => f.mockReset()); sess.token = null; sock.on.mockReset(); sock.off.mockReset(); api.duoActivity.mockResolvedValue({ items: [], nextCursor: null, retentionDays: 30 }); });
afterEach(() => cleanup());

describe('DuoSync — connecting needs explicit consent from BOTH people', () => {
  it('creating a code needs the consent box; the code is then shown', async () => {
    api.duoStatus.mockResolvedValue(none);
    api.duoCreateCode.mockResolvedValue({ code: 'ABCD-2345', expiresAt: new Date(Date.now() + 600000).toISOString() });
    render(<DuoSync />);
    const btn = await screen.findByRole('button', { name: 'Create my code' });
    expect(btn.disabled).toBe(true);
    fireEvent.click(document.getElementById('ds-consent-create'));
    expect(btn.disabled).toBe(false);
    fireEvent.click(btn);
    expect(await screen.findByLabelText('Your DuoSync code')).toBeTruthy();
    expect(screen.getByLabelText('Your DuoSync code').textContent).toBe('ABCD-2345');
    expect(api.duoCreateCode).toHaveBeenCalledWith(true);
  });

  it('entering a code needs a full code AND consent, and only sends a request', async () => {
    api.duoStatus.mockResolvedValue(none);
    api.duoConnect.mockResolvedValue({ ok: true });
    render(<DuoSync />);
    const input = await screen.findByLabelText("Partner's code");
    const send = screen.getByRole('button', { name: 'Send connection request' });
    fireEvent.change(input, { target: { value: 'abcd23' } });
    fireEvent.click(document.getElementById('ds-consent-enter'));
    expect(send.disabled).toBe(true);                       // incomplete code
    fireEvent.change(input, { target: { value: 'abcd 2345' } });
    expect(input.value).toBe('ABCD-2345');
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    await waitFor(() => expect(api.duoConnect).toHaveBeenCalledWith('ABCD-2345', true));
  });

  it('shows the server error for a wrong code', async () => {
    api.duoStatus.mockResolvedValue(none);
    api.duoConnect.mockRejectedValue(new Error("That code isn't valid or has expired."));
    render(<DuoSync />);
    fireEvent.change(await screen.findByLabelText("Partner's code"), { target: { value: 'AAAABBBB' } });
    fireEvent.click(document.getElementById('ds-consent-enter'));
    fireEvent.click(screen.getByRole('button', { name: 'Send connection request' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/isn't valid/);
  });

  it('the code owner must tick consent to approve, and can decline', async () => {
    api.duoStatus.mockResolvedValue({ link: { id: 'L', status: 'pending', partner, awaiting: 'you', youConsented: false, partnerConsented: true }, code: null });
    api.duoAccept.mockResolvedValue({ ok: true }); api.duoDecline.mockResolvedValue({ ok: true });
    render(<DuoSync />);
    const approve = await screen.findByRole('button', { name: /Approve/ });
    expect(approve.disabled).toBe(true);
    fireEvent.click(document.getElementById('ds-consent-accept'));
    fireEvent.click(approve);
    await waitFor(() => expect(api.duoAccept).toHaveBeenCalledWith(true));
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    await waitFor(() => expect(api.duoDecline).toHaveBeenCalled());
  });

  it('the requester just waits (and can cancel)', async () => {
    api.duoStatus.mockResolvedValue({ link: { id: 'L', status: 'pending', partner, awaiting: 'partner', youConsented: true, partnerConsented: false }, code: null });
    api.duoDisconnect.mockResolvedValue({ ok: true });
    render(<DuoSync />);
    expect(await screen.findByText(/Waiting for Ben to approve/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Approve/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel request' }));
    await waitFor(() => expect(api.duoDisconnect).toHaveBeenCalled());
  });
});

describe('DuoSync — connected', () => {
  it('shows both consents, live status, the "viewing you" notice, and can disconnect (with a confirmation)', async () => {
    api.duoStatus.mockResolvedValue({ ...active, link: { ...active.link, partnerViewingYou: true } });
    api.duoDisconnect.mockResolvedValue({ ok: true });
    render(<DuoSync />);
    expect(await screen.findByText('✓ You agreed')).toBeTruthy();
    expect(screen.getByText('✓ Ben agreed')).toBeTruthy();
    expect(screen.getByText(/Ben is online now/)).toBeTruthy();
    expect(screen.getByRole('status').textContent).toMatch(/viewing your account/);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(api.duoDisconnect).not.toHaveBeenCalled();       // cancelled the confirmation
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    await waitFor(() => expect(api.duoDisconnect).toHaveBeenCalledTimes(1));
    confirm.mockRestore();
  });

  it('opens the partner\'s account in a view-only session and exits cleanly', async () => {
    api.duoStatus.mockResolvedValue(active);
    api.duoSession.mockResolvedValue({ token: 'VIEW', expiresInSeconds: 3600, user: { id: 'u2', username: 'ben', displayName: 'Ben' }, readOnly: ['messaging'] });
    render(<DuoSync />);
    fireEvent.click(await screen.findByRole('button', { name: /Open Ben's account/ }));
    expect(await screen.findByText('FEED')).toBeTruthy();
    expect(sess.token).toBe('VIEW');
    expect(screen.getByText(/chats are live but view-only/)).toBeTruthy();
    for (const [tab, text] of [['Search', 'SEARCH'], ['Reels', 'REELS'], ['Chats', 'MESSAGES'], ['Alerts', 'ALERTS'], ['Profile', 'PROFILE ben']]) {
      fireEvent.click(screen.getByRole('tab', { name: new RegExp(tab) }));
      expect(await screen.findByText(text)).toBeTruthy();
    }
    fireEvent.click(screen.getByRole('button', { name: 'Exit view' }));
    await waitFor(() => expect(sess.token).toBeNull());
    expect(await screen.findByRole('button', { name: /Open Ben's account/ })).toBeTruthy();
  });

  it('the activity history lists online status and deleted content with previews', async () => {
    api.duoStatus.mockResolvedValue(active);
    api.duoActivity.mockResolvedValue({ retentionDays: 30, nextCursor: null, items: [
      { id: 'a1', kind: 'message_deleted', isYou: false, source: 'chat', previewText: 'meet at 9?', hasMedia: false, meta: { chat: 'Cat' }, createdAt: new Date().toISOString() },
      { id: 'a2', kind: 'online', isYou: false, createdAt: new Date().toISOString(), meta: {} },
    ] });
    render(<DuoSync />);
    fireEvent.click(await screen.findByRole('tab', { name: /Activity/ }));
    expect(await screen.findByText(/Ben deleted a message in the chat with Cat/)).toBeTruthy();
    expect(screen.getByText('meet at 9?')).toBeTruthy();
    expect(screen.getByText('Ben came online')).toBeTruthy();
  });
});

describe('DuoSync helpers', () => {
  it('formats and validates codes while typing', () => {
    expect(formatCodeInput('abcd2345')).toBe('ABCD-2345');
    expect(formatCodeInput('ab-cd 23')).toBe('ABCD-23');
    expect(formatCodeInput('abcd23456789')).toBe('ABCD-2345');
    expect(isCompleteCode('ABCD-2345')).toBe(true);
    expect(isCompleteCode('ABCD-234')).toBe(false);
  });
  it('describes every activity kind from the right point of view', () => {
    expect(describeActivity({ kind: 'photo_deleted', isYou: false, source: 'post', meta: {} }, 'Ben').text).toBe('Ben deleted a photo (post)');
    expect(describeActivity({ kind: 'video_deleted', isYou: true, source: 'chat', meta: { chat: 'Cat' } }, 'Ben').text).toBe('You deleted a video in the chat with Cat');
    expect(describeActivity({ kind: 'session_opened', isYou: true, meta: {} }, 'Ben').text).toMatch(/Ben opened your account/);
    expect(describeActivity({ kind: 'session_opened', isYou: false, meta: {} }, 'Ben').text).toMatch(/You opened Ben's account/);
    expect(isDeletionKind('message_deleted')).toBe(true);
    expect(isDeletionKind('online')).toBe(false);
  });
});
