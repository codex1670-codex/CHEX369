// Arena lobby data. Everything is computed from match records the server wrote itself.
const ACHIEVEMENTS = [
  ['First match', (t) => [t.matches, 1]], ['First win', (t) => [t.wins, 1]], ['Arena regular: 10 matches', (t) => [t.matches, 10]],
  ['Champion: 10 wins', (t) => [t.wins, 10]], ['Sharpshooter: 500 total score', (t) => [t.total, 500]], ['Elite: 200 in one match', (t) => [t.best, 200]],
];
export function lobby(db, uid) {
  const t = db.prepare('SELECT COUNT(*) matches, COALESCE(SUM(won),0) wins, COALESCE(SUM(score),0) total, COALESCE(MAX(score),0) best FROM ar_matches WHERE user_id = ?').get(uid);
  return {
    name: db.prepare('SELECT username FROM users WHERE id = ?').get(uid)?.username || 'Player',
    stats: t,
    history: db.prepare('SELECT score, won, at FROM ar_matches WHERE user_id = ? ORDER BY at DESC LIMIT 10').all(uid),
    achievements: ACHIEVEMENTS.map(([name, of]) => { const [have, need] = of(t); return { name, have: Math.min(have, need), need }; }),
    leaders: db.prepare(`SELECT u.username, SUM(m.won) wins, SUM(m.score) score FROM ar_matches m JOIN users u ON u.id = m.user_id
      WHERE u.account_status = 'active' AND u.id NOT IN (SELECT user_id FROM ar_bans) GROUP BY m.user_id ORDER BY wins DESC, score DESC LIMIT 10`).all(),
  };
}
