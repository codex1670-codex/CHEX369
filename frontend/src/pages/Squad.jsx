// CHEX369 squad lobby and top-down match for 2 to 4 players. The server runs the match.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { connectSocket } from '../socket.js';
import { api } from '../api.js';

const ICON = { coin: '🪙', supply: '📦', star: '⭐' };

export default function Squad({ onClose }) {
  const [room, setRoom] = useState(null);
  const [me, setMe] = useState(null);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const [online, setOnline] = useState(true);
  const [record, setRecord] = useState(null);
  const codeRef = useRef(null);
  const socket = useRef(connectSocket()).current;

  const answer = (r) => { if (r?.error) return setMsg(r.error); setMsg(''); setMe(r.you); setRoom(r.room); codeRef.current = r.room.code; };
  useEffect(() => {
    const state = (r) => { if (r.code === codeRef.current) setRoom(r); };
    const up = () => { setOnline(true); if (codeRef.current) socket.emit('ar:join', codeRef.current, answer); };
    const down = () => setOnline(false);
    setOnline(socket.connected);
    socket.on('ar:state', state); socket.on('connect', up); socket.on('disconnect', down);
    const held = new Set();
    const key = (e) => {
      if (!e.code.startsWith('Arrow')) return;
      e.preventDefault();
      if (e.type === 'keydown') held.add(e.code); else held.delete(e.code);
      socket.emit('ar:input', { x: held.has('ArrowRight') - held.has('ArrowLeft'), z: held.has('ArrowDown') - held.has('ArrowUp') });
    };
    window.addEventListener('keydown', key); window.addEventListener('keyup', key);
    return () => {
      socket.off('ar:state', state); socket.off('connect', up); socket.off('disconnect', down);
      window.removeEventListener('keydown', key); window.removeEventListener('keyup', key);
      socket.emit('ar:leave'); codeRef.current = null;
    };
  }, [socket]);
  const phase = room?.phase;
  useEffect(() => { api.arRecord().then(setRecord).catch(() => {}); }, [phase]);

  const stick = (e) => {
    if (e.type !== 'pointerdown' && !e.buttons) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect();
    socket.volatile.emit('ar:input', { x: (e.clientX - r.left) / r.width * 2 - 1, z: (e.clientY - r.top) / r.height * 2 - 1 });
  };
  const release = () => socket.emit('ar:input', { x: 0, z: 0 });
  const leave = () => { socket.emit('ar:leave'); codeRef.current = null; setRoom(null); };
  const playing = phase === 'play' || phase === 'countdown';
  const ranked = room ? [...room.players].sort((a, b) => b.score - a.score) : [];

  return createPortal(
    <div className="ar-root" data-noswipe>
      <div className="ar-card glass-card">
        <h2>{!room ? 'Squad match' : playing ? (phase === 'countdown' ? `Starting in ${room.left}` : `${room.left} seconds left`) : `Room ${room.code}`}</h2>
        {!online && <p role="alert">Connection lost. Reconnecting…</p>}
        {msg && <p role="alert">{msg}</p>}
        {!room && <>
          <button type="button" className="btn-primary" onClick={() => socket.emit('ar:quick', answer)}>Quick match</button>
          <button type="button" className="btn-ghost" onClick={() => socket.emit('ar:create', answer)}>Create private room</button>
          <label className="arena-pick">Room code <input value={code} inputMode="numeric" maxLength={6} onChange={(e) => setCode(e.target.value)} /></label>
          <button type="button" className="btn-ghost" disabled={code.length !== 6} onClick={() => socket.emit('ar:join', code, answer)}>Join room</button>
          {record && <p>Rank {record.rank}. {record.wins} wins in {record.matches} matches. Inventory: {record.items.map((i) => `${ICON[i.type]} ${i.qty}`).join('  ') || 'empty'}</p>}
        </>}
        {room && playing && <>
          <svg viewBox="-21 -21 42 42" role="img" aria-label="Match map" style={{ width: '100%', background: '#2a2157', borderRadius: 16 }}>
            {room.items.map((i) => <text key={i.id} x={i.x} y={i.z} fontSize="1.8" textAnchor="middle" dominantBaseline="central">{ICON[i.type]}</text>)}
            {room.players.map((p) => <g key={p.id} opacity={p.online ? 1 : .35}><circle cx={p.x} cy={p.z} r=".9" fill={p.id === me ? '#4cc9f0' : '#ff6b81'} /><text x={p.x} y={p.z - 1.4} fontSize="1.3" fill="#fff" textAnchor="middle">{p.name}</text></g>)}
          </svg>
          <div className="arena-stick" role="application" aria-label="Move" onPointerDown={stick} onPointerMove={stick} onPointerUp={release} onPointerCancel={release}>Move</div>
        </>}
        {room && <ol>{ranked.map((p) => <li key={p.id}>{p.name}{p.id === room.host ? ' (leader)' : ''}: {phase === 'lobby' ? (p.ready ? 'ready' : 'not ready') : `${p.score} points`}</li>)}</ol>}
        {room && !playing && <>
          <p>Share the code with friends. The match starts when 2 to 4 players are all ready.</p>
          <button type="button" className="btn-primary" onClick={() => socket.emit('ar:ready')}>{room.players.find((p) => p.id === me)?.ready ? 'Not ready' : phase === 'end' ? 'Play again' : 'Ready'}</button>
        </>}
        {room && <button type="button" className="btn-ghost" onClick={leave}>Leave room</button>}
        {!room && <button type="button" className="btn-ghost" onClick={onClose}>Back to games</button>}
      </div>
    </div>,
    document.body,
  );
}
