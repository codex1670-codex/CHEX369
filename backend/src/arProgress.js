// AR Survival progress. The server times each game and computes XP itself. No coins are awarded:
// the camera game runs on the phone, so item counts can only be limit-checked, not proven.
import { randomUUID } from 'node:crypto';
const XP = { medkit: 5, shield: 5, energy: 3, coin: 10, supply: 20, star: 50 };
const MODES = ['training', 'hunt', 'survival', 'arena'];

export function initAr(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS ar_runs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    mode TEXT NOT NULL, started_at INTEGER NOT NULL, finished_at INTEGER, items INTEGER NOT NULL DEFAULT 0, xp INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS ar_bans (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE);
    CREATE INDEX IF NOT EXISTS ar_runs_user ON ar_runs (user_id, finished_at)`);
}
export function startRun(db, userId, mode, now = Date.now()) {
  if (!MODES.includes(mode)) return null;
  db.prepare('DELETE FROM ar_runs WHERE user_id = ? AND finished_at IS NULL').run(userId); // one open game at a time
  const id = randomUUID();
  db.prepare('INSERT INTO ar_runs (id, user_id, mode, started_at) VALUES (?, ?, ?, ?)').run(id, userId, mode, now);
  return id;
}
export function finishRun(db, userId, runId, counts, now = Date.now()) {
  const run = db.prepare('SELECT * FROM ar_runs WHERE id = ? AND user_id = ? AND finished_at IS NULL').get(String(runId), userId);
  if (!run) return null;
  // the game places at most one item every 1.2 s, and a game counts for at most 30 minutes
  let left = Math.floor(Math.min(now - run.started_at, 30 * 60_000) / 1200), items = 0, xp = 0;
  for (const type of Object.keys(XP)) {
    const n = Math.min(left, Math.max(0, Math.floor(Number(counts?.[type]) || 0)));
    left -= n; items += n; xp += n * XP[type];
  }
  db.prepare('UPDATE ar_runs SET finished_at = ?, items = ?, xp = ? WHERE id = ?').run(now, items, xp, run.id);
  return { items, xp };
}
export function profile(db, userId) {
  const t = db.prepare('SELECT COALESCE(SUM(xp),0) xp, COUNT(*) games FROM ar_runs WHERE user_id = ? AND finished_at IS NOT NULL').get(userId);
  return { ...t, level: 1 + Math.floor(t.xp / 500) };
}
export const leaderboard = (db) => db.prepare(`SELECT u.username, SUM(r.xp) xp FROM ar_runs r JOIN users u ON u.id = r.user_id
  WHERE r.finished_at IS NOT NULL AND u.account_status = 'active' AND u.id NOT IN (SELECT user_id FROM ar_bans) GROUP BY r.user_id HAVING xp > 0 ORDER BY xp DESC LIMIT 10`).all();
