// CHEX369 season: missions, rewards, guild, and AR admin controls for the master account.
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../api.js';

export default function Season({ onClose }) {
  const [data, setData] = useState(null);
  const [admin, setAdmin] = useState(null);
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  const load = useCallback(() => {
    api.arSeason().then(setData).catch((e) => setMsg(e.message));
    api.arAdmin().then(setAdmin).catch(() => setAdmin(null)); // refused for everyone but the master account
  }, []);
  useEffect(load, [load]);
  const act = (path, body) => { setMsg(''); api.arDo(path, body).then(load).catch((e) => setMsg(e.message)); };
  const button = (label, onClick, disabled) => <button type="button" className="btn-ghost" disabled={disabled} onClick={onClick}>{label}</button>;

  return createPortal(
    <div className="ar-root" data-noswipe>
      <div className="ar-card glass-card">
        <h2>Season and guild</h2>
        {msg && <p role="alert">{msg}</p>}
        {!data ? <p>Loading…</p> : <>
          <p>Season {data.season}: {data.points} points</p>
          {data.event && <p>Event: {data.event.name}. Mission points × {data.event.multiplier}.</p>}
          {data.missions.map((m) => <div key={m.id} className="arena-pick"><span>{m.name} ({m.done}/{m.goal})</span>{button(m.claimed ? 'Claimed' : `Claim ${m.points}`, () => act('claim', { id: m.id }), m.claimed || m.done < m.goal)}</div>)}
          <p>{data.rewards.map((r) => `${r.unlocked ? '✓' : '🔒'} ${r.name} at ${r.need}`).join('   ')}</p>
          {data.guild ? <>
            <h3>{data.guild.name}</h3>
            <p>{data.guild.notice}</p>
            <p>Members: {data.guild.members.join(', ')}</p>
            {data.guild.owner && button('Post announcement', () => act('guild/notice', { text: name }), !name)}
            {button('Leave guild', () => act('guild/leave'))}
          </> : <>
            {button('Create guild', () => act('guild/join', { name, create: true }), !name)}
            {button('Join guild', () => act('guild/join', { name }), !name)}
          </>}
          <input aria-label="Guild name or announcement" placeholder="Guild name or announcement" value={name} maxLength={140} onChange={(e) => setName(e.target.value)} />
          <ol>{data.guildTop.map((g) => <li key={g.name}>{g.name}: {g.points}</li>)}</ol>
        </>}
        {admin && <>
          <h3>AR admin</h3>
          <p>Last 24 hours: {admin.games24h} solo games, {admin.matches24h} squad results. Guilds: {admin.guilds}.</p>
          {button('Start 24-hour double points', () => act('admin/event', { name: 'Double points', multiplier: 2, hours: 24 }))}
          {button('End event', () => act('admin/event', { hours: 0 }))}
          {button(admin.squad ? 'Turn squad matches off' : 'Turn squad matches on', () => act('admin/squad', { on: !admin.squad }))}
          {button('Ban username typed above', () => act('admin/ban', { username: name, banned: true }), !name)}
          {button('Unban', () => act('admin/ban', { username: name, banned: false }), !name)}
          {admin.suspicious.map((r, i) => <p key={i}>Check {r.username}: {r.items} items in {Math.round(r.seconds)} s</p>)}
        </>}
        {button('Back to games', onClose)}
      </div>
    </div>,
    document.body,
  );
}
