// CHEX Home: shared AR rooms. Item positions are relative to two real floor points the users tap.
import { Router } from 'express';
import { randomBytes, randomUUID } from 'crypto';
import db from '../db.js';
import { requireAuth } from '../middleware/auth.js';

db.exec(`CREATE TABLE IF NOT EXISTS home_rooms (id TEXT PRIMARY KEY, owner TEXT, name TEXT, code TEXT UNIQUE);
CREATE TABLE IF NOT EXISTS home_members (room TEXT, user TEXT, PRIMARY KEY (room, user));
CREATE TABLE IF NOT EXISTS home_items (id TEXT PRIMARY KEY, room TEXT, data TEXT, version INTEGER)`);

const router = Router();
router.use(requireAuth);
const fail = (res, status, message) => res.status(status).json({ error: { code: 'HOME', message } });
const member = (req) => db.prepare('SELECT 1 FROM home_members WHERE room=? AND user=?').get(req.params.id, req.userId);
const join = (room, user) => db.prepare('INSERT OR IGNORE INTO home_members VALUES (?,?)').run(room, user);
const num = (v, min, max) => Math.min(max, Math.max(min, Number(v) || 0));
const clean = (d = {}) => ({
  type: ['sofa', 'chair', 'table', 'lamp', 'plant', 'tv'].includes(d.type) ? d.type : 'table',
  x: num(d.x, -30, 30), y: num(d.y, -5, 5), z: num(d.z, -30, 30),
  ry: num(d.ry, -1000, 1000), s: num(d.s ?? 1, 0.25, 3),
  color: /^#[0-9a-f]{6}$/i.test(d.color) ? d.color : '#8a7f72',
  on: !!d.on, power: num(d.power ?? 6, 0, 20),
});

router.get('/rooms', (req, res) => res.json({ rooms: db.prepare(
  'SELECT r.id, r.name, r.code, r.owner=m.user AS mine FROM home_rooms r JOIN home_members m ON m.room=r.id WHERE m.user=?').all(req.userId) }));
router.post('/rooms', (req, res) => {
  const room = { id: randomUUID(), name: String(req.body?.name || 'My home').slice(0, 40), code: randomBytes(5).toString('hex') };
  db.prepare('INSERT INTO home_rooms VALUES (?,?,?,?)').run(room.id, req.userId, room.name, room.code);
  join(room.id, req.userId);
  res.json({ room: { ...room, mine: 1 } });
});
router.patch('/rooms/:id', (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 40);
  if (!name) return fail(res, 400, 'Enter a name.');
  const r = db.prepare('UPDATE home_rooms SET name=? WHERE id=? AND owner=?').run(name, req.params.id, req.userId);
  if (!r.changes) return fail(res, 403, 'Only the owner can rename this home.');
  res.json({ name });
});
router.delete('/rooms/:id', (req, res) => {
  const { id } = req.params;
  const mine = db.prepare('SELECT 1 FROM home_rooms WHERE id=? AND owner=?').get(id, req.userId);
  if (!mine) db.prepare('DELETE FROM home_members WHERE room=? AND user=?').run(id, req.userId); // members just leave
  else for (const q of ['home_items WHERE room', 'home_members WHERE room', 'home_rooms WHERE id']) db.prepare(`DELETE FROM ${q}=?`).run(id);
  res.json({ ok: true });
});
router.post('/join', (req, res) => {
  const room = db.prepare('SELECT id, name, code FROM home_rooms WHERE code=?').get(String(req.body?.code || '').trim().toLowerCase());
  if (!room) return fail(res, 404, 'No home has that code.');
  join(room.id, req.userId);
  res.json({ room });
});
router.get('/rooms/:id/items', (req, res) => {
  if (!member(req)) return fail(res, 403, 'You do not have access to this home.');
  res.json({ items: db.prepare('SELECT id, data, version FROM home_items WHERE room=?').all(req.params.id)
    .map((r) => ({ id: r.id, version: r.version, ...JSON.parse(r.data) })) });
});
router.put('/rooms/:id/items/:item', (req, res) => {
  if (!member(req)) return fail(res, 403, 'You do not have access to this home.');
  const { id, item } = req.params;
  if (!/^[\w-]{8,40}$/.test(item)) return fail(res, 400, 'Bad item id.');
  const old = db.prepare('SELECT room, version FROM home_items WHERE id=?').get(item);
  if (old && old.room !== id) return fail(res, 403, 'Item belongs to another home.');
  if ((old?.version || 0) !== (req.body?.version || 0)) return fail(res, 409, 'Someone else changed this first.');
  if (!old && db.prepare('SELECT COUNT(*) n FROM home_items WHERE room=?').get(id).n >= 100) return fail(res, 400, 'This home is full.');
  const version = (old?.version || 0) + 1;
  db.prepare('INSERT OR REPLACE INTO home_items VALUES (?,?,?,?)').run(item, id, JSON.stringify(clean(req.body)), version);
  res.json({ version });
});
router.delete('/rooms/:id/items/:item', (req, res) => {
  if (!member(req)) return fail(res, 403, 'You do not have access to this home.');
  db.prepare('DELETE FROM home_items WHERE id=? AND room=?').run(req.params.item, req.params.id);
  res.json({ ok: true });
});
export default router;
