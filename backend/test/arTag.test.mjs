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

test('a hit needs a detected phone and a nearby opponent, and costs 5 HP', () => {
  const { tag, client, sent, t } = setup();
  const a = client('a'), b = client('b');
  const { code } = a('tag:create', {}); b('tag:join', code);
  a('tag:pos', at(0)); b('tag:pos', at(4)); a('tag:start');
  assert.equal(a('tag:fire', 0, false).hit, null);
  assert.equal(sent.b.you.health, 100);
  assert.deepEqual([a('tag:fire', 0, true).damage, sent.b.you.health], [5, 95]);
  for (let i = 0; i < 19; i++) { t.time += 600; a('tag:pos', at(0)); b('tag:pos', at(4)); a('tag:fire', null, true); }
  assert.equal(sent.b.you.health, 0);
  tag.stop();
  const far = setup(); const x = far.client('x'), y = far.client('y');
  const room = x('tag:create', {}).code; y('tag:join', room);
  x('tag:pos', at(0)); y('tag:pos', at(80)); x('tag:start');
  assert.match(x('tag:fire', 0, true).why, /within 30 m/);
  far.tag.stop();
});

test('loot, range drain, teams and the 20 player limit', () => {
  const { tag, client, sent, t } = setup();
  const all = ['a', 'b', 'c'].map((id) => client(id));
  const { code } = all[0]('tag:create', { mode: 'team', size: 2, radius: 50 }); all[1]('tag:join', code);
  all[0]('tag:pos', at(0));
  assert.ok(all[0]('tag:start').error);
  all[2]('tag:join', code);
  all.forEach((c, i) => c('tag:pos', at(i * 8)));
  assert.equal(all[0]('tag:start').error, null);
  assert.ok(all[0]('tag:pick', 0).error);
  all[0]('tag:fire', 0, true);
  assert.equal(sent.b.you.health, 100, 'teammate is safe');
  assert.equal(sent.c.you.health, 95);
  all[0]('tag:pos', at(12));
  assert.equal(all[0]('tag:pick', 0).error, null);
  t.time += 1000; all[2]('tag:pos', at(80)); tag.tick(code);
  assert.equal(sent.c.you.health, 91);
  tag.stop();
  const x = setup(); const host = x.client('h'); const room = host('tag:create', {}).code;
  for (let i = 1; i < 20; i++) assert.ok(x.client(`p${i}`)('tag:join', room).code);
  assert.ok(x.client('late')('tag:join', room).error);
  x.tag.stop();
});
