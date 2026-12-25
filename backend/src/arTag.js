// Location tag arena: up to 20 players who share a private code. The server decides hits.
// Positions stay in server memory; players receive only distance and direction, never coordinates.
import { randomInt } from 'node:crypto';
const MAX = 20, MATCH = 300_000, RANGE = 60, DOWN = 15_000, rad = Math.PI / 180;
const dist = (a, b) => Math.hypot((b.lon - a.lon) * rad * Math.cos(a.lat * rad), (b.lat - a.lat) * rad) * 6371000;
const bear = (a, b) => (Math.atan2((b.lon - a.lon) * Math.cos(a.lat * rad), b.lat - a.lat) / rad + 360) % 360;
const off = (x, y) => Math.abs(((x - y + 540) % 360) - 180);

export function createArTag({ db, io, now = Date.now, allowed = () => true }) {
  const rooms = new Map();
  const roomOf = (uid) => [...rooms.values()].find((r) => r.players.has(uid));
  const blocked = (a, b) => !!db.prepare('SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)').get(a, b, b, a);
  // a player counts only with a recent, accurate fix, while not paused or moving fast
  const present = (p) => !!p.pos && now() - p.seen < 6000 && p.pos.accuracy <= 30 && p.pos.speed <= 3.5 && !p.paused;

  function send(r) {
    for (const p of r.players.values()) {
      io.to(p.sid).emit('tag:state', {
        code: r.code, phase: r.phase, host: r.host === p.id, left: Math.max(0, Math.ceil((r.ends - now()) / 1000)),
        you: { health: p.health, shield: p.shield, score: p.score, medkits: p.medkits, down: Math.max(0, Math.ceil((p.downUntil - now()) / 1000)), present: present(p) },
        others: [...r.players.values()].filter((o) => o !== p).map((o) => {
          const seen = present(p) && present(o) && r.phase === 'play';
          return { id: o.id, name: o.name, score: o.score, down: o.downUntil > now(), distance: seen ? Math.round(dist(p.pos, o.pos)) : null, bearing: seen ? Math.round(bear(p.pos, o.pos)) : null };
        }),
      });
    }
  }
  const close = (r) => { clearInterval(r.timer); rooms.delete(r.code); };
  function tick(r) {
    if (r.phase === 'play' && now() >= r.ends) {
      r.phase = 'end';
      const best = Math.max(...[...r.players.values()].map((p) => p.score));
      for (const p of r.players.values()) db.prepare('INSERT INTO ar_matches VALUES (?, ?, ?, ?)').run(p.id, p.score, best > 0 && p.score === best ? 1 : 0, now());
    }
    for (const p of r.players.values()) if (p.downUntil && p.downUntil <= now()) Object.assign(p, { downUntil: 0, health: 100, shield: 50 });
    send(r);
  }
  function leave(uid) {
    const r = roomOf(uid);
    if (!r) return;
    r.players.delete(uid);
    if (!r.players.size) return close(r);
    if (r.host === uid) r.host = r.players.keys().next().value;
    send(r);
  }
  function fire(uid, heading) {
    const r = roomOf(uid), me = r?.players.get(uid);
    if (!me || r.phase !== 'play' || me.downUntil || !present(me) || now() - me.shot < 800 || !Number.isFinite(heading)) return null;
    me.shot = now();
    const target = [...r.players.values()].filter((o) => o !== me && !o.downUntil && present(o))
      .map((o) => ({ o, d: dist(me.pos, o.pos) }))
      // GPS is rough, so the allowed aim error widens for close opponents
      .filter(({ o, d }) => d <= RANGE && off(heading, bear(me.pos, o.pos)) <= Math.min(45, Math.max(12, Math.atan2(6, d) / rad)))
      .sort((a, b) => a.d - b.d)[0]?.o;
    if (!target) return { hit: null };
    const soak = Math.min(target.shield, 20);
    target.shield -= soak; target.health -= 20 - soak;
    me.score += 10;
    if (target.health <= 0) { target.health = 0; target.downUntil = now() + DOWN; me.score += 50; }
    send(r);
    return { hit: target.name, down: !!target.downUntil };
  }

  function attach(socket) {
    const uid = socket.userId;
    const enter = (r, cb) => {
      if (typeof cb !== 'function') return;
      if (!r) return cb({ error: 'Arena not found.' });
      let p = r.players.get(uid);
      if (!p) {
        if (!allowed(uid)) return cb({ error: 'Arenas are not available to you right now.' });
        if (r.players.size >= MAX) return cb({ error: 'That arena is full (20 players).' });
        if ([...r.players.keys()].some((id) => blocked(uid, id))) return cb({ error: 'You cannot join that arena.' });
        leave(uid);
        p = { id: uid, name: db.prepare('SELECT username FROM users WHERE id = ?').get(uid)?.username || 'Player', health: 100, shield: 50, score: 0, medkits: 2, downUntil: 0, shot: 0, seen: 0, pos: null, paused: false };
        r.players.set(uid, p);
      }
      p.sid = socket.id; r.host ||= uid;
      cb({ code: r.code }); send(r);
    };
    socket.on('tag:create', (cb) => {
      leave(uid);
      let code; do code = String(randomInt(100000, 1000000)); while (rooms.has(code));
      const r = { code, host: null, phase: 'lobby', ends: 0, players: new Map() };
      r.timer = setInterval(() => tick(r), 1000);
      rooms.set(code, r);
      enter(r, cb);
      if (!r.players.size) close(r);
    });
    socket.on('tag:join', (code, cb) => enter(rooms.get(String(code)), cb));
    socket.on('tag:start', () => {
      const r = roomOf(uid);
      if (!r || r.host !== uid || r.phase === 'play' || r.players.size < 2) return;
      for (const p of r.players.values()) Object.assign(p, { health: 100, shield: 50, score: 0, medkits: 2, downUntil: 0 });
      r.phase = 'play'; r.ends = now() + MATCH; send(r);
    });
    socket.on('tag:pos', (v) => {
      const p = roomOf(uid)?.players.get(uid);
      if (!p) return;
      p.paused = v?.paused === true;
      const [lat, lon, accuracy] = [v?.lat, v?.lon, v?.accuracy].map(Number);
      if (p.paused || !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && accuracy >= 0)) { p.pos = null; return; }
      p.pos = { lat, lon, accuracy, speed: Number(v.speed) || 0 }; p.seen = now();
    });
    socket.on('tag:fire', (heading, cb) => { const res = fire(uid, Number(heading)); if (typeof cb === 'function') cb(res); });
    socket.on('tag:heal', () => {
      const p = roomOf(uid)?.players.get(uid);
      if (p && !p.downUntil && p.medkits > 0 && p.health < 100) { p.medkits -= 1; p.health = Math.min(100, p.health + 40); }
    });
    socket.on('tag:leave', () => leave(uid));
    socket.on('disconnect', () => { const r = roomOf(uid); if (r?.players.get(uid)?.sid === socket.id) leave(uid); });
  }
  return { attach, tick: (code) => tick(rooms.get(code)), stop: () => [...rooms.values()].forEach(close) };
}
