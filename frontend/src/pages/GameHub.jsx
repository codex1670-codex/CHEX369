// The two CHEX369 live arenas.
import { Suspense, lazy, useEffect, useState } from 'react';

const TagArena = lazy(() => import('./TagArena.jsx'));
const ArenaLobby = lazy(() => import('./ArenaLobby.jsx'));
const MODES = [['battle', '⚔️', 'Battle Arena', 'Up to 20 players, everyone for themselves'], ['team', '👥', 'Duo and Squad Arena', 'Team up and revive each other']];

export default function GameHub() {
  const [open, setOpen] = useState(null);
  // the smart navigator asks for an arena by name
  useEffect(() => {
    const take = () => {
      let id = null;
      try { id = sessionStorage.getItem('chex_open_mode'); sessionStorage.removeItem('chex_open_mode'); } catch { /* ignore */ }
      if (MODES.some((m) => m[0] === id)) setOpen(id);
    };
    take();
    window.addEventListener('chex:open-mode', take);
    return () => window.removeEventListener('chex:open-mode', take);
  }, []);
  return (
    <section className="hub" aria-label="CHEX369 live arenas">
      {MODES.map(([id, icon, name, hint]) => (
        <button key={id} type="button" className="hub-main" onClick={() => setOpen(id)}>
          <span className="hub-icon" aria-hidden="true">{icon}</span><span><b>{name}</b><small>{hint}</small></span><span className="hub-go" aria-hidden="true">▶</span>
        </button>
      ))}
      <button type="button" className="hub-main" onClick={() => setOpen('lobby')}>
        <span className="hub-icon" aria-hidden="true">🏆</span><span><b>Arena Lobby</b><small>Profile, leaders, missions and settings</small></span><span className="hub-go" aria-hidden="true">▶</span>
      </button>
      {open && <Suspense fallback={<p role="status">Loading…</p>}>{open === 'lobby' ? <ArenaLobby onClose={() => setOpen(null)} /> : <TagArena mode={open} onClose={() => setOpen(null)} />}</Suspense>}
    </section>
  );
}
