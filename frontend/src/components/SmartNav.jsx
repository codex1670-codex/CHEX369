// Smart navigator shown with the More menu: search every page and game, plus suggestions for this device.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

const KEY = 'chex_recent_pages';
const GAMES = [['tag', '⚔️', 'Live Arena', 'multiplayer shoot opponent location game'], ['shoot', '🎯', 'Drone Strike', 'shooting shooter camera game'], ['ar', '📷', 'AR Survival', 'camera game'], ['geo', '📍', 'Location Hunt', 'walk gps camera game'], ['arena', '🏟️', 'Arena', '3d game'], ['squad', '👥', 'Squad', 'multiplayer friends game'], ['season', '🏆', 'Season', 'guild missions']];
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(v) ? v : []; } catch { return []; } };

export default function SmartNav({ open, route, pages, onGo }) {
  const [query, setQuery] = useState('');
  const [ar, setAr] = useState(false);

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify([route, ...read().filter((k) => k !== route)].slice(0, 5))); } catch { /* not remembered */ }
  }, [route]);
  useEffect(() => { navigator.xr?.isSessionSupported('immersive-ar').then(setAr).catch(() => {}); }, []);
  useEffect(() => { if (!open) setQuery(''); }, [open]);
  if (!open) return null;

  const all = [
    ...pages.map((p) => ({ id: p.key, icon: p.icon, name: p.label, words: p.short, run: () => onGo(p) })),
    ...GAMES.map(([id, icon, name, words]) => ({
      id: `game:${id}`, icon, name, words,
      run: () => {
        try { sessionStorage.setItem('chex_open_mode', id); } catch { /* opens the games page only */ }
        onGo({ key: 'games' });
        window.dispatchEvent(new Event('chex:open-mode'));
      },
    })),
  ];
  const find = (id) => all.find((x) => x.id === id);
  const q = query.trim().toLowerCase();
  const list = q
    ? all.filter((x) => `${x.name} ${x.words}`.toLowerCase().includes(q)).slice(0, 6)
    : [find(ar ? 'game:ar' : 'game:arena'), ...read().filter((k) => k !== route).map(find)].filter(Boolean).slice(0, 4);

  return createPortal(
    <div className="smart-nav" role="search" data-noswipe>
      <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search pages and games" aria-label="Search pages and games"
        onKeyDown={(e) => { if (e.key === 'Enter' && q && list[0]) list[0].run(); }} />
      <small>{q ? (list.length ? 'Results' : 'Nothing found') : 'Suggested for you'}</small>
      <div className="smart-row">
        {list.map((x) => <button key={x.id} type="button" onClick={x.run}><span aria-hidden="true">{x.icon}</span> {x.name}</button>)}
      </div>
    </div>,
    document.body,
  );
}
