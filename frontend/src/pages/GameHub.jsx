// One compact entry for the CHEX369 camera and arena games. Suggests the last played mode, or what this device can run.
import { Suspense, lazy, useEffect, useState } from 'react';

const MODES = [
  { id: 'shoot', icon: '🎯', name: 'Drone Strike', hint: 'Live camera shooter', Screen: lazy(() => import('./ShooterGame.jsx')) },
  { id: 'tag', icon: '⚔️', name: 'Live Arena', hint: 'Tag up to 20 players', Screen: lazy(() => import('./TagArena.jsx')) },
  { id: 'ar', icon: '📷', name: 'AR Survival', hint: 'Items on your floor', Screen: lazy(() => import('./ArSurvival.jsx')) },
  { id: 'geo', icon: '📍', name: 'Location Hunt', hint: 'Walk and collect', Screen: lazy(() => import('./GeoHunt.jsx')) },
  { id: 'arena', icon: '🏟️', name: 'Arena', hint: 'No camera needed', Screen: lazy(() => import('./Arena.jsx')) },
  { id: 'squad', icon: '👥', name: 'Squad', hint: '2 to 4 players', Screen: lazy(() => import('./Squad.jsx')) },
  { id: 'season', icon: '🏆', name: 'Season', hint: 'Missions and guild', Screen: lazy(() => import('./Season.jsx')) },
];
const KEY = 'chex_last_mode';

export default function GameHub() {
  const [open, setOpen] = useState(null);
  const [ar, setAr] = useState(false);
  const [last, setLast] = useState(() => { try { return localStorage.getItem(KEY); } catch { return null; } });

  useEffect(() => {
    let off = false;
    navigator.xr?.isSessionSupported('immersive-ar').then((ok) => !off && setAr(ok)).catch(() => {});
    return () => { off = true; };
  }, []);

  // the smart navigator asks for a mode by name
  useEffect(() => {
    const take = () => {
      let id = null;
      try { id = sessionStorage.getItem('chex_open_mode'); sessionStorage.removeItem('chex_open_mode'); } catch { /* ignore */ }
      if (MODES.some((m) => m.id === id)) setOpen(id);
    };
    take();
    window.addEventListener('chex:open-mode', take);
    return () => window.removeEventListener('chex:open-mode', take);
  }, []);

  const play = (id) => {
    setOpen(id);
    if (id === 'season') return; // not a game, so it is never the suggestion
    setLast(id);
    try { localStorage.setItem(KEY, id); } catch { /* not remembered */ }
  };
  // never suggest AR on a device that cannot run it
  const usable = MODES.some((m) => m.id === last) && (last !== 'ar' || ar);
  const pick = MODES.find((m) => m.id === (usable ? last : ar ? 'ar' : 'arena'));
  const Screen = MODES.find((m) => m.id === open)?.Screen;

  return (
    <section className="hub" aria-label="CHEX369 games">
      <button type="button" className="hub-main" onClick={() => play(pick.id)}>
        <span className="hub-icon" aria-hidden="true">{pick.icon}</span>
        <span><small>{usable ? 'Continue' : 'Best for this device'}</small><b>{pick.name}</b></span>
        <span className="hub-go" aria-hidden="true">▶</span>
      </button>
      <div className="hub-row">
        {MODES.filter((m) => m.id !== pick.id).map((m) => (
          <button key={m.id} type="button" className="hub-tile" title={m.hint} onClick={() => play(m.id)}>
            <span className="hub-icon" aria-hidden="true">{m.icon}</span>{m.name}
          </button>
        ))}
      </div>
      {Screen && <Suspense fallback={null}><Screen onClose={() => setOpen(null)} /></Suspense>}
    </section>
  );
}
