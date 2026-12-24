// AR squad matches. The server owns movement, pickups and rewards; phones only send a direction.
// Rooms live in memory, so this needs a single server instance.
import { randomInt } from 'node:crypto';
const MATCH_MS = 90_000, MAX = 4, HALF = 20, SPEED = 5;
const POINTS = { coin: 10, supply: 20, star: 50 };
const RANKS = [[0, 'Spark'], [300, 'Ember'], [1000, 'Nova'], [3000, 'Aurora'], [8000, 'Zenith']];

export function createArRooms({ db, io, now = Date.now, rand = () => Math.random(), allowed = () => true }) {
  db.exec(`CREATE TABLE IF NOT EXISTS ar_inventory (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, type TEXT NOT NULL, qty INTEGER NOT NULL, PRIMARY KEY (user_id, type));
    CREATE TABLE IF NOT EXISTS ar_matches (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, score INTEGER NOT NULL, won INTEGER NOT NULL, at INTEGER NOT NULL)`);
  const rooms = new Map();
  const roomOf = (uid) => [...rooms.values()].find((r) => r.players.has(uid));
  const blocked = (a, b) => !!db.prepare('SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)').get(a, b, b, a);
  const view = (r) => ({ code: r.code, host: r.host, phase: r.phase, left: Math.max(0, Math.ceil((r.ends - now()) / 1000)), items: r.items,
    players: [...r.players.values()].map(({ id, name, x, z, score, ready, online }) => ({ id, name, x, z, score, ready, online })) });
  const send = (r) => io.to(`ar:${r.code}`).emit('ar:state', view(r));
  const spawn = (r) => ({ id: ++r.seq, type: ['coin', 'coin', 'coin', 'supply', 'star'][Math.floor(rand() * 5)], x: (rand() * 2 - 1) * HALF * .9, z: (rand() * 2 - 1) * HALF * .9 });
  const close = (r) => { clearInterval(r.timer); rooms.delete(r.code); };

  function finish(r) {
    clearInterval(r.timer); r.phase = 'end';
    const best = Math.max(...[...r.players.values()].map((p) => p.score));
    for (const p of r.players.values()) {
      db.prepare('INSERT INTO ar_matches VALUES (?, ?, ?, ?)').run(p.id, p.score, best > 0 && p.score === best ? 1 : 0, now());
      for (const [type, n] of Object.entries(p.got)) db.prepare('INSERT INTO ar_inventory VALUES (?, ?, ?) ON CONFLICT(user_id, type) DO UPDATE SET qty = qty + excluded.qty').run(p.id, type, n);
      p.ready = false;
    }
    send(r);
  }
  function tick(r) {
    const t = now(), dt = Math.min(.2, (t - r.last) / 1000); r.last = t;
    if (r.phase === 'countdown') { if (t >= r.ends) { r.phase = 'play'; r.ends = t + MATCH_MS; } }
    else {
      for (const p of r.players.values()) {
        if (!p.online) continue;
        p.x = Math.max(-HALF, Math.min(HALF, p.x + p.dx * SPEED * dt)); p.z = Math.max(-HALF, Math.min(HALF, p.z + p.dz * SPEED * dt));
        const i = r.items.findIndex((it) => Math.hypot(it.x - p.x, it.z - p.z) < 1.2);
        if (i >= 0) { const [it] = r.items.splice(i, 1); p.score += POINTS[it.type]; p.got[it.type] = (p.got[it.type] || 0) + 1; r.items.push(spawn(r)); }
      }
      if (t >= r.ends) return finish(r);
    }
    send(r);
  }
  function start(r) {
    r.phase = 'countdown'; r.last = now(); r.ends = r.last + 3000; r.seq = 0; r.items = [];
    for (let i = 0; i < 12; i++) r.items.push(spawn(r));
    [...r.players.values()].forEach((p, i) => Object.assign(p, { x: i % 2 ? 6 : -6, z: i < 2 ? -6 : 6, dx: 0, dz: 0, score: 0, got: {} }));
    clearInterval(r.timer); r.timer = setInterval(() => tick(r), 100);
  }
  function leave(uid) {
    const r = roomOf(uid);
    if (!r) return;
    r.players.delete(uid);
    if (!r.players.size) return close(r);
    if (r.host === uid) r.host = r.players.keys().next().value;
    send(r);
  }
  function enter(socket, r) {
    const uid = socket.userId;
    let p = r.players.get(uid); // already in: this is a reconnect
    if (!p && !allowed(uid)) return 'Squad matches are not available to you right now.';
    if (!p) {
      if (r.phase !== 'lobby') return 'That match has already started.';
      if (r.players.size >= MAX) return 'That room is full.';
      if ([...r.players.keys()].some((id) => blocked(uid, id))) return 'You cannot join that room.';
      leave(uid);
      const name = db.prepare('SELECT username FROM users WHERE id = ?').get(uid)?.username || 'Player';
      p = { id: uid, name, x: 0, z: 0, dx: 0, dz: 0, score: 0, got: {}, ready: false };
      r.players.set(uid, p);
    }
    p.online = true; p.sid = socket.id; socket.join(`ar:${r.code}`);
    return null;
  }
  function make(open) {
    let code; do code = String(randomInt(100000, 1000000)); while (rooms.has(code));
    const r = { code, open, host: null, phase: 'lobby', players: new Map(), items: [], ends: 0, seq: 0 };
    rooms.set(code, r);
    return r;
  }
  function attach(socket) {
    const uid = socket.userId;
    const join = (r, cb) => {
      if (typeof cb !== 'function') return;
      const error = r ? enter(socket, r) : 'Room not found.';
      if (error) return cb({ error });
      r.host ||= uid; cb({ you: uid, room: view(r) }); send(r);
    };
    socket.on('ar:create', (cb) => { leave(uid); join(make(false), cb); });
    socket.on('ar:join', (code, cb) => join(rooms.get(String(code)), cb));
    socket.on('ar:quick', (cb) => {
      leave(uid);
      join([...rooms.values()].find((r) => r.open && r.phase === 'lobby' && r.players.size < MAX && ![...r.players.keys()].some((id) => blocked(uid, id))) || make(true), cb);
    });
    socket.on('ar:ready', () => {
      const r = roomOf(uid);
      if (!r || (r.phase !== 'lobby' && r.phase !== 'end')) return;
      r.phase = 'lobby'; r.players.get(uid).ready = !r.players.get(uid).ready;
      const all = [...r.players.values()];
      if (all.length >= 2 && all.every((p) => p.ready && p.online)) start(r);
      send(r);
    });
    let windowStart = 0, count = 0;
    socket.on('ar:input', (v) => {
      if (now() - windowStart >= 1000) { windowStart = now(); count = 0; }
      if (++count > 90 && (v?.x || v?.z)) return; // drop floods, but always accept a stop
      const p = roomOf(uid)?.players.get(uid);
      if (!p) return;
      let x = Number(v?.x) || 0, z = Number(v?.z) || 0;
      const len = Math.max(1, Math.hypot(x, z));
      p.dx = x / len; p.dz = z / len;
    });
    socket.on('ar:leave', () => { socket.leave(`ar:${roomOf(uid)?.code}`); leave(uid); });
    socket.on('disconnect', () => {
      const r = roomOf(uid), p = r?.players.get(uid);
      if (!p || p.sid !== socket.id) return;
      if (r.phase === 'lobby' || r.phase === 'end') return leave(uid);
      p.online = false; p.dx = p.dz = 0; // keep the seat so they can reconnect
      if ([...r.players.values()].every((q) => !q.online)) close(r);
    });
  }
  function record(uid) {
    const t = db.prepare('SELECT COUNT(*) matches, COALESCE(SUM(won),0) wins, COALESCE(SUM(score),0) total FROM ar_matches WHERE user_id = ?').get(uid);
    return { ...t, rank: RANKS.filter(([min]) => t.total >= min).pop()[1], items: db.prepare('SELECT type, qty FROM ar_inventory WHERE user_id = ? ORDER BY qty DESC').all(uid) };
  }
  return { attach, record, tick: (code) => tick(rooms.get(code)), stop: () => [...rooms.values()].forEach(close) };
}
