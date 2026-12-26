import { Router } from 'express';
import db from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { initAr, startRun, finishRun, profile, leaderboard } from '../arProgress.js';
import { createArRooms } from '../arRooms.js';
import * as season from '../arSeason.js';
import { lobby } from '../arLobby.js';
import { createArTag } from '../arTag.js';
import { isMaster } from '../admin.js';

initAr(db);
season.initSeason(db);
let rooms;
// called once from index.js, which owns the Socket.IO server
export const initArRooms = (io) => {
  rooms = createArRooms({ db, io, allowed: (uid) => season.setting(db, 'squad', true) && !season.isBanned(db, uid) });
  const tag = createArTag({ db, io, allowed: (uid) => !season.isBanned(db, uid) });
  return { attach: (socket) => { rooms.attach(socket); tag.attach(socket); } };
};
const router = Router();
router.use(requireAuth);
const bad = (res, message) => res.status(400).json({ error: { code: 'BAD_REQUEST', message } });
router.post('/start', (req, res) => {
  const runId = startRun(db, req.userId, req.body?.mode);
  return runId ? res.json({ runId }) : bad(res, 'Unknown game mode.');
});
router.post('/finish', (req, res) => {
  const result = finishRun(db, req.userId, req.body?.runId, req.body?.counts);
  return result ? res.json({ ...result, me: profile(db, req.userId), top: leaderboard(db) }) : bad(res, 'This game was already saved or does not exist.');
});
router.get('/record', (req, res) => res.json(rooms.record(req.userId)));
const ok = (res) => res.json({ ok: true });
router.get('/lobby', (req, res) => res.json(lobby(db, req.userId)));
router.get('/season', (req, res) => res.json(season.overview(db, req.userId)));
router.post('/claim', (req, res) => (season.claim(db, req.userId, req.body?.id) ? ok(res) : bad(res, 'That reward is not ready.')));
router.post('/guild/join', (req, res) => { const e = season.joinGuild(db, req.userId, req.body?.name, req.body?.create === true); return e ? bad(res, e) : ok(res); });
router.post('/guild/leave', (req, res) => { season.leaveGuild(db, req.userId); ok(res); });
router.post('/guild/notice', (req, res) => { season.postNotice(db, req.userId, req.body?.text); ok(res); });

const master = (req, res, next) => (isMaster(req.userId) ? next() : res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Master account only.' } }));
router.get('/admin', master, (_req, res) => res.json(season.adminStats(db)));
router.post('/admin/event', master, (req, res) => {
  const hours = Math.min(168, Math.max(0, Number(req.body?.hours) || 0));
  season.setSetting(db, 'event', { name: String(req.body?.name || 'Event').slice(0, 40), multiplier: Math.min(3, Math.max(1, Math.floor(Number(req.body?.multiplier) || 1))), ends: Date.now() + hours * 3_600_000 });
  ok(res);
});
router.post('/admin/squad', master, (req, res) => { season.setSetting(db, 'squad', req.body?.on === true); ok(res); });
router.post('/admin/ban', master, (req, res) => (season.setBan(db, req.body?.username, req.body?.banned === true) ? ok(res) : bad(res, 'User not found.')));
export default router;
