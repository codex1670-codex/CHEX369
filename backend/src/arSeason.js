// Guilds, missions, events, season rewards and AR moderation. All progress is counted from server records.
import { randomUUID } from 'node:crypto';
const DAY = 86_400_000;
const MISSIONS = [
  { id: 'daily-play', name: 'Finish 3 games today', days: 1, goal: 3, points: 50 },
  { id: 'daily-win', name: 'Win a squad match today', days: 1, goal: 1, points: 80, wins: true },
  { id: 'weekly-play', name: 'Finish 15 games this week', days: 7, goal: 15, points: 250 },
];
const TIERS = [[100, 'Spark badge'], [400, 'Ember title'], [1000, 'Nova title'], [2500, 'Zenith title']]; // free, cosmetic only
const periodStart = (days, now) => (days === 1 ? Math.floor(now / DAY) * DAY : Math.floor((now / DAY + 3) / 7) * 7 * DAY - 3 * DAY); // weeks start Monday, UTC
const seasonOf = (now) => { const d = new Date(now); return `${d.getUTCFullYear()}-Q${Math.floor(d.getUTCMonth() / 3) + 1}`; };

export function initSeason(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS ar_guilds (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, owner_id TEXT NOT NULL, notice TEXT NOT NULL DEFAULT '');
    CREATE TABLE IF NOT EXISTS ar_guild_members (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, guild_id TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS ar_claims (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, key TEXT NOT NULL, season TEXT NOT NULL, points INTEGER NOT NULL, PRIMARY KEY (user_id, key));
    CREATE TABLE IF NOT EXISTS ar_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS ar_bans (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE)`);
}
export const setting = (db, key, fallback) => { const r = db.prepare('SELECT value FROM ar_settings WHERE key = ?').get(key); return r ? JSON.parse(r.value) : fallback; };
export const setSetting = (db, key, value) => db.prepare('INSERT INTO ar_settings VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));
export const isBanned = (db, uid) => !!db.prepare('SELECT 1 FROM ar_bans WHERE user_id = ?').get(uid);
const activeEvent = (db, now) => { const e = setting(db, 'event', null); return e && e.ends > now ? e : null; };

export function missions(db, uid, now = Date.now()) {
  return MISSIONS.map((m) => {
    const from = periodStart(m.days, now), key = `${m.id}:${from}`;
    const count = m.wins
      ? db.prepare('SELECT COUNT(*) n FROM ar_matches WHERE user_id = ? AND won = 1 AND at >= ?').get(uid, from).n
      // solo games shorter than 30 seconds do not count
      : db.prepare('SELECT COUNT(*) n FROM ar_runs WHERE user_id = ? AND finished_at >= ? AND finished_at - started_at >= 30000').get(uid, from).n
        + db.prepare('SELECT COUNT(*) n FROM ar_matches WHERE user_id = ? AND at >= ?').get(uid, from).n;
    return { id: m.id, key, name: m.name, goal: m.goal, points: m.points, done: Math.min(count, m.goal), claimed: !!db.prepare('SELECT 1 FROM ar_claims WHERE user_id = ? AND key = ?').get(uid, key) };
  });
}
export function claim(db, uid, id, now = Date.now()) {
  const m = missions(db, uid, now).find((x) => x.id === id);
  if (!m || m.claimed || m.done < m.goal || isBanned(db, uid)) return false;
  const points = m.points * (activeEvent(db, now)?.multiplier || 1);
  return db.prepare('INSERT OR IGNORE INTO ar_claims VALUES (?, ?, ?, ?)').run(uid, m.key, seasonOf(now), points).changes === 1;
}
export function overview(db, uid, now = Date.now()) {
  const season = seasonOf(now);
  const points = db.prepare('SELECT COALESCE(SUM(points),0) p FROM ar_claims WHERE user_id = ? AND season = ?').get(uid, season).p;
  const guild = db.prepare('SELECT g.* FROM ar_guilds g JOIN ar_guild_members m ON m.guild_id = g.id WHERE m.user_id = ?').get(uid);
  return {
    season, points, rewards: TIERS.map(([need, name]) => ({ need, name, unlocked: points >= need })),
    missions: missions(db, uid, now), event: activeEvent(db, now),
    guild: guild && { name: guild.name, notice: guild.notice, owner: guild.owner_id === uid,
      members: db.prepare('SELECT u.username FROM ar_guild_members m JOIN users u ON u.id = m.user_id WHERE m.guild_id = ?').all(guild.id).map((r) => r.username) },
    guildTop: db.prepare(`SELECT g.name, COALESCE(SUM(c.points),0) points FROM ar_guilds g JOIN ar_guild_members m ON m.guild_id = g.id
      LEFT JOIN ar_claims c ON c.user_id = m.user_id AND c.season = ? GROUP BY g.id ORDER BY points DESC LIMIT 10`).all(season),
  };
}
const inGuild = (db, uid) => db.prepare('SELECT guild_id FROM ar_guild_members WHERE user_id = ?').get(uid);
export function joinGuild(db, uid, rawName, create) {
  const name = String(rawName || '').trim();
  if (!/^[\p{L}\p{N} _-]{3,20}$/u.test(name)) return 'Use 3 to 20 letters or numbers.';
  if (inGuild(db, uid)) return 'Leave your current guild first.';
  let g = db.prepare('SELECT id FROM ar_guilds WHERE name = ?').get(name);
  if (create) {
    if (g) return 'That name is taken.';
    g = { id: randomUUID() };
    db.prepare('INSERT INTO ar_guilds (id, name, owner_id) VALUES (?, ?, ?)').run(g.id, name, uid);
  } else if (!g) return 'Guild not found.';
  else if (db.prepare('SELECT COUNT(*) n FROM ar_guild_members WHERE guild_id = ?').get(g.id).n >= 30) return 'That guild is full.';
  db.prepare('INSERT INTO ar_guild_members VALUES (?, ?)').run(uid, g.id);
  return null;
}
export function leaveGuild(db, uid) {
  const m = inGuild(db, uid);
  if (!m) return;
  db.prepare('DELETE FROM ar_guild_members WHERE user_id = ?').run(uid);
  const next = db.prepare('SELECT user_id FROM ar_guild_members WHERE guild_id = ?').get(m.guild_id);
  if (!next) db.prepare('DELETE FROM ar_guilds WHERE id = ?').run(m.guild_id);
  else db.prepare('UPDATE ar_guilds SET owner_id = ? WHERE id = ? AND owner_id = ?').run(next.user_id, m.guild_id, uid);
}
export const postNotice = (db, uid, text) => db.prepare('UPDATE ar_guilds SET notice = ? WHERE owner_id = ?').run(String(text || '').slice(0, 140), uid);

export function adminStats(db, now = Date.now()) {
  const one = (sql, ...a) => db.prepare(sql).get(...a).n;
  return {
    games24h: one('SELECT COUNT(*) n FROM ar_runs WHERE finished_at >= ?', now - DAY),
    matches24h: one('SELECT COUNT(*) n FROM ar_matches WHERE at >= ?', now - DAY),
    guilds: one('SELECT COUNT(*) n FROM ar_guilds'),
    squad: setting(db, 'squad', true),
    // solo games that collected close to the server's limit
    suspicious: db.prepare(`SELECT u.username, r.items, (r.finished_at - r.started_at) / 1000 seconds FROM ar_runs r JOIN users u ON u.id = r.user_id
      WHERE r.items >= 30 AND r.items * 1200 >= (r.finished_at - r.started_at) * 0.9 ORDER BY r.finished_at DESC LIMIT 20`).all(),
  };
}
export function setBan(db, username, banned) {
  const u = db.prepare('SELECT id FROM users WHERE username = ?').get(String(username));
  if (!u) return false;
  db.prepare(banned ? 'INSERT OR IGNORE INTO ar_bans VALUES (?)' : 'DELETE FROM ar_bans WHERE user_id = ?').run(u.id);
  return true;
}
