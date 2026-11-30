import { Router } from 'express';
import fs from 'fs';
import { requireAuth } from '../middleware/auth.js';
import * as duo from '../duosync.js';

// Every route here requires a NORMAL login (requireAuth) and acts on the caller's OWN link. A DuoSync view session
// is refused for the whole /duosync prefix by the request gate (see duosyncSession.js viewPolicy), so nobody can
// manage — or create — a connection while looking at somebody else's account.
const router = Router();
const io = (req) => req.app.get('io');
const send = (res, err) => {
  if (err instanceof duo.DuoSyncError) return res.status(err.status).json({ error: { code: err.code, message: err.message } });
  console.error('[duosync] unexpected error:', err);
  return res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Something went wrong. Please try again.' } });
};
const guard = (fn) => (req, res) => { try { fn(req, res); } catch (err) { send(res, err); } };

// Where am I? Link status, both consents, partner, live partner state, and whether a code of mine is waiting.
router.get('/status', requireAuth, guard((req, res) => res.json(duo.statusFor(req.userId))));

// Step 1 (person A): create a one-time code. A must tick the consent box (consent: true).
router.post('/code', requireAuth, guard((req, res) => res.status(201).json(duo.createCode(req.userId, { consent: req.body?.consent }))));
router.delete('/code', requireAuth, guard((req, res) => { duo.cancelCode(req.userId); res.json({ ok: true }); }));

// Step 2 (person B): enter the code and consent. This only sends a REQUEST to A.
router.post('/connect', requireAuth, guard((req, res) => {
  const link = duo.redeemCode(req.userId, req.body?.code, { consent: req.body?.consent, io: io(req) });
  res.status(202).json({ ok: true, ...duo.statusFor(req.userId), requestedAt: link.created_at });
}));

// Step 3 (person A): approve the specific person who entered the code — now both have consented.
router.post('/accept', requireAuth, guard((req, res) => {
  duo.acceptLink(req.userId, { consent: req.body?.consent, io: io(req) });
  res.json({ ok: true, ...duo.statusFor(req.userId) });
}));
router.post('/decline', requireAuth, guard((req, res) => { duo.declineLink(req.userId, { io: io(req) }); res.json({ ok: true }); }));

// Disconnect (or cancel a pending request) — either person, any time. Erases the history and previews.
router.delete('/link', requireAuth, guard((req, res) => { duo.disconnect(req.userId, { io: io(req) }); res.json({ ok: true }); }));

// Open the partner's account in a view session (full access except messaging).
router.post('/session', requireAuth, guard((req, res) => res.json(duo.openSession(req.userId, { io: io(req) }))));

// Activity history (online/offline, account opened, deleted messages / photos / videos).
router.get('/activity', requireAuth, guard((req, res) => res.json(duo.listActivity(req.userId, { limit: req.query.limit, before: req.query.before }))));

// A retained preview (deleted photo / video). Authenticated and member-only; never a public file.
router.get('/activity/:id/media', requireAuth, (req, res) => {
  const f = duo.previewFile(req.userId, req.params.id);
  if (!f) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Preview not available.' } });
  res.setHeader('Content-Type', f.mime);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  fs.createReadStream(f.file).on('error', () => res.destroy()).pipe(res);
});

export default router;
