// DuoSync: link two accounts with a one-time code (BOTH must consent), view-only chats, live activity, deleted-content
// previews, and disconnect-anytime. Everything is enforced on the server.
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nexa-duosync-'));
process.env.NEXA_DB_PATH = path.join(tmp, 'test.db');
process.env.NEXA_UPLOADS_DIR = path.join(tmp, 'uploads');
process.env.NEXA_DUOSYNC_DIR = path.join(tmp, 'duosync-private');
fs.mkdirSync(path.join(process.env.NEXA_UPLOADS_DIR, 'messages'), { recursive: true });

const { default: db } = await import('../src/db.js');
const { default: express } = await import('express');
const { default: jwt } = await import('jsonwebtoken');
const { default: duosyncRouter } = await import('../src/routes/duosync.js');
const { default: messagesRouter } = await import('../src/routes/messages.js');
const { default: notificationsRouter } = await import('../src/routes/notifications.js');
const { ACCESS_SECRET } = await import('../src/middleware/auth.js');
const { duosyncGate } = await import('../src/middleware/duosyncGate.js');
const duo = await import('../src/duosync.js');
const { viewPolicy, resolveViewToken } = await import('../src/duosyncSession.js');

const mk = (n) => { db.prepare('INSERT INTO users (id, username, email, password_hash, display_name) VALUES (?,?,?,?,?)').run(`id-${n}`, n, `${n}@x.com`, 'x', n); return `id-${n}`; };
const ann = mk('ann'), ben = mk('ben'), cat = mk('cat'), dan = mk('dan');
const tok = (uid) => jwt.sign({ sub: uid }, ACCESS_SECRET);

// a fake socket server that records what was emitted to which room
const emitted = [];
const io = {
  to: (room) => ({ emit: (event, payload) => emitted.push({ room, event, payload }) }),
  in: (room) => ({ disconnectSockets: () => emitted.push({ room, event: '__disconnect' }), emit: () => {} }),
};
const app = express(); app.use(express.json()); app.set('io', io);
app.use('/api', duosyncGate);
app.use('/api/duosync', duosyncRouter);
app.use('/api/messages', messagesRouter);
app.use('/api/notifications', notificationsRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}`;
const call = async (method, url, token, body) => {
  const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const ct = r.headers.get('content-type') || '';
  return { status: r.status, body: ct.includes('json') ? await r.json().catch(() => ({})) : await r.text(), headers: r.headers };
};
server.unref();
process.on('exit', () => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ } });

// ann <-> ben have a chat
const chat = (await call('POST', '/api/messages/send', tok(ann), { toUsername: 'ben', text: 'hi ben' }));
test('setup: ann and ben have an existing request-based chat', () => assert.equal(chat.status, 202));
db.prepare("INSERT INTO conversations (id, type, direct_key) VALUES ('c1','direct',?)").run([ann, ben].sort().join(':'));
db.prepare("INSERT INTO conversation_participants (conversation_id, user_id) VALUES ('c1', ?), ('c1', ?)").run(ann, ben);
const sent = await call('POST', '/api/messages/send', tok(ann), { conversationId: 'c1', text: 'hello ben, secret plan' });
test('setup: normal sending still works', () => assert.equal(sent.status, 201));

let code;
test('consent is required to create a code, and a code looks like XXXX-XXXX', async () => {
  assert.equal((await call('POST', '/api/duosync/code', tok(ann), {})).status, 400);
  assert.equal((await call('POST', '/api/duosync/code', tok(ann), { consent: 'yes' })).status, 400);
  const r = await call('POST', '/api/duosync/code', tok(ann), { consent: true });
  assert.equal(r.status, 201);
  assert.match(r.body.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  code = r.body.code;
  // only a keyed hash is stored — never the code itself
  const rows = db.prepare('SELECT * FROM duosync_codes').all();
  assert.equal(rows.length, 1);
  assert.ok(!JSON.stringify(rows).includes(code.replace('-', '')));
});

test('nothing works without a normal login; unrelated people cannot use the code to see anything', async () => {
  assert.equal((await call('GET', '/api/duosync/status')).status, 401);
  assert.equal((await call('POST', '/api/duosync/session', tok(cat))).status, 409);
});

test('entering the code needs consent, rejects your own code, and wrong codes lock you out after 5 tries', async () => {
  assert.equal((await call('POST', '/api/duosync/connect', tok(ben), { code })).status, 400);               // no consent
  assert.equal((await call('POST', '/api/duosync/connect', tok(ann), { code, consent: true })).body.error.code, 'OWN_CODE');
  for (let i = 0; i < 4; i++) assert.equal((await call('POST', '/api/duosync/connect', tok(dan), { code: 'AAAA-BBBB', consent: true })).body.error.code, 'INVALID_CODE');
  assert.equal((await call('POST', '/api/duosync/connect', tok(dan), { code: 'AAAA-BBBC', consent: true })).status, 429);
  // locked out: even the right code is refused now
  assert.equal((await call('POST', '/api/duosync/connect', tok(dan), { code, consent: true })).status, 429);
});

test('a blocked pair gets the same generic error (nothing is revealed)', async () => {
  db.prepare('INSERT INTO blocks (blocker_id, blocked_id) VALUES (?, ?)').run(cat, ann);
  const r = await call('POST', '/api/duosync/connect', tok(cat), { code, consent: true });
  assert.equal(r.status, 400); assert.equal(r.body.error.code, 'INVALID_CODE');
  db.prepare('DELETE FROM blocks').run();
});

test('ben enters the code -> only a PENDING request; no access until ann approves', async () => {
  const r = await call('POST', '/api/duosync/connect', tok(ben), { code, consent: true });
  assert.equal(r.status, 202);
  assert.equal(r.body.link.status, 'pending');
  assert.equal(r.body.link.youConsented, true); assert.equal(r.body.link.partnerConsented, false);
  assert.equal(r.body.link.awaiting, 'partner');
  const a = (await call('GET', '/api/duosync/status', tok(ann))).body.link;
  assert.equal(a.status, 'pending'); assert.equal(a.awaiting, 'you'); assert.equal(a.partner.username, 'ben');
  // the code is single-use
  assert.equal((await call('POST', '/api/duosync/connect', tok(cat), { code, consent: true })).body.error.code, 'INVALID_CODE');
  // no session while pending, for either side
  assert.equal((await call('POST', '/api/duosync/session', tok(ben))).status, 409);
  assert.equal((await call('POST', '/api/duosync/session', tok(ann))).status, 409);
  // the person who entered the code cannot approve their own request
  assert.equal((await call('POST', '/api/duosync/accept', tok(ben), { consent: true })).status, 403);
});

test('approving requires explicit consent from the code owner; then both consents exist', async () => {
  assert.equal((await call('POST', '/api/duosync/accept', tok(ann), {})).status, 400);
  const r = await call('POST', '/api/duosync/accept', tok(ann), { consent: true });
  assert.equal(r.status, 200); assert.equal(r.body.link.status, 'active');
  assert.equal(r.body.link.youConsented, true); assert.equal(r.body.link.partnerConsented, true);
  const b = (await call('GET', '/api/duosync/status', tok(ben))).body.link;
  assert.equal(b.status, 'active'); assert.equal(b.youConsented && b.partnerConsented, true);
  assert.ok(emitted.some(e => e.event === 'duosync:status' && e.payload.change === 'connected'));
});

test('one connection per person: a connected user cannot make another code or join another', async () => {
  assert.equal((await call('POST', '/api/duosync/code', tok(ann), { consent: true })).status, 409);
  assert.equal((await call('POST', '/api/duosync/code', tok(cat), { consent: true })).status, 201);
});

let view;   // ben looks at ann's account
test('ben opens ann\'s account: a separate view token, never a normal token', async () => {
  const r = await call('POST', '/api/duosync/session', tok(ben));
  assert.equal(r.status, 200);
  view = r.body.token;
  assert.equal(r.body.user.id, ann); assert.equal(r.body.user.isAdmin, false); assert.deepEqual(r.body.readOnly, ['messaging']);
  // a view token is NOT accepted as a normal token and a normal token is not a view token
  assert.throws(() => jwt.verify(view, ACCESS_SECRET));
  assert.equal(resolveViewToken(tok(ben), ACCESS_SECRET), null);
  // forging a view token with a guessed secret fails
  assert.equal(resolveViewToken(jwt.sign({ sub: ann, typ: 'duosync-view', vwr: ben, lnk: 'x' }, ACCESS_SECRET), ACCESS_SECRET), null);
  // ann sees that her account was opened
  const act = (await call('GET', '/api/duosync/activity', tok(ann))).body.items;
  assert.ok(act.some(i => i.kind === 'session_opened' && i.isYou === true));
});

test('chats are visible live in the view (conversation list + messages)…', async () => {
  const list = await call('GET', '/api/messages/conversations', view);
  assert.equal(list.status, 200); assert.equal(list.body.conversations[0].id, 'c1');
  const msgs = await call('GET', '/api/messages/conversations/c1/messages', view);
  assert.equal(msgs.status, 200); assert.ok(msgs.body.messages.some(m => m.content === 'hello ben, secret plan'));
});

test('…and viewing leaves no trace: nothing is marked read, no receipt is sent', async () => {
  db.prepare("UPDATE conversation_participants SET last_read_at = NULL WHERE conversation_id = 'c1'").run();
  emitted.length = 0;
  await call('GET', '/api/messages/conversations/c1/messages', view);
  assert.equal(db.prepare("SELECT last_read_at l FROM conversation_participants WHERE conversation_id = 'c1' AND user_id = ?").get(ann).l, null);
  assert.ok(!emitted.some(e => e.event === 'conversation:read'));
  assert.equal((await call('POST', '/api/messages/conversations/c1/read', view)).status, 403);
});

test('messaging is disabled in a view: send, send-media, reply/forward, react, edit, delete, pin, group actions, calls', async () => {
  const before = db.prepare('SELECT COUNT(*) c FROM messages').get().c;
  const m = db.prepare("SELECT id FROM messages WHERE conversation_id = 'c1' LIMIT 1").get().id;
  const attempts = [
    ['POST', '/api/messages/send', { conversationId: 'c1', text: 'i am ben pretending' }],
    ['POST', '/api/messages/send', { toUsername: 'cat', text: 'x' }],
    ['POST', '/api/messages/send-media', { conversationId: 'c1' }],
    ['POST', '/api/messages/share', { kind: 'post', id: 'p', toUsernames: ['ben'] }],
    ['POST', `/api/messages/${m}/react`, { emoji: '👍' }],
    ['DELETE', `/api/messages/${m}/react`],
    ['PATCH', `/api/messages/${m}`, { content: 'edited' }],
    ['DELETE', `/api/messages/${m}`],
    ['POST', `/api/messages/${m}/hide`],
    ['POST', `/api/messages/${m}/pin`],
    ['POST', `/api/messages/${m}/forward`, { toUsername: 'ben' }],
    ['POST', '/api/messages/self'],
    ['POST', '/api/messages/conversations/c1/mute'],
    ['POST', '/api/messages/conversations/c1/delete'],
    ['POST', '/api/messages/conversations/group', { name: 'g', usernames: ['ben', 'cat'] }],
    ['POST', '/api/messages/requests/xyz/accept'],
    ['POST', '/api/calls/xyz'], ['GET', '/api/calls/ice'], ['GET', '/api/calls/history'],
  ];
  for (const [method, url, body] of attempts) {
    const r = await call(method, url, view, body);
    assert.equal(r.status, 403, `${method} ${url} should be refused, got ${r.status}`);
    assert.match(r.body.error.code, /^DUOSYNC_/);
  }
  assert.equal(db.prepare('SELECT COUNT(*) c FROM messages').get().c, before);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM message_reactions').get().c, 0);
  // case tricks do not get around the policy
  assert.equal((await call('POST', '/api/MESSAGES/send', view, { conversationId: 'c1', text: 'x' })).status, 403);
});

test('defence in depth: even if a route is forgotten, sendDirectMessage itself refuses inside a view context', async () => {
  const { sendDirectMessage } = await import('../src/routes/messages.js');
  const { runAsViewer } = await import('../src/duosyncSession.js');
  const r = runAsViewer({ ownerId: ann, viewerId: ben, linkId: 'x' }, () => sendDirectMessage({ fromUserId: ann, conversationId: 'c1', text: 'sneaky', io }));
  assert.equal(r.httpStatus, 403); assert.equal(r.body.error.code, 'DUOSYNC_READ_ONLY');
  assert.equal(sendDirectMessage({ fromUserId: ann, conversationId: 'c1', text: 'normal', io }).httpStatus, 201);
});

test('account security stays out of reach in a view: auth, push, admin, linking', async () => {
  for (const [method, url, body] of [['POST', '/api/auth/password', { next: 'hacked1' }], ['POST', '/api/auth/delete-account'], ['POST', '/api/push/subscribe', {}],
    ['GET', '/api/admin/users'], ['POST', '/api/duosync/code', { consent: true }], ['DELETE', '/api/duosync/link'], ['POST', '/api/duosync/session']]) {
    const r = await call(method, url, view, body);
    assert.equal(r.status, 403, `${method} ${url}`); assert.equal(r.body.error.code, 'DUOSYNC_RESTRICTED');
  }
  assert.equal(viewPolicy('GET', '/notifications').allowed, true);
  assert.equal(viewPolicy('POST', '/posts').allowed, true);      // the rest of the account behaves like the account
  assert.equal(viewPolicy('GET', '/messages/conversations').allowed, true);
});

test('the rest of the account is usable in a view (e.g. notifications)', async () => {
  assert.equal((await call('GET', '/api/notifications', view)).status, 200);
});

test('live realtime: chat events for ann are mirrored to view sockets only, never calls', () => {
  const log = [];
  const op = (rooms) => { const o = { rooms: new Set(rooms), emit: (e, p) => log.push(['emit', [...o.rooms], e]), to: (r) => op([...rooms, r]) }; return o; };
  const fakeIo = { to: (r) => op([r]), in: (r) => op([r]) };
  duo.installRealtimeMirror(fakeIo);
  fakeIo.to(`user:${ann}`).emit('message:new', { id: 1 });
  fakeIo.to(`user:${ann}`).emit('call:incoming', { id: 2 });
  assert.ok(log.some(l => l[1].includes(`ds:${ann}`) && l[2] === 'message:new'));
  assert.ok(!log.some(l => l[1].includes(`ds:${ann}`) && l[2] === 'call:incoming'));
  assert.ok(log.some(l => l[1].includes(`user:${ann}`) && l[2] === 'call:incoming'));   // the real recipient still gets calls
});

test('live online activity reaches the partner and is logged (quick reconnects are collapsed)', async () => {
  emitted.length = 0;
  duo.notePresence(io, ann, true);
  assert.ok(emitted.some(e => e.room === `user:${ben}` && e.event === 'duosync:presence' && e.payload.online === true));
  duo.notePresence(io, ann, false);
  duo.notePresence(io, ann, true);            // within 30 s of "offline": the pair collapses
  const kinds = (await call('GET', '/api/duosync/activity', tok(ben))).body.items.filter(i => i.subjectId === ann).map(i => i.kind);
  assert.equal(kinds.filter(k => k === 'offline').length, 0);
  assert.ok(kinds.includes('online'));
  assert.equal(duo.notePresence(io, cat, true), undefined);   // no link -> nothing recorded for others
  assert.equal(db.prepare("SELECT COUNT(*) c FROM duosync_activity WHERE subject_id = ?").get(cat).c, 0);
});

test('deleted messages are notified and kept as previews; people outside the link see nothing', async () => {
  emitted.length = 0;
  const m = db.prepare("SELECT id FROM messages WHERE conversation_id = 'c1' AND content LIKE 'hello%'").get().id;
  assert.equal((await call('DELETE', `/api/messages/${m}`, tok(ann))).status, 200);
  assert.ok(emitted.some(e => e.room === `user:${ben}` && e.event === 'duosync:activity' && e.payload.kind === 'message_deleted'));
  assert.ok(emitted.some(e => e.room === `ds:${ann}` && e.event === 'duosync:activity'));    // and inside a view session
  const items = (await call('GET', '/api/duosync/activity', tok(ben))).body.items;
  const it = items.find(i => i.kind === 'message_deleted');
  assert.equal(it.previewText, 'hello ben, secret plan'); assert.equal(it.isYou, false); assert.equal(it.meta.chat, 'ben');
  // ann (the subject) sees exactly what is recorded about her
  assert.equal((await call('GET', '/api/duosync/activity', tok(ann))).body.items.find(i => i.kind === 'message_deleted').isYou, true);
  assert.equal((await call('GET', '/api/duosync/activity', tok(cat))).status, 404);
});

test('deleted photos / videos keep a preview in a PRIVATE store served only to the two partners', async () => {
  const dir = path.join(process.env.NEXA_UPLOADS_DIR, 'messages');
  fs.writeFileSync(path.join(dir, 'pic.png'), Buffer.from('89504e470d0a1a0a', 'hex'));
  fs.writeFileSync(path.join(dir, 'clip.mp4'), 'fake-video-bytes');
  db.prepare("INSERT INTO messages (id, conversation_id, sender_id, content, media_url, media_kind) VALUES ('mp','c1',?,'look','/uploads/messages/pic.png','image'), ('mv','c1',?,'','/uploads/messages/clip.mp4','video')").run(ann, ann);
  await call('DELETE', '/api/messages/mp', tok(ann)); await call('DELETE', '/api/messages/mv', tok(ann));
  fs.rmSync(path.join(dir, 'pic.png')); fs.rmSync(path.join(dir, 'clip.mp4'));   // originals gone — the preview survives
  const items = (await call('GET', '/api/duosync/activity', tok(ben))).body.items;
  const photo = items.find(i => i.kind === 'photo_deleted'), video = items.find(i => i.kind === 'video_deleted');
  assert.ok(photo.hasMedia && video.hasMedia); assert.equal(photo.previewText, 'look');
  const img = await call('GET', `/api/duosync/activity/${photo.id}/media`, tok(ben));
  assert.equal(img.status, 200); assert.equal(img.headers.get('content-type'), 'image/png'); assert.equal(img.headers.get('cache-control'), 'private, no-store');
  assert.equal((await call('GET', `/api/duosync/activity/${photo.id}/media`, tok(cat))).status, 404);   // outsider
  assert.equal((await call('GET', `/api/duosync/activity/${photo.id}/media`)).status, 401);             // anonymous
  assert.equal((await call('GET', `/api/duosync/activity/${photo.id}/media`, view)).status, 403);       // not from inside a view
  // the private store is NOT under the public uploads folder
  assert.ok(!path.resolve(duo.PREVIEW_ROOT).startsWith(path.resolve(process.env.NEXA_UPLOADS_DIR) + path.sep));
});

test('posts, reels and stories with media are captured too; text-only posts are not', () => {
  const dir = path.join(process.env.NEXA_UPLOADS_DIR, 'posts'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'a.jpg'), 'jpg');
  const before = db.prepare('SELECT COUNT(*) c FROM duosync_activity').get().c;
  duo.captureDeletion(io, ann, { source: 'post', text: 'my post', mediaUrl: '/uploads/posts/a.jpg', mediaKind: 'image' });
  duo.captureDeletion(io, ann, { source: 'reel', text: 'reel', mediaUrl: '/uploads/reels/none.mp4', mediaKind: 'video' });   // file missing: still notified
  duo.captureDeletion(io, ann, { source: 'post', text: 'just words', mediaKind: null });
  assert.equal(db.prepare('SELECT COUNT(*) c FROM duosync_activity').get().c, before + 2);
  // path traversal can never copy files from outside uploads
  duo.captureDeletion(io, ann, { source: 'post', mediaUrl: '/uploads/../../etc/passwd', mediaKind: 'image' });
  const last = db.prepare("SELECT media_file FROM duosync_activity WHERE kind = 'photo_deleted' ORDER BY rowid DESC LIMIT 1").get();
  assert.equal(last.media_file, null);
});

test('a deletion by someone with NO link records nothing and never throws', () => {
  assert.equal(duo.captureDeletion(io, dan, { source: 'chat', text: 'x' }), null);
});

test('either person can disconnect at any time: history + previews are erased, view sessions die at once', async () => {
  const files = db.prepare('SELECT media_file f FROM duosync_activity WHERE media_file IS NOT NULL').all().map(r => r.f);
  assert.ok(files.length >= 2);
  emitted.length = 0;
  assert.equal((await call('DELETE', '/api/duosync/link', tok(ben))).status, 200);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM duosync_activity').get().c, 0);
  await new Promise(r => setTimeout(r, 50));
  for (const f of files) assert.ok(!fs.existsSync(path.join(duo.PREVIEW_ROOT, f)), 'preview file must be deleted');
  assert.ok(emitted.some(e => e.event === '__disconnect'));
  assert.ok(emitted.some(e => e.room === `user:${ann}` && e.event === 'duosync:status' && e.payload.change === 'disconnected'));
  // the old view token is dead immediately — even though it has not expired
  assert.equal((await call('GET', '/api/messages/conversations', view)).status, 401);
  assert.equal((await call('GET', '/api/notifications', view)).status, 401);
  assert.equal((await call('POST', '/api/duosync/session', tok(ben))).status, 409);
  assert.equal((await call('GET', '/api/duosync/status', tok(ann))).body.link, null);
  assert.equal((await call('DELETE', '/api/duosync/link', tok(ann))).status, 404);
});

test('after disconnecting, deletions are no longer recorded for anyone', () => {
  assert.equal(duo.captureDeletion(io, ann, { source: 'chat', text: 'later' }), null);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM duosync_activity').get().c, 0);
});

test('decline: the code owner can refuse a request; the requester can cancel theirs', async () => {
  const c = (await call('POST', '/api/duosync/code', tok(ann), { consent: true })).body.code;
  await call('POST', '/api/duosync/connect', tok(ben), { code: c, consent: true });
  assert.equal((await call('POST', '/api/duosync/decline', tok(ben))).status, 403);
  assert.equal((await call('POST', '/api/duosync/decline', tok(ann))).status, 200);
  assert.equal((await call('GET', '/api/duosync/status', tok(ben))).body.link, null);
  const c2 = (await call('POST', '/api/duosync/code', tok(ann), { consent: true })).body.code;
  await call('POST', '/api/duosync/connect', tok(ben), { code: c2, consent: true });
  assert.equal((await call('DELETE', '/api/duosync/link', tok(ben))).status, 200);   // cancel
  assert.equal((await call('GET', '/api/duosync/status', tok(ann))).body.link, null);
});

test('expired codes and expired pending requests stop working', async () => {
  const c = (await call('POST', '/api/duosync/code', tok(ann), { consent: true })).body.code;
  db.prepare("UPDATE duosync_codes SET expires_at = '2000-01-01T00:00:00.000Z'").run();
  assert.equal((await call('POST', '/api/duosync/connect', tok(ben), { code: c, consent: true })).body.error.code, 'INVALID_CODE');
  const c2 = (await call('POST', '/api/duosync/code', tok(ann), { consent: true })).body.code;
  await call('POST', '/api/duosync/connect', tok(ben), { code: c2, consent: true });
  db.prepare("UPDATE duosync_links SET created_at = '2000-01-01T00:00:00.000Z' WHERE status = 'pending'").run();
  assert.equal((await call('POST', '/api/duosync/accept', tok(ann), { consent: true })).status, 404);
  assert.equal((await call('GET', '/api/duosync/status', tok(ben))).body.link, null);
});

test('deactivating a partner kills the view immediately', async () => {
  const c = (await call('POST', '/api/duosync/code', tok(ann), { consent: true })).body.code;
  await call('POST', '/api/duosync/connect', tok(ben), { code: c, consent: true });
  await call('POST', '/api/duosync/accept', tok(ann), { consent: true });
  const v = (await call('POST', '/api/duosync/session', tok(ben))).body.token;
  assert.equal((await call('GET', '/api/notifications', v)).status, 200);
  db.prepare("UPDATE users SET account_status = 'deactivated' WHERE id = ?").run(ann);
  assert.equal((await call('GET', '/api/notifications', v)).status, 401);
  db.prepare("UPDATE users SET account_status = 'active' WHERE id = ?").run(ann);
  await call('DELETE', '/api/duosync/link', tok(ann));
});

test('the old Private space is retired: moved chats return, hidden identities are deactivated, no /private routes', async () => {
  const { retireLegacyPrivateSpace } = await import('../src/legacyPrivateSpace.js');
  db.prepare("INSERT INTO users (id, username, email, password_hash, display_name, private_owner_id) VALUES ('sh','ann.secret','s@x.invalid','x','S',?)").run(ann);
  db.prepare("INSERT INTO space_chats (owner_id, conversation_id, contact_id, display_name) VALUES (?, 'c1', ?, 'Hidden')").run(ann, ben);
  retireLegacyPrivateSpace();
  assert.equal(db.prepare('SELECT COUNT(*) c FROM space_chats').get().c, 0);
  assert.equal(db.prepare("SELECT account_status s FROM users WHERE id = 'sh'").get().s, 'deactivated');
  const list = await call('GET', '/api/messages/conversations', tok(ann));
  assert.ok(list.body.conversations.some(c => c.id === 'c1'));
  assert.ok(!('inSpace' in list.body.conversations[0]));
});
