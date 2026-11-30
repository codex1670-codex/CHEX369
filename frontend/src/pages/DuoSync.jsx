import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, setDuoSyncSession, inDuoSync } from '../api.js';
import { AuthContext } from '../AuthContext.jsx';
import { connectSocket, reconnectSocket } from '../socket.js';
import Avatar from '../components/Avatar.jsx';
import Feed from './Feed.jsx';
import Search from './Search.jsx';
import Reels from './Reels.jsx';
import Messages from './Messages.jsx';
import Notifications from './Notifications.jsx';
import Profile from './Profile.jsx';
import { CONSENT_POINTS, CONSENT_LABEL, formatCodeInput, isCompleteCode, timeAgo, describeActivity } from '../duosyncUi.js';
import '../duosync.css';

const VIEW_TABS = [
  { key: 'home', label: 'Home', icon: '🏠' },
  { key: 'search', label: 'Search', icon: '🔍' },
  { key: 'reels', label: 'Reels', icon: '🎬' },
  { key: 'messages', label: 'Chats', icon: '💬' },
  { key: 'alerts', label: 'Alerts', icon: '🔔' },
  { key: 'profile', label: 'Profile', icon: '👤' },
  { key: 'activity', label: 'Activity', icon: '⚡' },
];

const name = (u) => u?.displayName || u?.username || 'your partner';

function ConsentBox({ checked, onChange, id }) {
  return (
    <>
      <ul className="ds-points">{CONSENT_POINTS.map(p => <li key={p}>{p}</li>)}</ul>
      <label className="ds-consent" htmlFor={id}>
        <input id={id} type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
        <span>{CONSENT_LABEL}</span>
      </label>
    </>
  );
}

// ---------------- not connected: create a code / enter a code ----------------
function ConnectPanel({ status, onChanged }) {
  const [consentA, setConsentA] = useState(false);
  const [consentB, setConsentB] = useState(false);
  const [myCode, setMyCode] = useState(null);       // { code, expiresAt } — shown once, only here
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const run = async (fn) => { setBusy(true); setError(''); try { await fn(); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  const create = () => run(async () => { const r = await api.duoCreateCode(true); setMyCode(r); setConsentA(false); onChanged(); });
  const cancel = () => run(async () => { await api.duoCancelCode(); setMyCode(null); onChanged(); });
  const connect = () => run(async () => { await api.duoConnect(typed, true); setTyped(''); setConsentB(false); onChanged(); });
  const copy = async () => { try { await navigator.clipboard.writeText(myCode.code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } };
  const hasHiddenCode = !myCode && status?.code;

  return (
    <>
      <div className="glass-card ds-hero">
        <div className="ds-glyph" aria-hidden="true">🔗</div>
        <h2>DuoSync</h2>
        <p className="ds-sub">Connect with one partner using a one-time code. You both have to agree, you can both see that you are connected, and either of you can disconnect at any time.</p>
      </div>
      {error && <div className="error-banner" role="alert">{error}</div>}
      <div className="ds-grid">
        <div className="glass-card ds-card">
          <h3>1 · Create a code</h3>
          {myCode ? (
            <>
              <div className="ds-code" aria-label="Your DuoSync code">{myCode.code}</div>
              <p className="ds-sub">Give this code to your partner. It works once and expires at {new Date(myCode.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. You will be asked to approve them when they enter it.</p>
              <div className="ds-row">
                <button type="button" className="btn-primary" onClick={copy}>{copied ? 'Copied ✓' : 'Copy code'}</button>
                <button type="button" className="btn-ghost" disabled={busy} onClick={cancel}>Cancel code</button>
              </div>
            </>
          ) : (
            <>
              {hasHiddenCode && <div className="request-banner">You already have an active code. For safety it is only shown when it is created — make a new one to see it again.</div>}
              <ConsentBox id="ds-consent-create" checked={consentA} onChange={setConsentA} />
              <button type="button" className="btn-primary" disabled={!consentA || busy} onClick={create}>{busy ? 'Please wait…' : 'Create my code'}</button>
            </>
          )}
        </div>
        <div className="glass-card ds-card">
          <h3>2 · Enter your partner's code</h3>
          <div className="field"><label htmlFor="ds-code-input">Partner's code</label>
            <input id="ds-code-input" className="ds-code-input" value={typed} onChange={e => setTyped(formatCodeInput(e.target.value))} placeholder="ABCD-EFGH" autoCapitalize="characters" autoCorrect="off" autoComplete="off" spellCheck={false} /></div>
          <ConsentBox id="ds-consent-enter" checked={consentB} onChange={setConsentB} />
          <button type="button" className="btn-primary" disabled={!consentB || !isCompleteCode(typed) || busy} onClick={connect}>{busy ? 'Please wait…' : 'Send connection request'}</button>
          <p className="ds-sub">They still have to approve you before anything is shared.</p>
        </div>
      </div>
    </>
  );
}

// ---------------- waiting for approval ----------------
function PendingPanel({ link, onChanged }) {
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (fn) => { setBusy(true); setError(''); try { await fn(); onChanged(); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  const mine = link.awaiting === 'you';
  return (
    <div className="glass-card ds-card">
      <div className="ds-partner"><Avatar user={link.partner} size={46} />
        <div><div className="ds-partner-name">{name(link.partner)}</div><div className="ds-partner-sub">@{link.partner.username}</div></div></div>
      {error && <div className="error-banner" role="alert">{error}</div>}
      {mine ? (
        <>
          <h3>{name(link.partner)} entered your code</h3>
          <p className="ds-sub">Only approve if you know this person and expected the request. Nothing is shared until you approve.</p>
          <ConsentBox id="ds-consent-accept" checked={consent} onChange={setConsent} />
          <div className="ds-row">
            <button type="button" className="btn-primary" disabled={!consent || busy} onClick={() => run(() => api.duoAccept(true))}>Approve & connect</button>
            <button type="button" className="btn-ghost" disabled={busy} onClick={() => run(() => api.duoDecline())}>Decline</button>
          </div>
        </>
      ) : (
        <>
          <h3>Waiting for {name(link.partner)} to approve</h3>
          <p className="ds-sub">You agreed. Nothing is shared until they agree too. This request expires if they do not answer.</p>
          <div className="ds-row"><button type="button" className="btn-ghost" disabled={busy} onClick={() => run(() => api.duoDisconnect())}>Cancel request</button></div>
        </>
      )}
    </div>
  );
}

// ---------------- activity history ----------------
function MediaPreview({ item }) {
  const [url, setUrl] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true; let made = null;
    api.duoActivityMedia(item.id).then(b => { if (alive) { made = URL.createObjectURL(b); setUrl(made); } }).catch(() => alive && setFailed(true));
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [item.id]);
  if (failed) return <div className="ds-preview">Preview no longer available.</div>;
  if (!url) return <div className="ds-preview"><span className="loading-dot" /> Loading preview…</div>;
  return <div className="ds-media">{item.mediaKind === 'video' ? <video src={url} controls playsInline preload="metadata" /> : <img src={url} alt="Deleted photo preview" />}</div>;
}

function ActivityPanel({ partner }) {
  const [items, setItems] = useState(null);
  const [cursor, setCursor] = useState(null);
  const [error, setError] = useState('');
  const [retention, setRetention] = useState(30);
  const load = useCallback((before) => api.duoActivity(before).then(r => {
    setItems(list => (before ? [...(list || []), ...r.items] : r.items)); setCursor(r.nextCursor); setRetention(r.retentionDays || 30);
  }).catch(e => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const s = connectSocket();
    const add = (it) => setItems(list => (list && list.some(x => x.id === it.id) ? list : [it, ...(list || [])]));
    const del = ({ id }) => setItems(list => (list || []).filter(x => x.id !== id));
    s.on('duosync:activity', add); s.on('duosync:activity-removed', del);
    return () => { s.off('duosync:activity', add); s.off('duosync:activity-removed', del); };
  }, []);
  return (
    <div className="ds-feed">
      <p className="ds-sub">Live activity for both of you. Deleted messages, photos and videos keep a private preview for {retention} days, or until you disconnect.</p>
      {error && <div className="error-banner" role="alert">{error}</div>}
      {items === null && <div className="empty-state"><span className="loading-dot" /> Loading…</div>}
      {items?.length === 0 && <div className="empty-state"><div className="glyph">⚡</div>Nothing yet. Online activity and deleted content will show up here live.</div>}
      {items?.map(it => {
        const d = describeActivity(it, name(partner));
        return (
          <div key={it.id} className="glass-card ds-item">
            <div className="ds-item-ico" aria-hidden="true">{d.icon}</div>
            <div className="ds-item-main">
              <div className="ds-item-title">{d.text}</div>
              <div className="ds-item-time">{timeAgo(it.createdAt)}</div>
              {it.previewText && <div className="ds-preview">{it.previewText}</div>}
              {it.hasMedia && <MediaPreview item={it} />}
            </div>
          </div>
        );
      })}
      {cursor && <button type="button" className="btn-ghost" onClick={() => load(cursor)}>Load older</button>}
    </div>
  );
}

// ---------------- connected: status ----------------
function ActivePanel({ status, onChanged, onOpenView, tab, setTab }) {
  const link = status.link;
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const live = link.partnerLive || {};
  const disconnect = async () => {
    if (!window.confirm(`Disconnect from ${name(link.partner)}? Their access ends immediately and the activity history and deleted-content previews are erased.`)) return;
    setBusy(true); setError('');
    try { await api.duoDisconnect(); onChanged(); } catch (e) { setError(e.message); setBusy(false); }
  };
  const open = async () => { setBusy(true); setError(''); try { await onOpenView(); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  return (
    <>
      <div className="glass-card ds-card">
        <div className="ds-partner"><Avatar user={link.partner} size={50} />
          <div style={{ flex: 1 }}><div className="ds-partner-name">{name(link.partner)}</div>
            <div className="ds-partner-sub">@{link.partner.username} · connected {timeAgo(link.activatedAt)}</div></div></div>
        <div className="ds-badges" aria-label="Consent">
          <span className={`ds-badge ${link.youConsented ? 'ok' : 'wait'}`}>{link.youConsented ? '✓ You agreed' : 'You have not agreed'}</span>
          <span className={`ds-badge ${link.partnerConsented ? 'ok' : 'wait'}`}>{link.partnerConsented ? `✓ ${name(link.partner)} agreed` : `${name(link.partner)} has not agreed`}</span>
        </div>
        <div aria-live="polite"><span className={`ds-dot ${live.online ? 'on' : ''}`} aria-hidden="true" />{live.online ? `${name(link.partner)} is online now` : `${name(link.partner)} is offline${live.lastChangeAt ? ` · last change ${timeAgo(live.lastChangeAt)}` : ''}`}</div>
        {link.partnerViewingYou && <div className="ds-watching" role="status">👁 {name(link.partner)} is viewing your account right now. Your chats are visible to them, view-only.</div>}
        {error && <div className="error-banner" role="alert">{error}</div>}
        <div className="ds-row">
          <button type="button" className="btn-primary" disabled={busy} onClick={open}>Open {name(link.partner)}'s account</button>
          <button type="button" className="btn-ghost ds-danger" disabled={busy} onClick={disconnect}>Disconnect</button>
        </div>
      </div>
      <div className="ds-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'status'} className={tab === 'status' ? 'active' : ''} onClick={() => setTab('status')}>What is shared</button>
        <button type="button" role="tab" aria-selected={tab === 'activity'} className={tab === 'activity' ? 'active' : ''} onClick={() => setTab('activity')}>⚡ Activity</button>
      </div>
      {tab === 'status' ? (
        <div className="glass-card ds-card"><ul className="ds-points">{CONSENT_POINTS.map(p => <li key={p}>{p}</li>)}</ul></div>
      ) : <ActivityPanel partner={link.partner} />}
    </>
  );
}

// ---------------- the partner's account (view session) ----------------
function ViewShell({ session, partner, onExit, onLayout }) {
  const auth = useContext(AuthContext);
  const [user, setUser] = useState(session.user);
  const [tab, setTab] = useState('home');
  const [profileUsername, setProfileUsername] = useState(null);
  const [msgStart, setMsgStart] = useState(null);
  const [reelId, setReelId] = useState(null);
  useEffect(() => { onLayout?.(tab === 'messages'); return () => onLayout?.(false); }, [tab, onLayout]);
  // Everything inside acts as the partner's account (chats are view-only; the server enforces it).
  const ctx = useMemo(() => (auth ? { ...auth, user, setUser: (u) => setUser(prev => (typeof u === 'function' ? u(prev) : u)), logout: async () => onExit(), clearSession: onExit } : auth), [auth, user, onExit]);
  const openProfile = (u) => { setProfileUsername(u || user.username); setTab('profile'); };
  return (
    <AuthContext.Provider value={ctx}>
      <div className={`ds-wrap ${tab === 'messages' ? 'ds-fill' : ''}`}>
        <div className="ds-banner" role="status">
          <div><b>👁 Viewing {name(user)}'s account</b><small>Full access except messaging — chats are live but view-only.</small></div>
          <button type="button" className="btn-ghost" onClick={onExit}>Exit view</button>
        </div>
        <div className="ds-tabs" role="tablist">
          {VIEW_TABS.map(t => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'active' : ''}
              onClick={() => { setTab(t.key); if (t.key === 'profile') setProfileUsername(user.username); }}>{t.icon} {t.label}</button>
          ))}
        </div>
        <div className={tab === 'messages' ? 'ds-body-fill' : ''}>
          {tab === 'home' && <Feed onOpenProfile={openProfile} />}
          {tab === 'search' && <Search onOpenProfile={openProfile} onOpenReel={(id) => { setReelId(id); setTab('reels'); }} />}
          {tab === 'reels' && <Reels startReelId={reelId} onConsumeStart={() => setReelId(null)} />}
          {tab === 'messages' && <Messages startWithUsername={msgStart} onConsumeStart={() => setMsgStart(null)} onOpenReel={(id) => { setReelId(id); setTab('reels'); }} />}
          {tab === 'alerts' && <Notifications onOpenProfile={openProfile} />}
          {tab === 'profile' && <Profile username={profileUsername || user.username} onOpenMessage={(u) => { setMsgStart(u); setTab('messages'); }} onOpenProfile={openProfile} />}
          {tab === 'activity' && <ActivityPanel partner={partner} />}
        </div>
      </div>
    </AuthContext.Provider>
  );
}

// ---------------- page ----------------
export default function DuoSync({ onLayout }) {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [session, setSession] = useState(null);   // { token, user, expiresInSeconds } while a partner's account is open
  const [tab, setTab] = useState('status');
  const sessionRef = useRef(null);
  sessionRef.current = session;

  const refresh = useCallback(() => api.duoStatus().then(setStatus).catch(e => setError(e.message)), []);
  useEffect(() => { refresh(); }, [refresh]);

  const exitView = useCallback((message) => {
    if (inDuoSync()) { setDuoSyncSession(null); reconnectSocket(); window.dispatchEvent(new Event('chex:refresh-counts')); }
    setSession(null); onLayout?.(false);
    if (typeof message === 'string') setError(message);
    refresh();
  }, [refresh, onLayout]);

  const openView = useCallback(async () => {
    const s = await api.duoSession();
    setDuoSyncSession(s.token);
    reconnectSocket();            // the realtime link now belongs to the partner's account (live, read-only)
    setSession(s);
  }, []);

  // Leaving the page always closes the view; so does expiry or the partner disconnecting.
  useEffect(() => () => { if (inDuoSync()) { setDuoSyncSession(null); reconnectSocket(); window.dispatchEvent(new Event('chex:refresh-counts')); } }, []);
  useEffect(() => {
    const ended = () => exitView('The view ended (it expired, or the connection was disconnected).');
    window.addEventListener('chex:duosync-expired', ended);
    return () => window.removeEventListener('chex:duosync-expired', ended);
  }, [exitView]);
  useEffect(() => {
    if (!session) return undefined;
    const t = setTimeout(() => exitView('The view timed out. Open it again to continue.'), Math.max(5, (session.expiresInSeconds || 3600) - 10) * 1000);
    return () => clearTimeout(t);
  }, [session, exitView]);

  // Live: connection changes, partner presence, "viewing you".
  useEffect(() => {
    const s = connectSocket();
    const onStatus = (p) => { if (sessionRef.current && p?.change === 'disconnected') exitView('The connection was disconnected.'); else refresh(); };
    const onPresence = (p) => setStatus(st => (st?.link?.partner?.id === p.userId ? { ...st, link: { ...st.link, partnerLive: { online: p.online, lastChangeAt: p.at } } } : st));
    const onViewing = (p) => setStatus(st => (st?.link ? { ...st, link: { ...st.link, partnerViewingYou: !!p.viewing } } : st));
    s.on('duosync:status', onStatus); s.on('duosync:presence', onPresence); s.on('duosync:viewing', onViewing);
    return () => { s.off('duosync:status', onStatus); s.off('duosync:presence', onPresence); s.off('duosync:viewing', onViewing); };
  }, [refresh, exitView, session]);

  if (session) return <ViewShell session={session} partner={status?.link?.partner || session.user} onExit={() => exitView()} onLayout={onLayout} />;
  if (!status) return <div className="empty-state">{error ? <div className="error-banner" role="alert">{error}</div> : <><span className="loading-dot" /> Loading…</>}</div>;
  const link = status.link;
  return (
    <div className="ds-wrap">
      {error && <div className="error-banner" role="alert">{error}</div>}
      {!link && <ConnectPanel status={status} onChanged={refresh} />}
      {link?.status === 'pending' && <PendingPanel link={link} onChanged={refresh} />}
      {link?.status === 'active' && <ActivePanel status={status} onChanged={refresh} onOpenView={openView} tab={tab} setTab={setTab} />}
    </div>
  );
}
