import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { createArRooms } from '../src/arRooms.js';

test('squad match: join, ready, server pickups, reconnect, saved rewards', () => {
  const db = new Database(':memory:');
  db.exec("CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT); CREATE TABLE blocks (blocker_id TEXT, blocked_id TEXT); INSERT INTO users VALUES ('a','ann'),('b','bo'),('c','cy'); INSERT INTO blocks VALUES ('a','c')");
  let time = 0, state;
  const rooms = createArRooms({ db, io: { to: () => ({ emit: (_e, s) => { state = s; } }) }, now: () => time, rand: () => .5 });
  const client = (id, sid = id) => {
    const on = {};
    rooms.attach({ userId: id, id: sid, on: (e, f) => { on[e] = f; }, join() {}, leave() {} });
    return (e, ...args) => { let out; on[e](...args, (r) => { out = r; }); return out; };
  };
  const a = client('a'), b = client('b'), c = client('c');
  const { room } = a('ar:create');
  assert.ok(c('ar:join', room.code).error, 'blocked user cannot join');
  assert.equal(b('ar:join', room.code).room.players.length, 2);
  a('ar:ready'); b('ar:ready');
  assert.equal(state.phase, 'countdown');
  time = 3000; rooms.tick(room.code);
  assert.equal(state.phase, 'play');
  b('disconnect');
  assert.equal(client('b', 'b2')('ar:join', room.code).room.players.length, 2);
  a('ar:input', { x: 999, z: 999 });
  for (let i = 0; i < 30; i++) { time += 100; rooms.tick(room.code); }
  assert.ok(state.players[0].score > 0, 'walked into items at the centre');
  time = 100_000; rooms.tick(room.code);
  assert.equal(state.phase, 'end');
  assert.equal(rooms.record('a').wins, 1);
  assert.ok(rooms.record('a').items.length);
  rooms.stop();
});
