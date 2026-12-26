// CHEX369 arena lobby: profile, leaderboard, history, missions, achievements and settings.
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../api.js';
import { readSettings, saveSettings } from './arenaSettings.js';

const TABS = ['Profile', 'Leaders', 'History', 'Missions', 'Settings'];

export default function ArenaLobby({ onClose }) {
  const [tab, setTab] = useState('Profile');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [settings, setSettings] = useState(readSettings);
  const load = useCallback(() => {
    setError('');
    Promise.all([api.arLobby(), api.arSeason()]).then(([lobby, season]) => setData({ ...lobby, season })).catch((e) => setError(e.message || 'Could not load the lobby.'));
  }, []);
  useEffect(load, [load]);
  const set = (k, v) => { const next = { ...settings, [k]: v }; setSettings(next); saveSettings(next); };
  const [fov, setFov] = useState(() => { try { return Number(localStorage.getItem('chex_camera_fov')) || 65; } catch { return 65; } });
  const tune = (v) => { setFov(v); try { localStorage.setItem('chex_camera_fov', String(v)); } catch { /* not remembered */ } };
  const claim = (id) => api.arDo('claim', { id }).then(load).catch((e) => setError(e.message));
  const pick = (label, key, options) => (
    <label className="arena-pick">{label}<select value={settings[key]} onChange={(e) => set(key, e.target.value)}>{options.map((o) => <option key={o} value={o}>{o}</option>)}</select></label>
  );

  return createPortal(
    <div className="ar-root lobby" data-noswipe>
      <div className="ar-card lobby-card">
        <div className="lobby-hero">
          <div className="lobby-figure" aria-hidden="true"><i /><b /></div>
          <div><h2>{data?.name || 'Arena lobby'}</h2>{data && <p>{data.season.points} season points · {data.season.season}</p>}</div>
        </div>
        <div className="lobby-tabs" role="tablist">{TABS.map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t}</button>)}</div>
        {error && <p role="alert">{error} <button type="button" className="btn-ghost" onClick={load}>Retry</button></p>}
        {tab === 'Settings' ? <>
          {pick('Graphics', 'quality', ['low', 'medium', 'high'])}
          {pick('Aim tolerance', 'tolerance', ['strict', 'normal', 'easy'])}
          <label className="arena-pick">Sound<input type="checkbox" checked={settings.sound} onChange={(e) => set('sound', e.target.checked)} /></label>
          <label className="arena-pick">Camera view angle {fov}°<input type="range" min="55" max="80" value={fov} onChange={(e) => tune(Number(e.target.value))} /></label>
          <p>Changes apply to your next match. If objects slide as you turn, try a different view angle.</p>
        </> : !data ? !error && <p className="lobby-load">Loading…</p> : <>
          {tab === 'Profile' && <>
            <div className="lobby-stats">{[['Matches', data.stats.matches], ['Wins', data.stats.wins], ['Best', data.stats.best], ['Total', data.stats.total]].map(([k, v]) => <div key={k}><b>{v}</b>{k}</div>)}</div>
            {data.achievements.map((a) => <div key={a.name} className="arena-pick"><span>{a.have >= a.need ? '🏅' : '🔒'} {a.name}</span><span>{a.have}/{a.need}</span></div>)}
          </>}
          {tab === 'Leaders' && (data.leaders.length ? <ol>{data.leaders.map((l) => <li key={l.username}>{l.username}: {l.wins} wins, {l.score} score</li>)}</ol> : <p>No matches played yet.</p>)}
          {tab === 'History' && (data.history.length ? data.history.map((h) => <div key={h.at} className="arena-pick"><span>{h.won ? 'Victory' : 'Played'} · {new Date(h.at).toLocaleString()}</span><b>{h.score}</b></div>) : <p>Your finished matches appear here.</p>)}
          {tab === 'Missions' && data.season.missions.map((m) => <div key={m.id} className="arena-pick"><span>{m.name} ({m.done}/{m.goal})</span><button type="button" className="btn-ghost" disabled={m.claimed || m.done < m.goal} onClick={() => claim(m.id)}>{m.claimed ? 'Claimed' : `Claim ${m.points} points`}</button></div>)}
        </>}
        <button type="button" className="btn-primary" onClick={onClose}>Back to arenas</button>
      </div>
    </div>,
    document.body,
  );
}
