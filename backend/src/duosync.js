// DuoSync — link two accounts with a one-time code, with BOTH people's explicit consent.
//
// While connected, each partner can open the other's account in a "view session" with full access EXCEPT messaging:
// chats and messages are visible live, but sending, replying, reacting and calling are disabled (enforced on the
// server — see duosyncSession.js). Each partner also sees the other's live online activity and gets notified when a
// message, photo or video is deleted, with a preview kept in an activity history.
//
// Privacy guarantees built into this module:
//   * nothing is shared until BOTH people consented (code owner approves the specific person who entered the code);
//   * either person can disconnect at any time — that immediately ends every view session and ERASES the activity
//     history and every retained preview for the link;
//   * everything that is shared is also visible to the person it is about (the activity feed lists "your partner
//     opened your account", online status, and what was captured about you);
//   * preview files live in a private store that is never served as a public file; they are only delivered through an
//     authenticated endpoint to the two members of an active link, and are deleted after RETENTION_DAYS.
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { v4 as uuid } from 'uuid';
import db, { toPublicUser, USER_MEDIA_COLUMNS_SQL } from './db.js';
import { ACCESS_SECRET } from './middleware/auth.js';
import { signViewToken, VIEW_TOKEN_TTL_SECONDS } from './duosyncSession.js';
import { isConnected } from './presence.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const CODE_TTL_MINUTES = 10;
export const PENDING_TTL_MINUTES = 30;
export const MAX_CODE_FAILS = 5;
export const LOCK_MINUTES = 15;
export const RETENTION_DAYS = 30;
export const MAX_ACTIVITY_PER_LINK = 300;
export const MAX_PREVIEW_BYTES = 30 * 1024 * 1024;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // no 0/O/1/I/L: nothing to misread when typing a code
const CODE_LENGTH = 8;

// Same location rule as uploads.js (kept local so this module does not need the multer stack).
const UPLOADS_ROOT = path.resolve(process.env.NEXA_UPLOADS_DIR || path.join(__dirname, '..', 'uploads'));
// Private store for retained previews. Deliberately a SIBLING of the uploads folder — never served by express.static.
export const PREVIEW_ROOT = path.resolve(process.env.NEXA_DUOSYNC_DIR || path.join(UPLOADS_ROOT, '..', 'duosync-private'));
const PREVIEW_MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime' };

export class DuoSyncError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const fail = (status, code, message) => { throw new DuoSyncError(status, code, message); };

const nowIso = () => new Date().toISOString();
const minutesFromNow = (m) => new Date(Date.now() + m * 60000).toISOString();

// ------------------------------------------------------------------------------------------------
// helpers
// ------------------------------------------------------------------------------------------------
const hashCode = (code) => crypto.createHmac('sha256', `${ACCESS_SECRET}::duosync-code`).update(code).digest('hex');

export function normalizeCode(input) {
  const c = String(input ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length === CODE_LENGTH && [...c].every(ch => CODE_ALPHABET.includes(ch)) ? c : null;
}
const formatCode = (c) => `${c.slice(0, 4)}-${c.slice(4)}`;
function generateCode() {
  let out = '';
  for (let i = 0; i < CODE_LENGTH; i++) out += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return out;
}

const userRow = (id) => db.prepare(`SELECT id, username, display_name, avatar_color, ${USER_MEDIA_COLUMNS_SQL} FROM users WHERE id = ?`).get(id);
const brief = (id) => toPublicUser(userRow(id));
const isActiveUser = (id) => db.prepare("SELECT 1 FROM users WHERE id = ? AND account_status = 'active'").get(id);
export const partnerOf = (link, userId) => (link.user_a === userId ? link.user_b : link.user_a);

/** The user's current link (pending or active). A pending request nobody answered for 30 minutes expires. */
export function linkFor(userId) {
  if (!userId) return null;
  const link = db.prepare("SELECT * FROM duosync_links WHERE (user_a = ? OR user_b = ?) AND status IN ('pending','active') ORDER BY created_at DESC LIMIT 1").get(userId, userId);
  if (!link) return null;
  if (link.status === 'pending' && new Date(link.created_at).getTime() + PENDING_TTL_MINUTES * 60000 < Date.now()) {
    db.prepare("UPDATE duosync_links SET status = 'expired', ended_at = ? WHERE id = ? AND status = 'pending'").run(nowIso(), link.id);
    return null;
  }
  return link;
}
export const activeLinkFor = (userId) => { const l = linkFor(userId); return l && l.status === 'active' ? l : null; };

// ------------------------------------------------------------------------------------------------
// realtime: who hears about what
// ------------------------------------------------------------------------------------------------
// `user:<id>`  = that person's own sockets;   `ds:<id>` = view-session sockets that are looking at account <id>;
// `dslink:<linkId>` = every view socket of a link (used to cut them off when the link ends).
function emitBoth(io, link, event, payload) {
  for (const id of [link.user_a, link.user_b]) io?.to(`user:${id}`).emit(event, payload);
  io?.to(`ds:${link.user_a}`).emit(event, payload);
  io?.to(`ds:${link.user_b}`).emit(event, payload);
}

// ------------------------------------------------------------------------------------------------
// pairing: code -> request -> approval
// ------------------------------------------------------------------------------------------------
export function createCode(userId, { consent } = {}) {
  if (consent !== true) fail(400, 'CONSENT_REQUIRED', 'Please confirm that you agree to connect with a DuoSync partner.');
  if (linkFor(userId)) fail(409, 'ALREADY_LINKED', 'You already have a DuoSync connection. Disconnect it before creating a new code.');
  let code = null;
  const expiresAt = minutesFromNow(CODE_TTL_MINUTES);
  db.transaction(() => {
    db.prepare('DELETE FROM duosync_codes WHERE owner_id = ? AND used_at IS NULL').run(userId);
    db.prepare("DELETE FROM duosync_codes WHERE expires_at < ?").run(minutesFromNow(-60));   // housekeeping
    for (let i = 0; i < 5 && !code; i++) {
      const candidate = generateCode();
      const r = db.prepare('INSERT OR IGNORE INTO duosync_codes (id, owner_id, code_hash, expires_at) VALUES (?, ?, ?, ?)').run(uuid(), userId, hashCode(candidate), expiresAt);
      if (r.changes === 1) code = candidate;
    }
  })();
  if (!code) fail(500, 'SERVER_ERROR', 'Could not create a code. Please try again.');
  return { code: formatCode(code), expiresAt, ttlMinutes: CODE_TTL_MINUTES };
}

export function cancelCode(userId) {
  db.prepare('DELETE FROM duosync_codes WHERE owner_id = ? AND used_at IS NULL').run(userId);
}

const INVALID_CODE = ['INVALID_CODE', "That code isn't valid or has expired. Check it with your partner and try again."];

function registerFailure(userId) {
  const row = db.prepare('SELECT * FROM duosync_attempts WHERE user_id = ?').get(userId);
  const fails = (row?.fail_count || 0) + 1;
  const lock = fails >= MAX_CODE_FAILS ? minutesFromNow(LOCK_MINUTES) : null;
  db.prepare(`INSERT INTO duosync_attempts (user_id, fail_count, locked_until) VALUES (?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET fail_count = excluded.fail_count, locked_until = excluded.locked_until`).run(userId, lock ? 0 : fails, lock);
  return !!lock;
}

/** The second person types the code. This only creates a PENDING request: the code's owner must still approve. */
export function redeemCode(userId, rawCode, { consent, io } = {}) {
  if (consent !== true) fail(400, 'CONSENT_REQUIRED', 'Please confirm that you agree to connect with this DuoSync partner.');
  const attempts = db.prepare('SELECT * FROM duosync_attempts WHERE user_id = ?').get(userId);
  if (attempts?.locked_until && attempts.locked_until > nowIso()) {
    const mins = Math.max(1, Math.ceil((new Date(attempts.locked_until) - Date.now()) / 60000));
    fail(429, 'LOCKED_OUT', `Too many wrong codes. Try again in ${mins} minute${mins === 1 ? '' : 's'}.`);
  }
  if (linkFor(userId)) fail(409, 'ALREADY_LINKED', 'You already have a DuoSync connection. Disconnect it before connecting to someone else.');

  const code = normalizeCode(rawCode);
  const row = code && db.prepare('SELECT * FROM duosync_codes WHERE code_hash = ? AND used_at IS NULL AND expires_at > ?').get(hashCode(code), nowIso());
  if (!row) {
    const locked = registerFailure(userId);
    if (locked) fail(429, 'LOCKED_OUT', `Too many wrong codes. Locked for ${LOCK_MINUTES} minutes.`);
    fail(400, ...INVALID_CODE);
  }
  if (row.owner_id === userId) fail(400, 'OWN_CODE', 'That is your own code — share it with your partner and ask them to enter it.');
  // Everything below answers with the SAME generic message, so a code can never be used to probe someone's account state.
  const blocked = db.prepare('SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)').get(userId, row.owner_id, row.owner_id, userId);
  if (blocked || !isActiveUser(row.owner_id) || !isActiveUser(userId) || linkFor(row.owner_id)) fail(400, ...INVALID_CODE);

  const id = uuid();
  db.transaction(() => {
    db.prepare('UPDATE duosync_codes SET used_at = ? WHERE id = ?').run(nowIso(), row.id);
    db.prepare("INSERT INTO duosync_links (id, user_a, user_b, status, b_consent_at) VALUES (?, ?, ?, 'pending', ?)").run(id, row.owner_id, userId, nowIso());
    db.prepare('DELETE FROM duosync_attempts WHERE user_id = ?').run(userId);
  })();
  const link = db.prepare('SELECT * FROM duosync_links WHERE id = ?').get(id);
  emitBoth(io, link, 'duosync:status', { change: 'requested' });
  return link;
}

/** The code's owner approves the specific person who entered the code. Both consents now exist: the link is live. */
export function acceptLink(userId, { consent, io } = {}) {
  if (consent !== true) fail(400, 'CONSENT_REQUIRED', 'Please confirm that you agree to connect.');
  const link = linkFor(userId);
  if (!link || link.status !== 'pending') fail(404, 'NO_REQUEST', 'There is no connection request waiting for you.');
  if (link.user_a !== userId) fail(403, 'NOT_ALLOWED', 'Only the person who created the code can approve this request.');
  if (!isActiveUser(link.user_b)) fail(409, 'NO_REQUEST', 'That request is no longer available.');
  db.prepare("UPDATE duosync_links SET status = 'active', a_consent_at = ?, activated_at = ? WHERE id = ? AND status = 'pending'").run(nowIso(), nowIso(), link.id);
  const updated = db.prepare('SELECT * FROM duosync_links WHERE id = ?').get(link.id);
  emitBoth(io, updated, 'duosync:status', { change: 'connected' });
  return updated;
}

export function declineLink(userId, { io } = {}) {
  const link = linkFor(userId);
  if (!link || link.status !== 'pending') fail(404, 'NO_REQUEST', 'There is no connection request waiting for you.');
  if (link.user_a !== userId) fail(403, 'NOT_ALLOWED', 'Only the person who created the code can decline this request. You can cancel your request instead.');
  db.prepare("UPDATE duosync_links SET status = 'declined', ended_at = ?, ended_by = ? WHERE id = ?").run(nowIso(), userId, link.id);
  emitBoth(io, link, 'duosync:status', { change: 'declined' });
}

/** Either person, any time, pending or active. Erases the history + previews and ends every view session at once. */
export function disconnect(userId, { io } = {}) {
  const link = linkFor(userId);
  if (!link) fail(404, 'NO_LINK', 'You are not connected to anyone.');
  const status = link.status === 'pending' ? (link.user_b === userId ? 'disconnected' : 'declined') : 'disconnected';
  db.prepare('UPDATE duosync_links SET status = ?, ended_at = ?, ended_by = ? WHERE id = ?').run(status, nowIso(), userId, link.id);
  purgeLinkData(link.id);
  emitBoth(io, link, 'duosync:status', { change: 'disconnected', by: userId });
  try { io?.in(`dslink:${link.id}`).disconnectSockets(true); } catch { /* best effort — the next request is refused anyway */ }
  viewers.delete(link.id);
  return link;
}

// ------------------------------------------------------------------------------------------------
// status (what each person sees)
// ------------------------------------------------------------------------------------------------
export function liveStateOf(userId) {
  const last = db.prepare("SELECT created_at FROM duosync_activity WHERE subject_id = ? AND kind IN ('online','offline') ORDER BY created_at DESC LIMIT 1").get(userId);
  return { online: isConnected(userId), lastChangeAt: last?.created_at || null };
}

export function statusFor(userId) {
  const link = linkFor(userId);
  const code = db.prepare('SELECT expires_at FROM duosync_codes WHERE owner_id = ? AND used_at IS NULL AND expires_at > ?').get(userId, nowIso());
  const out = { link: null, code: code ? { expiresAt: code.expires_at } : null, retentionDays: RETENTION_DAYS, codeTtlMinutes: CODE_TTL_MINUTES };
  if (!link) return out;
  const partnerId = partnerOf(link, userId);
  const youAreA = link.user_a === userId;
  out.link = {
    id: link.id,
    status: link.status,
    partner: brief(partnerId),
    createdAt: link.created_at,
    activatedAt: link.activated_at,
    youConsented: !!(youAreA ? link.a_consent_at : link.b_consent_at),
    partnerConsented: !!(youAreA ? link.b_consent_at : link.a_consent_at),
    // who has to act next: the code's owner approves; the requester waits
    awaiting: link.status === 'pending' ? (youAreA ? 'you' : 'partner') : null,
    expiresAt: link.status === 'pending' ? new Date(new Date(link.created_at).getTime() + PENDING_TTL_MINUTES * 60000).toISOString() : null,
  };
  if (link.status === 'active') {
    out.link.partnerLive = liveStateOf(partnerId);
    out.link.partnerViewingYou = isViewing(link.id, partnerId);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------
// view sessions
// ------------------------------------------------------------------------------------------------
function viewUser(id) {
  const r = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  return {
    ...toPublicUser(r), bio: r.bio, showOnline: r.show_online !== 0, isPrivate: !!r.is_private, createdAt: r.created_at,
    isAdmin: false,         // a master/admin account is never inherited through a link
    isDuoSync: true,
  };
}

export function openSession(userId, { io } = {}) {
  const link = activeLinkFor(userId);
  if (!link) fail(409, 'NOT_CONNECTED', 'Connect with a DuoSync partner first.');
  const partnerId = partnerOf(link, userId);
  const token = signViewToken(ACCESS_SECRET, { ownerId: partnerId, viewerId: userId, linkId: link.id });
  // Log it for BOTH people (subject = the account that was opened). Re-opening within 5 minutes is not logged again.
  const recent = db.prepare("SELECT 1 FROM duosync_activity WHERE link_id = ? AND subject_id = ? AND kind = 'session_opened' AND created_at > ?").get(link.id, partnerId, minutesFromNow(-5));
  if (!recent) recordActivity(io, link, { subjectId: partnerId, kind: 'session_opened', meta: { by: userId } });
  return { token, expiresInSeconds: VIEW_TOKEN_TTL_SECONDS, user: viewUser(partnerId), readOnly: ['messaging'] };
}

// Which view sockets are open (memory only, like presence). Used for the "partner is viewing your account" indicator.
const viewers = new Map();   // linkId -> Map<viewerId, socketCount>
export const isViewing = (linkId, viewerId) => (viewers.get(linkId)?.get(viewerId) || 0) > 0;

export function viewerSocketOpened(io, ctx) {
  const m = viewers.get(ctx.linkId) || new Map();
  const n = (m.get(ctx.viewerId) || 0) + 1;
  m.set(ctx.viewerId, n); viewers.set(ctx.linkId, m);
  if (n === 1) io?.to(`user:${ctx.ownerId}`).emit('duosync:viewing', { viewing: true, by: ctx.viewerId });
}
export function viewerSocketClosed(io, ctx) {
  const m = viewers.get(ctx.linkId); if (!m) return;
  const n = (m.get(ctx.viewerId) || 0) - 1;
  if (n > 0) { m.set(ctx.viewerId, n); return; }
  m.delete(ctx.viewerId);
  io?.to(`user:${ctx.ownerId}`).emit('duosync:viewing', { viewing: false, by: ctx.viewerId });
  const link = db.prepare("SELECT * FROM duosync_links WHERE id = ? AND status = 'active'").get(ctx.linkId);
  if (link) recordActivity(io, link, { subjectId: ctx.ownerId, kind: 'session_closed', meta: { by: ctx.viewerId } });
}

// ------------------------------------------------------------------------------------------------
// activity feed
// ------------------------------------------------------------------------------------------------
function activityDTO(r, forUserId) {
  let meta = {};
  try { meta = r.meta ? JSON.parse(r.meta) : {}; } catch { /* ignore */ }
  return {
    id: r.id, kind: r.kind, source: r.source || null,
    subjectId: r.subject_id, isYou: r.subject_id === forUserId,
    subject: brief(r.subject_id),
    previewText: r.preview_text || null,
    hasMedia: !!r.media_file, mediaKind: r.media_kind || null,
    meta, createdAt: r.created_at,
  };
}

export function removePreviewFile(file) {
  if (!file || /[\\/]/.test(file)) return;
  fs.unlink(path.join(PREVIEW_ROOT, file), () => {});
}

function recordActivity(io, link, { subjectId, kind, source = null, previewText = null, mediaFile = null, mediaKind = null, meta = null }) {
  const id = uuid();
  db.prepare('INSERT INTO duosync_activity (id, link_id, subject_id, kind, source, preview_text, media_file, media_kind, meta, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, link.id, subjectId, kind, source, previewText, mediaFile, mediaKind, meta ? JSON.stringify(meta) : null, nowIso());
  pruneActivity(link.id);
  const row = db.prepare('SELECT * FROM duosync_activity WHERE id = ?').get(id);
  if (row) for (const uid of [link.user_a, link.user_b]) io?.to(`user:${uid}`).emit('duosync:activity', activityDTO(row, uid));
  // People currently inside a view session are connected as the OTHER account, so reach them through the ds: room.
  if (row) io?.to(`ds:${subjectId}`).emit('duosync:activity', activityDTO(row, partnerOf(link, subjectId)));
  return row;
}

function pruneActivity(linkId) {
  const old = db.prepare(`SELECT id, media_file FROM duosync_activity WHERE link_id = ? AND (created_at < ? OR id NOT IN
    (SELECT id FROM duosync_activity WHERE link_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?))`).all(linkId, minutesFromNow(-RETENTION_DAYS * 24 * 60), linkId, MAX_ACTIVITY_PER_LINK);
  for (const r of old) { removePreviewFile(r.media_file); db.prepare('DELETE FROM duosync_activity WHERE id = ?').run(r.id); }
}

/** Erase a link's history and every retained preview file (called when the link ends). */
export function purgeLinkData(linkId) {
  for (const r of db.prepare('SELECT media_file FROM duosync_activity WHERE link_id = ? AND media_file IS NOT NULL').all(linkId)) removePreviewFile(r.media_file);
  db.prepare('DELETE FROM duosync_activity WHERE link_id = ?').run(linkId);
}

export function listActivity(userId, { limit = 50, before = null } = {}) {
  const link = activeLinkFor(userId);
  if (!link) fail(404, 'NOT_CONNECTED', 'You are not connected to anyone.');
  const n = Math.min(100, Math.max(1, Number(limit) || 50));
  const rows = db.prepare('SELECT * FROM duosync_activity WHERE link_id = ? AND created_at < ? ORDER BY created_at DESC, rowid DESC LIMIT ?')
    .all(link.id, typeof before === 'string' && before ? before : '9999-12-31T23:59:59.999Z', n);
  return { items: rows.map(r => activityDTO(r, userId)), nextCursor: rows.length === n ? rows[rows.length - 1].created_at : null, retentionDays: RETENTION_DAYS };
}

/** The retained preview file of one activity item — only for the two members of the (still active) link. */
export function previewFile(userId, activityId) {
  const link = activeLinkFor(userId);
  if (!link) return null;
  const row = db.prepare('SELECT * FROM duosync_activity WHERE id = ? AND link_id = ?').get(activityId, link.id);
  if (!row?.media_file || /[\\/]/.test(row.media_file)) return null;
  const full = path.join(PREVIEW_ROOT, row.media_file);
  if (!full.startsWith(PREVIEW_ROOT + path.sep) || !fs.existsSync(full)) return null;
  return { file: full, mime: PREVIEW_MIME[path.extname(full).toLowerCase()] || 'application/octet-stream' };
}

// ------------------------------------------------------------------------------------------------
// capture: called by the delete handlers (messages, posts, reels, stories) BEFORE the file is removed
// ------------------------------------------------------------------------------------------------
function retainPreview(url) {
  if (typeof url !== 'string' || !url.startsWith('/uploads/')) return null;
  const src = path.resolve(UPLOADS_ROOT, url.slice('/uploads/'.length));
  const ext = path.extname(src).toLowerCase();
  if (!src.startsWith(UPLOADS_ROOT + path.sep) || !PREVIEW_MIME[ext]) return null;
  let st; try { st = fs.statSync(src); } catch { return null; }
  if (!st.isFile() || st.size > MAX_PREVIEW_BYTES) return null;
  fs.mkdirSync(PREVIEW_ROOT, { recursive: true });
  const name = `${uuid()}${ext}`;
  fs.copyFileSync(src, path.join(PREVIEW_ROOT, name));
  return name;
}

/**
 * Record that `userId` deleted something. Does nothing unless they are in an ACTIVE DuoSync link, and never throws —
 * a problem here must never stop the person's own delete from working.
 *   source: 'chat' | 'post' | 'reel' | 'story'    mediaKind: 'image' | 'video' | 'audio' | null
 */
export function captureDeletion(io, userId, { source, text = '', mediaUrl = null, mediaKind = null, meta = null } = {}) {
  try {
    const link = activeLinkFor(userId);
    if (!link) return null;
    if (mediaKind === 'photo') mediaKind = 'image';
    let kind = mediaKind === 'image' ? 'photo_deleted' : mediaKind === 'video' ? 'video_deleted' : null;
    let previewText = String(text || '').trim().slice(0, 500) || null;
    if (!kind) {
      if (source !== 'chat') return null;             // a text-only post/story is not a message, photo or video
      kind = 'message_deleted';
      if (mediaKind === 'audio') previewText = previewText || '🎤 Voice note';
    }
    const retain = kind === 'message_deleted' ? null : retainPreview(mediaUrl);
    return recordActivity(io, link, { subjectId: userId, kind, source, previewText, mediaFile: retain, mediaKind: retain ? mediaKind : null, meta });
  } catch (err) {
    console.warn('[duosync] could not record a deletion:', err.message);
    return null;
  }
}

// ------------------------------------------------------------------------------------------------
// presence: called from the socket layer for REAL logins only (view sockets never count as the owner being online)
// ------------------------------------------------------------------------------------------------
export function notePresence(io, userId, online) {
  try {
    const link = activeLinkFor(userId);
    if (!link) return;
    const partnerId = partnerOf(link, userId);
    const payload = { userId, online, at: nowIso() };
    io?.to(`user:${partnerId}`).emit('duosync:presence', payload);
    io?.to(`ds:${userId}`).emit('duosync:presence', payload);
    // A quick reconnect (page refresh, flaky network) must not flood the history: an "offline" that is followed by
    // "online" within 30 seconds is simply removed.
    if (online) {
      const last = db.prepare("SELECT id, kind, created_at FROM duosync_activity WHERE link_id = ? AND subject_id = ? AND kind IN ('online','offline') ORDER BY created_at DESC, rowid DESC LIMIT 1").get(link.id, userId);
      if (last?.kind === 'offline' && Date.now() - new Date(last.created_at).getTime() < 30000) {
        db.prepare('DELETE FROM duosync_activity WHERE id = ?').run(last.id);
        io?.to(`user:${partnerId}`).emit('duosync:activity-removed', { id: last.id });
        return;
      }
    }
    recordActivity(io, link, { subjectId: userId, kind: online ? 'online' : 'offline' });
  } catch (err) {
    console.warn('[duosync] presence update failed:', err.message);
  }
}

// ------------------------------------------------------------------------------------------------
// realtime mirror: view sockets live in `ds:<ownerId>` instead of `user:<ownerId>`. They get a COPY of the chat /
// notification events addressed to the owner — and nothing else (no call signalling, no game traffic).
// ------------------------------------------------------------------------------------------------
export const MIRRORED_EVENTS = new Set(['message:new', 'message:edited', 'message:deleted', 'message:reaction', 'conversation:changed', 'conversation:read',
  'notification:new', 'message_request:new', 'message_request:accepted', 'typing']);

export function installRealtimeMirror(io) {
  if (!io || io.__duosyncMirror) return;
  io.__duosyncMirror = true;
  const baseTo = io.to.bind(io);
  const baseIn = io.in ? io.in.bind(io) : baseTo;
  const wrap = (op) => {
    if (!op || typeof op.emit !== 'function') return op;
    const baseEmit = op.emit.bind(op);
    const baseOpTo = typeof op.to === 'function' ? op.to.bind(op) : null;
    op.emit = (event, ...args) => {
      try {
        if (MIRRORED_EVENTS.has(event) && op.rooms) {
          for (const room of op.rooms) {
            if (typeof room === 'string' && room.startsWith('user:')) baseTo(`ds:${room.slice(5)}`).emit(event, ...args);
          }
        }
      } catch { /* mirroring is best effort */ }
      return baseEmit(event, ...args);
    };
    if (baseOpTo) { op.to = (...a) => wrap(baseOpTo(...a)); op.in = op.to; }
    return op;
  };
  io.to = (...a) => wrap(baseTo(...a));
  io.in = (...a) => wrap(baseIn(...a));
}
