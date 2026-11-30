// Performance work: statement cache, reel_likes index, response compression, upload cache headers.
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nexa-perf-'));
process.env.NEXA_DB_PATH = path.join(tmp, 'perf.db');
process.env.PORT = '0';

const { default: db, stmt } = await import('../src/db.js');
const { reelDTO } = await import('../src/routes/reels.js');
const bcrypt = (await import('bcryptjs')).default;

const mk = (name) => {
  db.prepare('INSERT INTO users (id, username, email, password_hash, display_name) VALUES (?,?,?,?,?)')
    .run(`id-${name}`, name, `${name}@x.com`, bcrypt.hashSync('pw123456', 4), name);
  return `id-${name}`;
};

test('stmt() returns the same prepared statement for the same SQL (prepared once)', () => {
  const a = stmt('SELECT COUNT(*) c FROM users');
  const b = stmt('SELECT COUNT(*) c FROM users');
  assert.equal(a, b);
  assert.notEqual(a, stmt('SELECT COUNT(*) c FROM posts'));
});

test('reel like-counts use an index instead of scanning every like', () => {
  const idx = db.prepare("PRAGMA index_list('reel_likes')").all().map(i => i.name);
  assert.ok(idx.includes('idx_reel_likes_reel'), 'index on reel_likes(reel_id) exists');
  const plan = db.prepare('EXPLAIN QUERY PLAN SELECT COUNT(*) c FROM reel_likes WHERE reel_id = ?').all('x').map(r => r.detail).join(' | ');
  assert.match(plan, /USING (COVERING )?INDEX/i);
  assert.doesNotMatch(plan, /SCAN reel_likes(?! USING)/i);
});

test('reelDTO output is unchanged by the statement cache (counts, liked/saved flags, repeat calls)', () => {
  const author = mk('ra'), fan = mk('rf');
  db.prepare("INSERT INTO reels (id, user_id, video_url, caption) VALUES ('r1', ?, '/uploads/r.mp4', 'cap')").run(author);
  db.prepare("INSERT INTO reel_likes (user_id, reel_id) VALUES (?, 'r1')").run(fan);
  db.prepare("INSERT INTO saved_reels (user_id, reel_id) VALUES (?, 'r1')").run(fan);
  const row = db.prepare("SELECT * FROM reels WHERE id = 'r1'").get();
  const forFan = reelDTO(row, fan);
  assert.equal(forFan.likeCount, 1); assert.equal(forFan.likedByMe, true); assert.equal(forFan.savedByMe, true);
  const forAuthor = reelDTO(row, author);
  assert.equal(forAuthor.likedByMe, false); assert.equal(forAuthor.savedByMe, false);
  // a change after the first (cached) call is still seen: statements are cached, results are not
  db.prepare("DELETE FROM reel_likes WHERE reel_id = 'r1'").run();
  assert.equal(reelDTO(row, fan).likeCount, 0);
});

const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });

test('server: compresses text, skips tiny bodies, caches UUID uploads forever and others briefly', async (t) => {
  const uploads = path.join(tmp, 'uploads'); fs.mkdirSync(uploads, { recursive: true });
  const big = 'hello feed '.repeat(2000);
  const uuidName = '3f2b8c1e-9a47-4d5e-8b6a-1c2d3e4f5a6b.txt';
  fs.writeFileSync(path.join(uploads, uuidName), big);
  fs.writeFileSync(path.join(uploads, 'plain.txt'), big);
  const port = await freePort();
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/index.js'], {
    cwd: path.join(path.dirname(fileURLToPath(import.meta.url)), '..'),
    env: { ...process.env, PORT: String(port), NEXA_DB_PATH: path.join(tmp, 'srv.db'), NEXA_UPLOADS_DIR: uploads, NODE_ENV: 'test' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => child.kill('SIGKILL'));
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('server did not start')), 30000);
    child.stdout.on('data', (d) => { if (String(d).includes('listening')) { clearTimeout(timer); resolve(); } });
    child.on('exit', (c) => reject(new Error(`server exited ${c}`)));
  });
  const get = (p, enc = 'gzip') => fetch(`http://127.0.0.1:${port}${p}`, { headers: { 'accept-encoding': enc } });

  const imm = await get(`/uploads/${uuidName}`);
  assert.equal(imm.status, 200);
  assert.match(imm.headers.get('cache-control'), /max-age=31536000.*immutable/);
  assert.equal(imm.headers.get('content-encoding'), 'gzip');
  assert.equal(await imm.text(), big);                       // round-trips intact

  const plain = await get('/uploads/plain.txt');
  assert.match(plain.headers.get('cache-control'), /max-age=300/);
  assert.doesNotMatch(plain.headers.get('cache-control'), /immutable/);

  const noEnc = await get(`/uploads/${uuidName}`, 'identity');
  assert.equal(noEnc.headers.get('content-encoding'), null); // clients that don't ask get plain bytes

  const health = await get('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.headers.get('content-encoding'), null); // under the 1 KB threshold: not worth compressing
  assert.ok(gzipSync(big).length < big.length / 10);
});
