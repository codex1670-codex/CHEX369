import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { createArTag } from '../src/arTag.js';

test('location tag: aim, range, privacy and the 20 player limit', () => {
  const db = new Database(':memory:');
  db.exec('CREATE TABLE users (id TEXT, username TEXT); CREATE TABLE blocks (blocker_id TEXT, blocked_id TEXT); CREATE TABLE ar_matches (user_id TEXT, score INTEGER, won INTEGER, at INTEGER)');
  let time = 1000; const sent = {};
  const tag = createArTag({ db, io: { to: (sid) => ({ emit: (_e, s) => { sent[sid] = s; } }) }, now: () => time });
  const client = (id) => { const on = {}; tag.attach({ userId: id, id, on: (e, f) => { on[e] = f; } }); return (e, ...a) => { let out; on[e](...a, (r) => { out = r; }); return out; }; };
  const a = client('a'), b = client('b');
  const { code } = a('tag:create'); b('tag:join', code); a('tag:start');
  a('tag:pos', { lat: 10, lon: 20, accuracy: 5 }); b('tag:pos', { lat: 10.0002, lon: 20, accuracy: 5 }); // about 22 m north
  assert.equal(a('tag:fire', 180).hit, null, 'facing away misses');
  time += 900;
  assert.ok(a('tag:fire', 2).hit);
  assert.equal(a('tag:fire', 2), null, 'cooldown');
  assert.equal(sent.b.you.shield, 30);
  assert.ok(!JSON.stringify(sent.a).includes('10.0002'), 'coordinates are never sent');
  for (let i = 0; i < 18; i++) assert.ok(client(`p${i}`)('tag:join', code).code);
  assert.ok(client('late')('tag:join', code).error);
  tag.stop();
});
