import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { lobby } from '../src/arLobby.js';

test('lobby shows only server-recorded progress and hides banned players', () => {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE users (id TEXT, username TEXT, account_status TEXT); CREATE TABLE ar_bans (user_id TEXT); CREATE TABLE ar_matches (user_id TEXT, score INTEGER, won INTEGER, at INTEGER);
    INSERT INTO users VALUES ('a','ann','active'),('b','bo','active'); INSERT INTO ar_matches VALUES ('a',250,1,1),('a',10,0,2),('b',999,1,3); INSERT INTO ar_bans VALUES ('b')`);
  const d = lobby(db, 'a');
  assert.deepEqual(d.stats, { matches: 2, wins: 1, total: 260, best: 250 });
  assert.equal(d.history[0].at, 2);
  assert.equal(d.achievements.find((x) => x.name === 'First win').have, 1);
  assert.deepEqual(d.leaders.map((x) => x.username), ['ann']);
});
