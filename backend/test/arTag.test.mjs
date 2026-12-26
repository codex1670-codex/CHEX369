import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { createArTag } from '../src/arTag.js';

function setup() {
  const db = new Database(':memory:');
  db.exec('CREATE TABLE users (id TEXT, username TEXT); CREATE TABLE blocks (blocker_id TEXT, blocked_id TEXT); CREATE TABLE ar_matches (user_id TEXT, score INTEGER, won INTEGER, at INTEGER)');
  const sent = {}, t = { time: 1000 };
  const tag = createArTag({ db, now: () => t.time, rand: () => 0, io: { to: (sid) => ({ emit: (_e, s) => { sent[sid] = s; } }) } });
  const client = (id) => { const on = {}; tag.attach({ userId: id, id, on: (e, f) => { on[e] = f; } }); return (e, ...a) => { let out; on[e](...a, (r) => { out = r; }); return out; }; };
  return { tag, client, sent, t };
}
const at = (north) => ({ lat: 10 + north / 111195, lon: 20, accuracy: 5 });

test('battle: range drain, fixed loot, pick only when near, shooting', () => {
  const { tag, client, sent, t } = setup();
  const a = client('a'), b = client('b');
  const { code } = a('tag:create', { radius: 50 }); b('tag:join', code);
  a('tag:pos', at(0)); b('tag:pos', at(22)); a('tag:start');
  assert.equal(sent.a.items.length, 12);
  assert.ok(!JSON.stringify(sent.a).includes('"lat"'), 'no coordinates are sent');
  assert.ok(a('tag:pick', 0).error, 'too far from the start point');
  a('tag:fire', 0);
  assert.equal(sent.b.you.shield, 5);
  b('tag:pos', at(80)); t.time += 1000; a('tag:pos', at(0)); b('tag:pos', at(80)); tag.tick(code);
  assert.equal(sent.b.you.health, 96, 'outside the range loses health');
  // walk onto a medkit: item 0 is 12 m due north
  a('tag:pos', at(12));
  assert.equal(a('tag:pick', 0).error, null);
  assert.equal(sent.a.you.medkits, 2);
  assert.ok(!sent.a.items.some((i) => i.id === 0));
  tag.stop();
});

test('duo: needs two teams, no friendly fire, 20 player limit', () => {
  const { tag, client, sent, t } = setup();
  const all = ['a', 'b', 'c'].map((id) => client(id));
  const { code } = all[0]('tag:create', { mode: 'team', size: 2 }); all[1]('tag:join', code);
  all[0]('tag:pos', at(0));
  assert.ok(all[0]('tag:start').error);
  all[2]('tag:join', code);
  all.forEach((c, i) => c('tag:pos', at(i * 20)));
  assert.equal(all[0]('tag:start').error, null);
  t.time += 1000; all.forEach((c, i) => c('tag:pos', at(i * 20)));
  all[0]('tag:fire', 0);
  assert.equal(sent.b.you.shield, 25, 'teammate is safe');
  assert.equal(sent.c.you.shield, 5);
  tag.stop();
  const x = setup(); const host = x.client('h'); const room = host('tag:create', {}).code;
  for (let i = 1; i < 20; i++) assert.ok(x.client(`p${i}`)('tag:join', room).code);
  assert.ok(x.client('late')('tag:join', room).error);
  x.tag.stop();
});

test('close players with rough GPS can still hit, and misses say why', () => {
  const { tag, client, sent, t } = setup();
  const a = client('a'), b = client('b');
  const { code } = a('tag:create', {}); b('tag:join', code);
  const rough = (n) => ({ ...at(n), accuracy: 25 });
  a('tag:pos', rough(0)); b('tag:pos', rough(4)); a('tag:start');
  assert.ok(a('tag:fire', 60).hit, 'aim is forgiving up close');
  t.time += 600;
  const second = a('tag:fire', 0);
  assert.deepEqual([second.damage, second.left, sent.b.you.health], [20, 85, 85]);
  t.time += 600; b('tag:pos', rough(30)); a('tag:pos', rough(0));
  assert.match(a('tag:fire', 180).why, /Turn 180/);
  tag.stop();
});
