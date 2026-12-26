// Location arenas (battle, or duo/squad teams). The server owns positions, loot, zone and hits.
// Players receive only distance and direction, never coordinates. Rooms live in memory (one server).
import { randomInt } from 'node:crypto';
const MAX = 20, MATCH = 420_000, rad = Math.PI / 180, M = 6371000;
export const GUNS = { pulse: { dmg: 20, wait: 500, range: 60, cone: 18, ammo: null }, storm: { dmg: 14, wait: 250, range: 75, cone: 20, ammo: 40 }, lance: { dmg: 50, wait: 1400, range: 100, cone: 10, ammo: 8 } };
const dist = (a, b) => Math.hypot((b.lon - a.lon) * rad * Math.cos(a.lat * rad), (b.lat - a.lat) * rad) * M;
const bear = (a, b) => (Math.atan2((b.lon - a.lon) * Math.cos(a.lat * rad), b.lat - a.lat) / rad + 360) % 360;
const move = (from, m, deg) => ({ lat: from.lat + (m * Math.cos(deg * rad)) / M / rad, lon: from.lon + (m * Math.sin(deg * rad)) / (M * Math.cos(from.lat * rad)) / rad });
const off = (x, y) => Math.abs(((x - y + 540) % 360) - 180);
const reach = (p) => Math.min(15, Math.max(8, p.pos.accuracy));

export function createArTag({ db, io, now = Date.now, rand = Math.random, allowed = () => true }) {
  const rooms = new Map();
  const roomOf = (uid) => [...rooms.values()].find((r) => r.players.has(uid));
  const blocked = (a, b) => !!db.prepare('SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)').get(a, b, b, a);
  const fix = (p) => !!p.pos && now() - p.seen < 12000 && p.pos.accuracy <= 50;
  const active = (p) => fix(p) && p.pos.speed <= 3.5 && !p.paused;
  const mates = (a, b) => a.team !== null && a.team === b.team;
  const where = (from, to) => ({ distance: Math.round(dist(from, to)), bearing: Math.round(bear(from, to)) });
  const summary = (r, p) => ({ id: p.id, name: p.name, team: p.team, score: p.score, down: p.health <= 0, online: p.online, health: p.health, shield: p.shield });
  // a shot needs a phone in the shooter's camera; GPS then says which opponent that can be
  const HIT = 5, NEAR = 30;
  const near = (me, o) => active(me) && active(o) && !mates(me, o) && o.health > 0 && dist(me.pos, o.pos) <= NEAR;
  function send(r) {
    for (const p of r.players.values()) {
      if (!p.online) continue;
      const live = r.phase === 'play' && fix(p);
      io.to(p.sid).emit('tag:state', {
        code: r.code, rule: r.rule, mode: r.mode, size: r.size, radius: r.radius, phase: r.phase, host: r.host === p.id, left: Math.max(0, Math.ceil((r.ends - now()) / 1000)),
        you: { ...summary(r, p), health: p.health, shield: p.shield, coins: p.coins, medkits: p.medkits, gun: p.gun, ammo: p.ammo, down: Math.max(0, Math.ceil((p.downUntil - now()) / 1000)), gps: fix(p), reach: fix(p) ? Math.round(reach(p)) : 0,
          zone: live && r.center ? where(p.pos, r.center) : null },
        others: [...r.players.values()].filter((o) => o !== p).map((o) => ({ ...summary(r, o), mate: mates(p, o), ...(live && active(o) ? where(p.pos, o.pos) : { distance: null, bearing: null }), near: live && near(p, o) })),
        items: live ? r.items.filter((i) => i.back <= now()).map((i) => ({ id: i.id, type: i.type, ...where(p.pos, i) })) : [],
      });
    }
  }
  const close = (r) => { clearInterval(r.timer); rooms.delete(r.code); };
  function finish(r) {
    r.phase = 'end';
    const total = (p) => [...r.players.values()].filter((o) => o === p || mates(o, p)).reduce((n, o) => n + o.score, 0);
    const best = Math.max(...[...r.players.values()].map(total));
    for (const p of r.players.values()) db.prepare('INSERT INTO ar_matches VALUES (?, ?, ?, ?)').run(p.id, p.score, best > 0 && total(p) === best ? 1 : 0, now());
  }
  function tick(r) {
    if (!r) return;
    if (r.phase === 'play') {
      for (const p of r.players.values()) {
        if (p.health <= 0 && p.downUntil <= now()) Object.assign(p, { health: 100, shield: 0, downUntil: 0 });
        // outside the leader's range: health drains, shield does not protect
        else if (p.health > 0 && fix(p) && !p.paused && dist(p.pos, r.center) > r.radius) hurt(p, 4, false);
      }
      if (now() >= r.ends) finish(r);
    }
    if ([...r.players.values()].every((p) => !p.online)) return close(r);
    send(r);
  }
  function hurt(p, n, shielded = true) {
    const soak = shielded ? Math.min(p.shield, n) : 0;
    p.shield -= soak; p.health = Math.max(0, p.health - (n - soak));
    if (p.health === 0) p.downUntil = now() + 20_000;
  }
  function start(r, host) {
    const list = [...r.players.values()];
    if (!active(host)) return 'Wait for accurate GPS, then start.';
    if (list.length < 2 || (r.mode === 'team' && list.length <= r.size)) return r.mode === 'team' ? `Need at least ${r.size + 1} players for two teams.` : 'Need at least 2 players.';
    list.forEach((p, i) => Object.assign(p, { team: r.mode === 'team' ? Math.floor(i / r.size) : null, health: 100, shield: 0, score: 0, coins: 0, medkits: 1, gun: 'pulse', ammo: null, downUntil: 0, healAt: 0 }));
    r.center = { lat: host.pos.lat, lon: host.pos.lon };
    // loot stays at these spots for the whole match
    const types = ['medkit', 'medkit', 'medkit', 'coin', 'coin', 'coin', 'coin', 'coin', 'coin', 'storm', 'storm', 'lance'];
    r.items = types.map((type, id) => ({ id, type, back: 0, ...move(r.center, 12 + (r.radius * .95 - 12) * Math.sqrt(rand()), id * 137.5 + rand() * 40) }));
    r.phase = 'play'; r.ends = now() + MATCH;
    return null;
  }
  function pick(r, p, id) {
    const i = r.items.find((x) => x.id === id);
    if (!i || i.back > now() || dist(p.pos, i) > reach(p)) return 'Too far away.';
    if (i.type === 'medkit') { if (p.medkits >= 3) return 'You can carry 3 medkits.'; p.medkits += 1; }
    else if (i.type === 'coin') { p.coins += 1; p.score += 5; }
    else { p.gun = i.type; p.ammo = GUNS[i.type].ammo; }
    i.back = now() + 60_000; // returns to the same place
    return null;
  }
  // aimed: the opponent whose hitbox the shooter's screen ray met. phone: the ray met a phone seen by the camera
  function fire(r, me, { heading, aimed, phone }) {
    const gun = GUNS[me.gun], turned = (o) => (Number.isFinite(heading) ? off(heading, bear(me.pos, o.pos)) : 0);
    if (now() - me.shot < gun.wait) return null;
    const miss = (result, why) => ({ result, hit: null, why });
    if (r.rule === 'phone' ? !phone : !phone && !aimed) return miss('miss', r.rule === 'phone' ? 'No phone under your aim.' : 'Nothing under your aim.');
    me.shot = now();
    if (me.ammo !== null && --me.ammo <= 0) { me.gun = 'pulse'; me.ammo = null; }
    let target = aimed ? r.players.get(aimed) : null;
    if (aimed) {
      if (!target || target === me || mates(me, target) || target.health <= 0) return miss('miss', 'That is not an opponent.');
      // the position must still be fresh, in range, and roughly where the shooter faces
      if (!active(target) || dist(me.pos, target.pos) > gun.range || (dist(me.pos, target.pos) > 10 && turned(target) > 75)) return miss('lost', `${target.name} moved or lost GPS.`);
    } else {
      target = [...r.players.values()].filter((o) => o !== me && near(me, o)).sort((a, b) => turned(a) - turned(b))[0];
      if (!target) return miss('lost', `No opponent within ${NEAR} m by GPS.`);
    }
    hurt(target, HIT, false); // 5 health per bullet
    me.score += 10 + (target.health === 0 ? 50 : 0);
    return { result: 'hit', hit: target.name, damage: HIT, left: target.health, down: target.health === 0 };
  }
  function leave(uid) {
    const r = roomOf(uid);
    if (!r) return;
    r.players.delete(uid);
    if (!r.players.size) return close(r);
    if (r.host === uid) r.host = r.players.keys().next().value;
    send(r);
  }

  function attach(socket) {
    const uid = socket.userId;
    const reply = (cb, v) => { if (typeof cb === 'function') cb(v); };
    const mine = () => { const r = roomOf(uid); return [r, r?.players.get(uid)]; };
    const can = (r, p) => p && r.phase === 'play' && p.health > 0 && active(p);
    const enter = (r, cb) => {
      if (!r) return reply(cb, { error: 'Arena not found.' });
      let p = r.players.get(uid);
      if (!p) {
        if (!allowed(uid)) return reply(cb, { error: 'Arenas are not available to you right now.' });
        if (r.phase === 'play') return reply(cb, { error: 'That match has already started.' });
        if (r.players.size >= MAX) return reply(cb, { error: 'That arena is full (20 players).' });
        if ([...r.players.keys()].some((id) => blocked(uid, id))) return reply(cb, { error: 'You cannot join that arena.' });
        leave(uid);
        p = { id: uid, name: db.prepare('SELECT username FROM users WHERE id = ?').get(uid)?.username || 'Player', team: null, health: 100, shield: 0, score: 0, coins: 0, medkits: 1, gun: 'pulse', ammo: null, downUntil: 0, healAt: 0, shot: 0, seen: 0, pos: null, paused: false };
        r.players.set(uid, p);
      }
      p.sid = socket.id; p.online = true; r.host ||= uid;
      reply(cb, { code: r.code }); send(r);
    };
    socket.on('tag:create', (opts, cb) => {
      if (!allowed(uid)) return reply(cb, { error: 'Arenas are not available to you right now.' });
      leave(uid);
      let code; do code = String(randomInt(100000, 1000000)); while (rooms.has(code));
      const r = { code, rule: opts?.rule === 'phone' ? 'phone' : 'target', mode: opts?.mode === 'team' ? 'team' : 'battle', size: opts?.size === 4 ? 4 : 2, radius: Math.min(200, Math.max(30, Number(opts?.radius) || 60)), host: null, phase: 'lobby', ends: 0, items: [], center: null, players: new Map() };
      r.timer = setInterval(() => tick(r), 1000);
      rooms.set(code, r);
      enter(r, cb);
    });
    socket.on('tag:join', (code, cb) => enter(rooms.get(String(code)), cb));
    socket.on('tag:start', (cb) => {
      const [r, p] = mine();
      if (!r || r.host !== uid || r.phase === 'play') return;
      reply(cb, { error: start(r, p) }); send(r);
    });
    socket.on('tag:pos', (v) => {
      const [, p] = mine();
      if (!p) return;
      p.paused = v?.paused === true;
      const [lat, lon, accuracy] = [v?.lat, v?.lon, v?.accuracy].map(Number);
      if (p.paused || !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && accuracy >= 0)) { p.pos = null; return; }
      p.pos = { lat, lon, accuracy, speed: Number(v.speed) || 0 }; p.seen = now();
    });
    socket.on('tag:fire', (shot, cb) => {
      const [r, p] = mine();
      if (!can(r, p)) return reply(cb, p && r.phase === 'play' && p.health > 0 ? { result: 'tracking', why: 'Your GPS is not ready, or you are paused.' } : null);
      const heading = typeof shot?.heading === 'number' ? shot.heading : NaN;
      reply(cb, fire(r, p, { heading, aimed: typeof shot?.aimed === 'string' ? shot.aimed : null, phone: shot?.phone === true }));
      send(r);
    });
    socket.on('tag:pick', (id, cb) => { const [r, p] = mine(); if (!can(r, p)) return; reply(cb, { error: pick(r, p, id) }); send(r); });
    socket.on('tag:heal', () => {
      const [r, p] = mine();
      if (!can(r, p) || p.medkits < 1 || p.health >= 100 || p.healAt > now()) return;
      p.medkits -= 1; p.health = Math.min(100, p.health + 40); p.healAt = now() + 5000; send(r);
    });
    socket.on('tag:revive', (id) => {
      const [r, p] = mine(), o = r?.players.get(id);
      if (!can(r, p) || !o || !mates(p, o) || o.health > 0 || !fix(o) || dist(p.pos, o.pos) > reach(p)) return;
      Object.assign(o, { health: 50, downUntil: 0 }); send(r);
    });
    socket.on('tag:leave', () => leave(uid));
    socket.on('disconnect', () => {
      const [r, p] = mine();
      if (!p || p.sid !== socket.id) return;
      if (r.phase !== 'play') return leave(uid);
      p.online = false; p.pos = null; // keep the seat so the player can rejoin
    });
  }
  return { attach, tick: (code) => tick(rooms.get(code)), stop: () => [...rooms.values()].forEach(close) };
}
