import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import { getStoredTheme, applyTheme } from '../theme.js';
import { get3D, set3D } from '../ui3d.js';
import { compactEnabled, setCompact } from '../compact.js';
import Emoji3D from '../components/Emoji3D.jsx';
import { circleAskEnabled, setCircleAsk, loadPrefs, clearPrefs } from '../circleAsk/settings.js';
import SmartGestures from '../gestures/SmartGestures.jsx';
import OrbitSettings from '../orbit/OrbitSettings.jsx';
import OwlSettings from '../owl/OwlSettings.jsx';
import PerfSettings from '../perf/PerfSettings.jsx';
import { getEmojiFx, setEmojiFx, splitEmojis, burstEmoji, DEFAULT_EMOJIS, EMOJI_PALETTE, MAX_EMOJIS } from '../emojiFx.js';
import PermissionsPanel from '../components/PermissionsPanel.jsx';
import SafetyLists from '../components/SafetyLists.jsx';
import { StoriesTab, ReelsTab, CallsTab } from '../components/HistoryPanel.jsx';
import HighlightsRow from '../components/HighlightsRow.jsx';

import { PROFILE_FRAMES } from '../profileFrames.js';
import Avatar from '../components/Avatar.jsx';
import { PREMIUM_THEMES, getPremiumId, applyPremium, clearPremium, getMotion, setMotion } from '../premiumThemes.js';

function Appearance({ onOpenCoins, section = 'themes' }) {
  const { user, setUser } = useAuth();
  const [frameBusy, setFrameBusy] = useState(false);
  const [premium, setPremium] = useState(getPremiumId());
  const [motion, setMotionState] = useState(getMotion());
  const [theme, setThemeState] = useState(getStoredTheme());
  const [look3d, setLook3d] = useState(get3D());
  const [compact, setCompactState] = useState(compactEnabled());
  const [wallet, setWallet] = useState(null);
  useEffect(() => { api.coins().then(setWallet).catch(() => {}); }, []);
  // Every premium theme and every frame is unlocked on its own (1,000 / 2,000 coins each).
  const ownsTheme = (id) => !!wallet?.unlocked?.includes(`theme:${id}`);
  const ownsFrame = (id) => !!wallet?.unlocked?.includes(`frame:${id}`);
  const themeCount = PREMIUM_THEMES.filter(t => ownsTheme(t.id)).length;
  const frameCount = PROFILE_FRAMES.filter(f => ownsFrame(f.id)).length;
  const themePrice = wallet?.prices?.theme ?? 1000, framePrice = wallet?.prices?.frame ?? 2000;
  const currentFrame = wallet?.frame ?? user?.frame ?? null;
  const pickFrame = async (id) => {
    if (id !== null && !ownsFrame(id)) { onOpenCoins(); return; }
    setFrameBusy(true);
    try {
      const w = await api.setProfileFrame(id);
      setWallet(w);
      if (user) setUser({ ...user, frame: w.frame });
    } catch { /* keep the old frame */ }
    finally { setFrameBusy(false); }
  };

  const pickMode = (t) => { setPremium(''); setThemeState(applyTheme(t, true)); };
  const pickPremium = (id) => {
    if (!ownsTheme(id)) { onOpenCoins(); return; }
    applyPremium(id); setPremium(id); setThemeState(getStoredTheme());
  };
  const leavePremium = () => { setThemeState(applyTheme(getStoredTheme(), true)); setPremium(''); };

  return (
    <div className="glass-card" style={{ padding: 20, marginBottom: 20 }}>
      {section === 'themes' && <p style={{ fontSize: 13, color: 'var(--text-mid)', marginBottom: 14 }}>Choose Light or Dark, or unlock the premium animated themes with CHEX coins. Changes apply instantly and are saved on this device.</p>}
      {section === 'frames' && <p style={{ fontSize: 13, color: 'var(--text-mid)', marginBottom: 14 }}>Animated frames around your profile picture. Unlock each one with CHEX coins.</p>}

      {section === 'themes' && <div style={{ display: 'flex', gap: 10, marginBottom: 16 }}>
        <button className="btn-ghost" style={{ width: 'auto', padding: '9px 18px', background: theme === 'dark' ? 'var(--violet)' : undefined, borderColor: theme === 'dark' ? 'var(--violet)' : undefined, color: theme === 'dark' ? '#fff' : undefined }} onClick={() => pickMode('dark')}>🌙 Dark</button>
        <button className="btn-ghost" style={{ width: 'auto', padding: '9px 18px', background: theme === 'light' ? 'var(--violet)' : undefined, borderColor: theme === 'light' ? 'var(--violet)' : undefined, color: theme === 'light' ? '#fff' : undefined }} onClick={() => pickMode('light')}>☀️ Light</button>
      </div>}

{section === 'themes' && (<>
      <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
        ✨ Premium themes <span style={{ color: 'var(--text-mid)', fontWeight: 600 }}>· animated · {themeCount} of {PREMIUM_THEMES.length} unlocked</span>
      </div>
      {wallet && themeCount < PREMIUM_THEMES.length && (
        <div className="coin-lockbar">
          <span>🔒 Each premium theme costs <b>{themePrice.toLocaleString()}</b> CHEX coins — unlock just the ones you like. You have <b>{wallet.unlimited ? '∞' : wallet.balance.toLocaleString()}</b>.</span>
          <button className="btn-primary" style={{ width: 'auto', padding: '8px 16px' }} onClick={onOpenCoins}>🪙 Open CHEX Coins store</button>
        </div>
      )}
      <div className="pt-grid">
        {PREMIUM_THEMES.map(t => (
          <button key={t.id} className={`pt-card${premium === t.id ? ' on' : ''}${ownsTheme(t.id) ? '' : ' locked'}`} aria-pressed={premium === t.id}
            aria-label={ownsTheme(t.id) ? t.name : `${t.name} (locked — ${themePrice.toLocaleString()} coins in the CHEX Coins store)`} onClick={() => pickPremium(t.id)}
            style={{ '--a': t.a, '--b': t.b, '--c': t.c, '--bgA': t.bgA, '--bgB': t.bgB }}>
            <div className="pt-prev"><i className="p1" /><i className="p2" /><i className="ring" /><i className="pill" />{!ownsTheme(t.id) && <span className="pt-lock">🔒</span>}</div>
            <div className="pt-name"><b>{t.name}</b><span>{ownsTheme(t.id) ? t.tag : `🪙 ${themePrice.toLocaleString()}`}</span></div>
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 18 }}>
        <button className={`btn-ghost${motion ? ' sel' : ''}`} style={{ width: 'auto', padding: '9px 18px' }} role="switch" aria-checked={motion} onClick={() => setMotionState(setMotion(!motion))}>{motion ? '🎬 Animations on' : '⏸ Animations off'}</button>
        {premium && <button className="btn-ghost" style={{ width: 'auto', padding: '9px 18px' }} onClick={leavePremium}>Leave premium theme</button>}
      </div>

      </>)}
      {section === 'frames' && (<>
      <div style={{ fontSize: 13, fontWeight: 700, margin: '4px 0 8px' }}>
        🖼️ Premium profile frames <span style={{ color: 'var(--text-mid)', fontWeight: 600 }}>· animated · {frameCount} of {PROFILE_FRAMES.length} unlocked</span>
      </div>
      {wallet && frameCount < PROFILE_FRAMES.length && (
        <div className="coin-lockbar">
          <span>🔒 Each animated profile frame costs <b>{framePrice.toLocaleString()}</b> CHEX coins — unlock just the ones you like. You have <b>{wallet.unlimited ? '∞' : wallet.balance.toLocaleString()}</b>.</span>
          <button className="btn-primary" style={{ width: 'auto', padding: '8px 16px' }} onClick={onOpenCoins}>🪙 Open CHEX Coins store</button>
        </div>
      )}
      <div className="pf-grid">
        {PROFILE_FRAMES.map(f => (
          <button key={f.id} className={`pf-card${currentFrame === f.id ? ' on' : ''}${ownsFrame(f.id) ? '' : ' locked'}`} aria-pressed={currentFrame === f.id} disabled={frameBusy}
            aria-label={ownsFrame(f.id) ? f.name : `${f.name} (locked — ${framePrice.toLocaleString()} coins in the CHEX Coins store)`} onClick={() => pickFrame(f.id)}>
            {!ownsFrame(f.id) && <span className="pf-lock">🔒</span>}
            <span className="pf-sample-wrap"><Avatar user={user ? { ...user, frame: f.id } : null} name={user?.displayName} size={44} showPresence={false} /></span>
            <span className="pf-name"><b>{f.name}</b><span>{ownsFrame(f.id) ? f.tag : `🪙 ${framePrice.toLocaleString()}`}</span></span>
          </button>
        ))}
      </div>
      {currentFrame && <div style={{ marginBottom: 18 }}><button className="btn-ghost" style={{ width: 'auto', padding: '9px 18px' }} disabled={frameBusy} onClick={() => pickFrame(null)}>Remove my frame</button></div>}

      </>)}
      {section === 'layout' && (<>
      <div style={{ fontSize: 13.5, fontWeight: 700, margin: '18px 0 8px' }}>Navigation &amp; buttons</div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
        <button className={`btn-ghost${look3d ? ' sel' : ''}`} style={{ width: 'auto', padding: '9px 18px' }} aria-pressed={look3d} onClick={() => setLook3d(set3D(true))}>🧊 3D</button>
        <button className={`btn-ghost${!look3d ? ' sel' : ''}`} style={{ width: 'auto', padding: '9px 18px' }} aria-pressed={!look3d} onClick={() => setLook3d(set3D(false))}>▭ Flat</button>
      </div>
      <p style={{ fontSize: 12.5, color: 'var(--text-mid)', margin: 0 }}>3D gives the menu and buttons depth, tilt and a press-down effect. Flat is the simple classic look.</p>

      <div style={{ fontSize: 13.5, fontWeight: 700, margin: '18px 0 8px' }}>Compact</div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
        <button className={`btn-ghost${compact ? ' sel' : ''}`} style={{ width: 'auto', padding: '9px 18px' }} aria-pressed={compact} onClick={() => setCompactState(setCompact(true))}>⚡ Compact</button>
        <button className={`btn-ghost${!compact ? ' sel' : ''}`} style={{ width: 'auto', padding: '9px 18px' }} aria-pressed={!compact} onClick={() => setCompactState(setCompact(false))}>☰ Full</button>
      </div>
      <p style={{ fontSize: 12.5, color: 'var(--text-mid)', margin: 0 }}>Compact shows icons instead of button words (hold one to see its name), one-line notes you can tap to open, and a menu bar that hides while you scroll.</p>
      </>)}
    </div>
  );
}

function CircleAskCard() {
  const [on, setOn] = useState(circleAskEnabled());
  const [saved, setSaved] = useState(loadPrefs().remember);
  const toggle = () => setOn(setCircleAsk(!on));
  const forget = () => { clearPrefs(); setSaved(false); };
  return (
    <div className="glass-card" style={{ padding: 20, marginBottom: 20 }} data-testid="circle-ask-card">
      <h3 style={{ margin: '0 0 4px', fontFamily: 'var(--font-display)', fontSize: 16 }}>⭕ Circle to Ask</h3>
      <p style={{ fontSize: 12.5, color: 'var(--text-mid)', margin: '0 0 8px' }}>Press and hold on an empty part of any page (or tap ⭕ on the Codex bar), circle something, and ask Codex what it is, how it works or what to do next. It is <b>off by default</b>.</p>
      <ul style={{ fontSize: 12.5, color: 'var(--text-mid)', margin: '0 0 12px', paddingLeft: 18 }}>
        <li>Only the circled area is captured, and only after you say yes.</li>
        <li>You see a preview first; nothing is sent until you tap Send.</li>
        <li>Passwords, card details and private messages are blacked out. DuoSync is never shared.</li>
        <li>The picture is kept in memory only and deleted when you close the panel.</li>
      </ul>
      <button type="button" role="switch" aria-checked={on} className={`btn-ghost${on ? ' sel' : ''}`} style={{ width: 'auto', padding: '9px 18px' }} onClick={toggle}>{on ? '✓ Circle to Ask is ON' : 'Circle to Ask is OFF'}</button>
      {saved && <button type="button" className="btn-ghost" style={{ width: 'auto', padding: '9px 18px', marginLeft: 8 }} onClick={forget}>Forget my saved language</button>}
    </div>
  );
}

function EmojiEffects() {
  const [fx, setFx] = useState(getEmojiFx());
  const [custom, setCustom] = useState('');
  const save = (patch) => setFx(setEmojiFx(patch));
  const full = fx.emojis.length >= MAX_EMOJIS;
  const toggleEmoji = (e) => {
    if (fx.emojis.includes(e)) { if (fx.emojis.length > 1) save({ emojis: fx.emojis.filter((x) => x !== e) }); }
    else if (!full) save({ emojis: [...fx.emojis, e] });
  };
  const addCustom = (ev) => {
    ev.preventDefault();
    const add = splitEmojis(custom).filter((e) => !fx.emojis.includes(e));
    if (add.length) save({ emojis: [...fx.emojis, ...add].slice(0, MAX_EMOJIS) });
    setCustom('');
  };
  const sw = (on, label, onClick) => (
    <button type="button" role="switch" aria-checked={on} className={`btn-ghost${on ? ' sel' : ''}`} style={{ width: 'auto', padding: '9px 18px' }} onClick={onClick}>{on ? '✓ ' : ''}{label}</button>
  );
  return (
    <div className="glass-card" style={{ padding: 20, marginBottom: 20 }}>
      <h3 style={{ margin: '0 0 4px', fontFamily: 'var(--font-display)', fontSize: 16 }}>✨ Emoji effects</h3>
      <p style={{ fontSize: 12.5, color: 'var(--text-mid)', margin: '0 0 12px' }}>Glossy 3D emoji fall from the top and float up the screen when a new notification arrives. <b>The emoji are yours to customize</b> — pick from the list or type any emoji you like.</p>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        {sw(fx.onNotify, 'Show on new notifications', () => save({ onNotify: !fx.onNotify }))}
        {sw(fx.ambient, 'Floating in the background', () => save({ ambient: !fx.ambient }))}
      </div>

      <div style={{ fontSize: 13.5, fontWeight: 700, margin: '4px 0 8px' }}>Animation style</div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        {[['falling', '⬇️ Falling'], ['floating', '⬆️ Floating'], ['both', '🌀 Both']].map(([id, label]) => (
          <button key={id} type="button" className={`btn-ghost${fx.style === id ? ' sel' : ''}`} style={{ width: 'auto', padding: '9px 18px' }} aria-pressed={fx.style === id} onClick={() => save({ style: id })}>{label}</button>
        ))}
      </div>

      <div style={{ fontSize: 13.5, fontWeight: 700, margin: '4px 0 2px' }}>My emoji ({fx.emojis.length}/{MAX_EMOJIS})</div>
      <div className="ef-chips">
        {fx.emojis.map((e) => (
          <span key={e} className="ef-chip"><Emoji3D char={e} size={28} /><button type="button" aria-label={`Remove ${e}`} disabled={fx.emojis.length <= 1} onClick={() => toggleEmoji(e)}>✕</button></span>
        ))}
      </div>
      <div className="ef-palette" role="group" aria-label="Pick emoji">
        {EMOJI_PALETTE.map((e) => (
          <button key={e} type="button" className={`ef-pick${fx.emojis.includes(e) ? ' on' : ''}`} aria-pressed={fx.emojis.includes(e)} disabled={!fx.emojis.includes(e) && full} onClick={() => toggleEmoji(e)}><Emoji3D char={e} size={28} /></button>
        ))}
      </div>
      <form onSubmit={addCustom} style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Type or paste your own emoji" aria-label="Add your own emoji" disabled={full}
          style={{ flex: 1, minWidth: 0, background: 'rgba(255,255,255,0.04)', border: '1px solid var(--border-soft)', borderRadius: 10, padding: '9px 12px', color: 'var(--text-hi)', outline: 'none', fontSize: 15 }} />
        <button className="btn-ghost" type="submit" disabled={full || !custom.trim()}>Add</button>
      </form>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button type="button" className="btn-primary" style={{ width: 'auto', padding: '9px 18px' }} onClick={() => burstEmoji({ force: true })}>▶ Preview</button>
        <button type="button" className="btn-ghost" onClick={() => save({ emojis: DEFAULT_EMOJIS })}>Reset emoji</button>
      </div>
    </div>
  );
}

function PostingStreak() {
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { api.coins().then(w => setSt(w.streak)).catch(e => setError(e.message)); }, []);
  const start = async () => {
    setBusy(true); setError('');
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      setSt((await api.startStreak(tz)).streak);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const active = st?.status === 'active';
  return (
    <div className="glass-card" style={{ padding: 20, marginBottom: 20 }}>
      <div style={{ fontFamily: 'var(--font-display)', fontSize: 16, marginBottom: 4 }}>🔥 {st?.goal || 30}-day posting streak</div>
      <p style={{ fontSize: 13, color: 'var(--text-mid)', margin: '0 0 12px' }}>
        Share a post or a reel every day for {st?.goal || 30} days in a row and earn <b>{st?.reward || 100} CHEX coins</b>. Miss a single day and the streak ends — start again from Day 1. Repeated or copied posts and reels don’t count.
      </p>
      {error && <div className="error-banner" style={{ marginBottom: 10 }}>{error}</div>}
      {!st && !error && <div style={{ fontSize: 13 }}>Loading…</div>}

      {st && active && (
        <>
          <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 8 }}>Day {Math.min(st.dayNumber, st.goal)} of {st.goal} · {st.done} done</div>
          <div className="streak-dots" role="img" aria-label={`${st.done} of ${st.goal} days done`}>
            {st.marks.map((m, i) => <span key={i} className={`streak-dot ${m}`}>{i + 1}</span>)}
          </div>
          <div style={{ fontSize: 13, fontWeight: 700, marginTop: 10 }}>
            {st.todayDone ? '✓ Today is done — see you tomorrow!' : '⏳ Share a post or a reel before the day ends to keep your streak.'}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-mid)', marginTop: 4 }}>Started {st.startDay} · days follow your device time zone ({st.tz})</div>
        </>
      )}

      {st && !active && (
        <>
          {st.status === 'broken' && <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>💔 Your streak ended — you missed {st.brokenOn} (best: {st.best} {st.best === 1 ? 'day' : 'days'}). Start again from Day 1.</div>}
          {st.status === 'completed' && <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>🎉 You finished a {st.goal}-day streak and earned {st.reward} coins! Completed {st.completedRuns}×. Want another round?</div>}
          <button className="btn-primary" style={{ width: 'auto', padding: '10px 22px' }} disabled={busy} onClick={start}>
            {busy ? 'Starting…' : st.status === 'idle' ? '▶ Start streak' : '▶ Start again'}
          </button>
          <div style={{ fontSize: 12, color: 'var(--text-mid)', marginTop: 8 }}>Today becomes Day 1. A post or reel you already shared today counts.</div>
        </>
      )}
    </div>
  );
}

function OnlineStatus() {
  const { user, setUser } = useAuth();
  const [on, setOn] = useState(user.showOnline !== false);
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    setBusy(true);
    try {
      const res = await api.setShowOnline(!on);
      setOn(res.showOnline);
      setUser(u => ({ ...u, showOnline: res.showOnline }));
    } catch { /* keep the old value */ }
    setBusy(false);
  };
  return (
    <div className="glass-card" style={{ padding: 20, marginBottom: 20 }}>
      <div style={{ fontFamily: 'var(--font-display)', fontSize: 16, marginBottom: 4 }}>Online status</div>
      <p style={{ fontSize: 13, color: 'var(--text-mid)', marginBottom: 12 }}>Show a green dot on your picture while you are using CHEX. Turn it off to appear offline to everyone.</p>
      <button className={`btn-ghost${on ? ' sel' : ''}`} style={{ width: 'auto', padding: '9px 18px' }} role="switch" aria-checked={on} disabled={busy} onClick={toggle}>
        <span className="online-pip" style={{ opacity: on ? 1 : 0.3 }} /> {on ? 'Showing when I’m online' : 'Hidden — I appear offline'}
      </button>
    </div>
  );
}

function AccountPrivacy() {
  const { user, setUser } = useAuth();
  const [isPrivate, setIsPrivate] = useState(!!user.isPrivate);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const choose = async (next) => {
    if (next === isPrivate || busy) return;
    setBusy(true); setError('');
    try {
      const res = await api.setPrivacy(next);
      setIsPrivate(res.isPrivate);
      setUser(u => ({ ...u, isPrivate: res.isPrivate }));
    } catch (err) { setError(err.message); }
    setBusy(false);
  };
  return (
    <div className="glass-card" style={{ padding: 20, marginBottom: 20 }}>
      <div style={{ fontFamily: 'var(--font-display)', fontSize: 16, marginBottom: 4 }}>Account privacy</div>
      <p style={{ fontSize: 13, color: 'var(--text-mid)', marginBottom: 12 }}>
        {isPrivate
          ? 'Private: only the people you follow can see your followers and following lists.'
          : 'Public: everyone can see your followers and following lists.'}
      </p>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }} role="radiogroup" aria-label="Account privacy">
        <button className={`btn-ghost${!isPrivate ? ' sel' : ''}`} style={{ width: 'auto', padding: '9px 18px' }} role="radio" aria-checked={!isPrivate} disabled={busy} onClick={() => choose(false)}>🌍 Public account</button>
        <button className={`btn-ghost${isPrivate ? ' sel' : ''}`} style={{ width: 'auto', padding: '9px 18px' }} role="radio" aria-checked={isPrivate} disabled={busy} onClick={() => choose(true)}>🔒 Private account</button>
      </div>
      {error && <div className="error-banner" style={{ marginTop: 10 }}>{error}</div>}
    </div>
  );
}

function BioAI() {
  const { user, setUser } = useAuth();
  const [bio, setBio] = useState(user.bio || '');
  const [suggestion, setSuggestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [targetLanguage, setTargetLanguage] = useState('Spanish');

  const run = async (action) => {
    setBusy(true);
    setError('');
    setSuggestion('');
    try {
      const res = await api.bioAI(action, bio, targetLanguage);
      setSuggestion(res.suggestion);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const acceptSuggestion = async () => {
    const res = await api.updateMe({ bio: suggestion });
    setUser(u => ({ ...u, bio: res.user.bio }));
    setBio(suggestion);
    setSuggestion('');
  };

  const saveBio = async () => {
    const res = await api.updateMe({ bio });
    setUser(u => ({ ...u, bio: res.user.bio }));
  };

  return (
    <div className="glass-card" style={{ padding: 20, marginBottom: 20 }}>
      <div style={{ fontFamily: 'var(--font-display)', fontSize: 16, marginBottom: 4 }}>Bio</div>
      <p style={{ fontSize: 13, color: 'var(--text-mid)', marginBottom: 10 }}>
        Codex can help write it — needs an ANTHROPIC_API_KEY configured on the server.
      </p>
      <textarea value={bio} onChange={e => setBio(e.target.value)} maxLength={300}
        style={{ width: '100%', minHeight: 70, background: 'rgba(255,255,255,0.04)', border: '1px solid var(--border-soft)', borderRadius: 10, padding: 10, color: 'var(--text-hi)', outline: 'none', fontSize: 14, marginBottom: 10, resize: 'vertical' }} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <button className="btn-ghost" disabled={busy} onClick={() => run('write')}>✦ Write</button>
        <button className="btn-ghost" disabled={busy} onClick={() => run('improve')}>✦ Improve</button>
        <button className="btn-ghost" disabled={busy} onClick={() => run('professional')}>✦ Professional</button>
        <button className="btn-ghost" disabled={busy} onClick={() => run('shorter')}>✦ Shorter</button>
        <select value={targetLanguage} onChange={e => setTargetLanguage(e.target.value)} style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid var(--border-soft)', borderRadius: 8, color: 'var(--text-hi)', fontSize: 12.5 }}>
          {['Spanish', 'French', 'Hindi', 'Tamil', 'Japanese', 'Arabic'].map(l => <option key={l}>{l}</option>)}
        </select>
        <button className="btn-ghost" disabled={busy} onClick={() => run('translate')}>✦ Translate</button>
      </div>
      {busy && <div style={{ fontSize: 13, color: 'var(--text-mid)' }}><span className="loading-dot" /> Thinking…</div>}
      {error && <div className="error-banner">{error}</div>}
      {suggestion && (
        <div className="request-banner" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div>{suggestion}</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn-ghost" onClick={acceptSuggestion}>Use this</button>
            <button className="btn-ghost" onClick={() => setSuggestion('')}>Dismiss</button>
          </div>
        </div>
      )}
      <button className="btn-primary" style={{ width: 'auto', padding: '8px 18px', marginTop: 10 }} onClick={saveBio}>Save bio</button>
    </div>
  );
}

function Card({ children, testid }) {
  return <div className="glass-card" style={{ padding: 20, marginBottom: 20 }} data-testid={testid}>{children}</div>;
}
const H = ({ children }) => <div style={{ fontFamily: 'var(--font-display)', fontSize: 16, marginBottom: 4 }}>{children}</div>;
const P = ({ children }) => <p style={{ fontSize: 13, color: 'var(--text-mid)', marginBottom: 14 }}>{children}</p>;

function TwoFactor({ setStatus, setError }) {
  const [setup, setSetup] = useState(null);
  const [totpCode, setTotpCode] = useState('');
  const [password, setPassword] = useState('');
  const start = async () => { setError(''); try { setSetup(await api.setup2FA()); } catch (err) { setError(err.message); } };
  const enable = async (e) => {
    e.preventDefault(); setError('');
    try { await api.enable2FA(totpCode.trim()); setStatus('Two-factor authentication is now enabled.'); setSetup(null); setTotpCode(''); }
    catch (err) { setError(err.message); }
  };
  const disable = async () => {
    setError('');
    try { await api.disable2FA(password); setStatus('Two-factor authentication disabled.'); setPassword(''); }
    catch (err) { setError(err.message); }
  };
  return (
    <Card>
      <H>Two-Factor Authentication</H>
      <P>Adds a 6-digit authenticator code (TOTP) to login, on top of your password.</P>
      {!setup && (
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn-primary" style={{ width: 'auto', padding: '9px 18px' }} onClick={start}>Set up 2FA</button>
          <button className="btn-ghost" onClick={disable}>Disable 2FA</button>
        </div>
      )}
      {setup && (
        <form onSubmit={enable}>
          <p style={{ fontSize: 12.5, color: 'var(--text-mid)', wordBreak: 'break-all', marginBottom: 10 }}>
            Add this secret to any authenticator app (Google Authenticator, Authy, etc.): <b>{setup.secret}</b>
          </p>
          <div className="field"><label>Enter the 6-digit code it shows</label>
            <input value={totpCode} onChange={e => setTotpCode(e.target.value)} maxLength={6} inputMode="numeric" required /></div>
          <button className="btn-primary" style={{ width: 'auto', padding: '9px 18px' }} type="submit">Confirm &amp; enable</button>
        </form>
      )}
      {!setup && (
        <div className="field" style={{ marginTop: 14 }}><label>Password (to disable 2FA)</label>
          <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Only needed to disable" /></div>
      )}
    </Card>
  );
}

function Deactivate({ setError }) {
  const { clearSession } = useAuth();
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState('');
  // TEMPORARY: logging in again with the same username + password brings the account back.
  const submit = async (e) => {
    e.preventDefault(); setError('');
    try { await api.deactivateAccount(pw); clearSession(); } catch (err) { setError(err.message); }
  };
  return (
    <Card>
      <H>Deactivate account (temporary)</H>
      <P>Hides your profile and content. Nothing is deleted. Log in again with the same username and password to open the same account.</P>
      {!open ? <button className="btn-ghost" type="button" onClick={() => setOpen(true)}>Deactivate my account…</button> : (
        <form onSubmit={submit} autoComplete="off">
          <div className="field"><label>Confirm your password</label>
            <input type="password" name="deactivate-password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} required /></div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn-ghost" type="submit">Deactivate</button>
            <button className="btn-ghost" type="button" onClick={() => { setOpen(false); setPw(''); }}>Cancel</button>
          </div>
        </form>
      )}
    </Card>
  );
}

function DeleteAccount({ setError }) {
  const { clearSession } = useAuth();
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  // PERMANENT: runs only after the password AND the word DELETE are typed and the button is pressed.
  const submit = async (e) => {
    e.preventDefault(); setError('');
    if (confirm.trim().toUpperCase() !== 'DELETE') { setError('Type DELETE to confirm.'); return; }
    if (!window.confirm('Permanently delete your account and all its data? This cannot be undone.')) return;
    try { await api.deleteAccount(pw, confirm.trim()); clearSession(); } catch (err) { setError(err.message); }
  };
  const danger = { color: 'var(--pink-ink)', borderColor: 'rgba(255,92,147,0.35)' };
  return (
    <Card>
      <div style={{ fontFamily: 'var(--font-display)', fontSize: 16, marginBottom: 4, color: 'var(--pink-ink)' }}>Delete account (permanent)</div>
      <P>Permanently deletes your account, posts, reels, stories and messages right away. This cannot be undone. Your account is never deleted unless you complete this form.</P>
      {!open ? <button className="btn-ghost" type="button" style={danger} onClick={() => setOpen(true)}>Delete my account…</button> : (
        <form onSubmit={submit} autoComplete="off">
          <div className="field"><label>Confirm your password</label>
            <input type="password" name="delete-password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} required /></div>
          <div className="field"><label>Type DELETE to confirm</label>
            <input name="delete-confirm" autoComplete="off" value={confirm} onChange={e => setConfirm(e.target.value)} required /></div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn-ghost" style={danger} type="submit">Delete permanently</button>
            <button className="btn-ghost" type="button" onClick={() => { setOpen(false); setPw(''); setConfirm(''); }}>Cancel</button>
          </div>
        </form>
      )}
    </Card>
  );
}

// One entry per page. The hub shows only the icon + name; each opens its own full page.
const GROUPS = [
  { title: 'Content', items: [
    { id: 'stories', icon: '📖', name: 'Stories' },
    { id: 'highlights', icon: '★', name: 'Story highlights' },
    { id: 'reels', icon: '🎬', name: 'Reels' },
    { id: 'calls', icon: '📞', name: 'Calls' },
    { id: 'streak', icon: '🔥', name: 'Posting streak' },
    { id: 'stickies', icon: '📌', name: 'Sticky notes' },
  ] },
  { title: 'Look & feel', items: [
    { id: 'themes', icon: '🎨', name: 'Themes' },
    { id: 'frames', icon: '🖼️', name: 'Profile frames' },
    { id: 'layout', icon: '🧊', name: 'Navigation & compact' },
    { id: 'emoji', icon: '✨', name: 'Emoji effects' },
    { id: 'perf', icon: '⚡', name: 'Smooth performance' },
  ] },
  { title: 'Smart features', items: [
    { id: 'orbit', icon: '🪐', name: 'CHEX Orbit' },
    { id: 'gestures', icon: '👆', name: 'Smart gestures' },
    { id: 'circle', icon: '⭕', name: 'Circle to Ask' },
    { id: 'owl', icon: '🦉', name: 'CHEX Owl' },
  ] },
  { title: 'Account & privacy', items: [
    { id: 'bio', icon: '✍️', name: 'Bio' },
    { id: 'privacy', icon: '🔒', name: 'Account privacy' },
    { id: 'online', icon: '🟢', name: 'Online status' },
    { id: 'safety', icon: '🚫', name: 'Blocked & safety lists' },
    { id: 'permissions', icon: '📱', name: 'Phone permissions' },
    { id: 'mylife', icon: '🔗', name: 'DuoSync' },
    { id: '2fa', icon: '🛡️', name: 'Two-factor authentication' },
    { id: 'deactivate', icon: '⏸', name: 'Deactivate account' },
    { id: 'delete', icon: '🗑️', name: 'Delete account', danger: true },
  ] },
];
const PAGE_NAME = Object.fromEntries(GROUPS.flatMap(g => g.items).map(i => [i.id, i.name]));

export default function Settings({ onBack, onOpenProfile, onOpenCoins, onOpenStickies, onOpenMyLife }) {
  const { user, logout } = useAuth();
  const [page, setPage] = useState(null);   // null = the list of pages
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  const open = (id) => {
    // Sticky notes and DuoSync already are full pages elsewhere in the app.
    if (id === 'stickies' && onOpenStickies) { onOpenStickies(); return; }
    if (id === 'mylife' && onOpenMyLife) { onOpenMyLife(); return; }
    setStatus(''); setError(''); setPage(id);
    window.scrollTo?.(0, 0);
  };
  const back = () => { setStatus(''); setError(''); setPage(null); window.scrollTo?.(0, 0); };

  const renderPage = () => {
    switch (page) {
      case 'stories': return <Card><P>Your story archive. Only you can see this.</P><StoriesTab /></Card>;
      case 'highlights': return (
        <Card testid="highlights-card">
          <P>Keep your best stories on your profile after the 24 hours are up. Tap ＋ to make one, or ✎ to rename, add or remove stories, change the cover, or delete it.</P>
          <HighlightsRow username={user.username} isSelf />
        </Card>);
      case 'reels': return <Card><P>Reels you watched, liked, saved and posted. Only you can see this.</P><ReelsTab /></Card>;
      case 'calls': return <Card><P>Your call log. Only you can see this.</P><CallsTab me={user} /></Card>;
      case 'streak': return <PostingStreak />;
      case 'themes': return <Appearance section="themes" onOpenCoins={onOpenCoins} />;
      case 'frames': return <Appearance section="frames" onOpenCoins={onOpenCoins} />;
      case 'layout': return <Appearance section="layout" onOpenCoins={onOpenCoins} />;
      case 'emoji': return <EmojiEffects />;
      case 'perf': return <PerfSettings />;
      case 'orbit': return <OrbitSettings />;
      case 'gestures': return <SmartGestures />;
      case 'circle': return <CircleAskCard />;
      case 'owl': return <OwlSettings />;
      case 'bio': return <BioAI />;
      case 'privacy': return <AccountPrivacy />;
      case 'online': return <OnlineStatus />;
      case 'safety': return <SafetyLists onOpenProfile={onOpenProfile} />;
      case 'permissions': return <Card><P>Notifications, microphone, camera, location and more. Tap Allow to get the phone's own permission box.</P><PermissionsPanel /></Card>;
      case '2fa': return <TwoFactor setStatus={setStatus} setError={setError} />;
      case 'deactivate': return <Deactivate setError={setError} />;
      case 'delete': return <DeleteAccount setError={setError} />;
      default: return null;
    }
  };

  return (
    <div className="page-narrow">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        {page
          ? <button className="btn-ghost" onClick={back}>← Settings</button>
          : <button className="btn-ghost" onClick={onBack}>← Back to profile</button>}
        {!page && <button className="btn-ghost settings-logout" onClick={logout}>⏻ Log out</button>}
      </div>
      <h2 className="page-title">{page ? PAGE_NAME[page] : 'Settings'}</h2>
      {status && <div className="request-banner" style={{ marginBottom: 16 }}>{status}</div>}
      {error && <div className="error-banner" style={{ marginBottom: 16 }}>{error}</div>}

      {!page && GROUPS.map(g => (
        <section key={g.title} style={{ marginBottom: 22 }}>
          <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--text-mid)', margin: '0 4px 8px' }}>{g.title}</div>
          <div className="glass-card" style={{ padding: 6 }}>
            {g.items.map(it => (
              <button key={it.id} type="button" className="settings-row" data-testid={`settings-row-${it.id}`} onClick={() => open(it.id)}
                style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '13px 12px', background: 'transparent', border: 0, borderRadius: 12, cursor: 'pointer', textAlign: 'left', color: it.danger ? 'var(--pink-ink)' : 'var(--text-hi)', fontSize: 15, fontWeight: 600 }}>
                <span aria-hidden="true" style={{ width: 28, textAlign: 'center', fontSize: 18 }}>{it.icon}</span>
                <span style={{ flex: 1 }}>{it.name}</span>
                <span aria-hidden="true" style={{ color: 'var(--text-low)', fontSize: 18 }}>›</span>
              </button>
            ))}
          </div>
        </section>
      ))}

      {page && renderPage()}
    </div>
  );
}
