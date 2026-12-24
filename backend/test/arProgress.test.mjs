import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { initAr, startRun, finishRun, profile, leaderboard } from '../src/arProgress.js';

test('AR progress is limited, saved once and private to its owner', () => {
  const db = new Database(':memory:');
  db.exec("CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, account_status TEXT); INSERT INTO users VALUES ('a','ann','active'),('b','bo','active')");
  initAr(db);
  assert.equal(startRun(db, 'a', 'nope'), null);
  const run = startRun(db, 'a', 'hunt', 0);
  assert.equal(finishRun(db, 'b', run, { coin: 1 }, 60_000), null);
  assert.deepEqual(finishRun(db, 'a', run, { coin: 999999, fake: 5 }, 12_000), { items: 10, xp: 100 });
  assert.equal(finishRun(db, 'a', run, { coin: 1 }, 60_000), null);
  assert.equal(profile(db, 'a').xp, 100);
  assert.deepEqual(leaderboard(db), [{ username: 'ann', xp: 100 }]);
});
