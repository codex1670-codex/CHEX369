import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { initAr, startRun, finishRun, leaderboard } from '../src/arProgress.js';
import * as s from '../src/arSeason.js';

test('missions, events, guilds and bans', () => {
  const db = new Database(':memory:');
  db.exec("CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, account_status TEXT); CREATE TABLE ar_matches (user_id TEXT, score INTEGER, won INTEGER, at INTEGER); INSERT INTO users VALUES ('a','ann','active'),('b','bo','active')");
  initAr(db); s.initSeason(db);
  const now = Date.UTC(2026, 11, 24, 12);
  assert.equal(s.claim(db, 'a', 'daily-play', now), false);
  for (let i = 0; i < 3; i++) finishRun(db, 'a', startRun(db, 'a', 'arena', now - 60_000), { coin: 1 }, now);
  s.setSetting(db, 'event', { name: 'Double', multiplier: 2, ends: now + 1000 });
  assert.equal(s.claim(db, 'a', 'daily-play', now), true);
  assert.equal(s.claim(db, 'a', 'daily-play', now), false);
  assert.equal(s.overview(db, 'a', now).points, 100);
  assert.equal(s.joinGuild(db, 'a', 'Owls', true), null);
  assert.equal(s.joinGuild(db, 'b', 'owls', false), null);
  s.leaveGuild(db, 'a');
  assert.equal(s.overview(db, 'b', now).guild.owner, true);
  s.setBan(db, 'ann', true);
  assert.deepEqual(leaderboard(db).filter((r) => r.username === 'ann'), []);
});
