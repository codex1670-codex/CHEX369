const BASE = '/api';

export const CLIENT_ID = Math.random().toString(36).slice(2) + Date.now().toString(36);
let accessToken = null;
let refreshToken = null;
let onAuthLost = () => {};

export function setTokens(tokens) {
  accessToken = tokens?.accessToken ?? null;
  refreshToken = tokens?.refreshToken ?? null;
  if (accessToken) localStorage.setItem('nexa_refresh', refreshToken || '');
  else localStorage.removeItem('nexa_refresh');
}

// DuoSync: while a partner's account is open, every request (and the realtime socket) acts as that account using a
// short-lived VIEW token (chats are view-only; the server enforces it). Nothing here touches the normal session, and
// DuoSync's own management calls always use the person's real login ({ real: true }).
let duoSyncToken = null;
export function setDuoSyncSession(token) { duoSyncToken = token || null; }
export const inDuoSync = () => !!duoSyncToken;
export function getAccessToken() { return duoSyncToken || accessToken; }
export function getStoredRefreshToken() { return localStorage.getItem('nexa_refresh'); }
export function onAuthFailure(fn) { onAuthLost = fn; }

// In-flight GET dedupe: if the same GET is already on its way (feed load + a live refresh, two components asking for
// the same list), everyone shares ONE network call. Each caller still gets its own copy of the data, so a component
// that edits what it received can't change what another one got. Only GETs, and only while in flight (no stale cache).
const inflight = new Map();
const cloneData = (d) => (typeof structuredClone === 'function' ? structuredClone(d) : JSON.parse(JSON.stringify(d)));
export function inflightGetCount() { return inflight.size; }

function request(path, opts = {}) {
  const { method = 'GET', body, real = false } = opts;
  if (method !== 'GET' || body) return doRequest(path, opts);
  const key = `${real ? 'real' : 'view'}|${real ? accessToken : (duoSyncToken || accessToken)}|${path}`;
  const running = inflight.get(key);
  if (running) {
    // A pristine snapshot is taken the instant the response lands (before ANY caller can touch it).
    running.followers += 1;
    return running.promise.then(() => cloneData(running.snapshot));
  }
  const entry = { followers: 0, snapshot: null };
  entry.promise = doRequest(path, opts).then((data) => {
    if (entry.followers) entry.snapshot = cloneData(data);
    return data;
  });
  inflight.set(key, entry);
  const clear = () => { if (inflight.get(key) === entry) inflight.delete(key); };
  entry.promise.then(clear, clear);
  return entry.promise;
}

async function doRequest(path, { method = 'GET', body, retry = true, real = false } = {}) {
  const headers = { 'Content-Type': 'application/json', 'X-Client-Id': CLIENT_ID };
  const tokenUsed = real ? accessToken : (duoSyncToken || accessToken);
  if (tokenUsed) headers.Authorization = `Bearer ${tokenUsed}`;

  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  // The DuoSync view ended (disconnected, expired, or the partner left) — close it instead of touching the normal login.
  if (res.status === 401 && duoSyncToken && tokenUsed === duoSyncToken) { window.dispatchEvent(new Event('chex:duosync-expired')); }
  else if (res.status === 401 && retry && getStoredRefreshToken()) {
    const refreshed = await tryRefresh();
    if (refreshed) return doRequest(path, { method, body, retry: false, real });
    onAuthLost();
  }

  let data;
  try { data = await res.json(); } catch { data = {}; }
  if (!res.ok) {
    const err = new Error(data?.error?.message || 'Something went wrong.');
    err.code = data?.error?.code;
    err.status = res.status;
    throw err;
  }
  return data;
}

// Used by the realtime socket: returns a fresh access token (refreshing if needed) or null.
export async function ensureFreshAccessToken() {
  if (duoSyncToken) return null;
  if (await tryRefresh()) return accessToken;
  return null;
}

async function tryRefresh() {
  try {
    const res = await fetch(BASE + '/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: getStoredRefreshToken() }),
    });
    if (!res.ok) return false;
    const data = await res.json();
    setTokens(data);
    return true;
  } catch {
    return false;
  }
}

// Multipart upload variant of request() — no Content-Type header (the browser sets the
// correct multipart boundary itself for a FormData body), but the same auth/refresh-retry
// behavior as the JSON path above.
async function requestForm(path, formData, { retry = true, method = 'POST', real = false } = {}) {
  const headers = { 'X-Client-Id': CLIENT_ID };
  const tokenUsed = real ? accessToken : (duoSyncToken || accessToken);
  if (tokenUsed) headers.Authorization = `Bearer ${tokenUsed}`;

  const res = await fetch(BASE + path, { method, headers, body: formData });

  if (res.status === 401 && duoSyncToken && tokenUsed === duoSyncToken) { window.dispatchEvent(new Event('chex:duosync-expired')); }
  else if (res.status === 401 && retry && getStoredRefreshToken()) {
    const refreshed = await tryRefresh();
    if (refreshed) return requestForm(path, formData, { retry: false, method, real });
    onAuthLost();
  }

  let data;
  try { data = await res.json(); } catch { data = {}; }
  if (!res.ok) {
    const err = new Error(data?.error?.message || 'Something went wrong.');
    err.code = data?.error?.code;
    err.status = res.status;
    throw err;
  }
  return data;
}

// Authenticated binary download (private scan models can't be used as a plain <img>/<a> URL).
async function requestBlob(path, { retry = true, real = false } = {}) {
  const headers = { 'X-Client-Id': CLIENT_ID };
  const tokenUsed = real ? accessToken : (duoSyncToken || accessToken);
  if (tokenUsed) headers.Authorization = `Bearer ${tokenUsed}`;
  const res = await fetch(BASE + path, { headers });
  if (res.status === 401 && duoSyncToken && tokenUsed === duoSyncToken) window.dispatchEvent(new Event('chex:duosync-expired'));
  else if (res.status === 401 && retry && getStoredRefreshToken() && (await tryRefresh())) return requestBlob(path, { retry: false, real });
  if (!res.ok) { let d = {}; try { d = await res.json(); } catch { /* not json */ } const e = new Error(d?.error?.message || 'Download failed.'); e.code = d?.error?.code; e.status = res.status; throw e; }
  return res.blob();
}

// Builds the multipart body shared by every media endpoint: the file, plus optional text
// fields. `edits` (video edit settings) travels as a JSON string.
function mediaForm(file, fields = {}, edits) {
  const form = new FormData();
  form.append('media', file);
  for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== null) form.append(k, v);
  if (edits) form.append('edits', JSON.stringify(edits));
  return form;
}

// Upload with a progress callback (fetch can't report upload progress, and chat attachments
// can be up to 500MB). Same auth + one refresh-retry behaviour as requestForm().
function requestFormProgress(path, formData, onProgress, { retry = true } = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', BASE + path);
    if (accessToken) xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
    xhr.onerror = () => reject(new Error('Upload failed. Check your connection and try again.'));
    xhr.onload = async () => {
      if (xhr.status === 401 && retry && getStoredRefreshToken()) {
        if (await tryRefresh()) return requestFormProgress(path, formData, onProgress, { retry: false }).then(resolve, reject);
        onAuthLost();
      }
      let data; try { data = JSON.parse(xhr.responseText); } catch { data = {}; }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(data);
      const err = new Error(data?.error?.message || (xhr.status === 413 ? 'That file is too large.' : 'Something went wrong.'));
      err.code = data?.error?.code; err.status = xhr.status;
      reject(err);
    };
    xhr.send(formData);
  });
}
// Server-Sent Events over POST (CODEX AI chat). Calls onEvent(name, data) for each event as it arrives.
// Honours AbortSignal, refreshes an expired login once, and throws the server's plain-language error for non-200 replies.
async function streamSse(path, body, onEvent, { signal, retry = true, real = false } = {}) {
  const headers = { 'Content-Type': 'application/json', Accept: 'text/event-stream', 'X-Client-Id': CLIENT_ID };
  const tokenUsed = real ? accessToken : (duoSyncToken || accessToken);
  if (tokenUsed) headers.Authorization = `Bearer ${tokenUsed}`;
  const res = await fetch(BASE + path, { method: 'POST', headers, body: JSON.stringify(body), signal });
  if (res.status === 401 && retry && getStoredRefreshToken()) {
    if (await tryRefresh()) return streamSse(path, body, onEvent, { signal, retry: false, real });
    onAuthLost();
  }
  if (!res.ok) {
    let data = {}; try { data = await res.json(); } catch { /* not JSON */ }
    const err = new Error(data?.error?.message || 'Something went wrong.'); err.code = data?.error?.code; err.status = res.status; throw err;
  }
  const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = '';
  const flush = (block) => {
    let name = 'message'; const data = [];
    for (const line of block.split('\n')) { if (line.startsWith('event:')) name = line.slice(6).trim(); else if (line.startsWith('data:')) data.push(line.slice(5).trimStart()); }
    if (data.length) { try { onEvent(name, JSON.parse(data.join('\n'))); } catch { /* ignore a malformed block */ } }
  };
  for (;;) {
    const { value, done } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    let i; while ((i = buf.indexOf('\n\n')) >= 0) { flush(buf.slice(0, i)); buf = buf.slice(i + 2); }
  }
  if (buf.trim()) flush(buf);
}

export const MAX_CHAT_MEDIA_BYTES = 500 * 1024 * 1024;

// Codex reads times like "at 5pm" in the person's own time zone.
const withClock = (context) => ({ ...(context || {}), clientTz: Intl.DateTimeFormat().resolvedOptions().timeZone });

export const api = {
  home: (path, method = 'GET', body) => request(`/home${path}`, { method, body }),
  arLobby: () => request('/ar/lobby'),
  arSeason: () => request('/ar/season'),
  arAdmin: () => request('/ar/admin'),
  arDo: (path, body = {}) => request(`/ar/${path}`, { method: 'POST', body }),
  arRecord: () => request('/ar/record'),
  arStart: (mode) => request('/ar/start', { method: 'POST', body: { mode } }),
  arFinish: (runId, counts) => request('/ar/finish', { method: 'POST', body: { runId, counts } }),
  signup: (payload) => request('/auth/signup', { method: 'POST', body: payload }),
  login: (payload) => request('/auth/login', { method: 'POST', body: payload }),
  loginVerify: (payload) => request('/auth/login/verify', { method: 'POST', body: payload }),
  logout: () => request('/auth/logout', { method: 'POST', body: { refreshToken: getStoredRefreshToken() } }),
  me: () => request('/auth/me'),

  getUser: (username) => request(`/users/${username}`),
  userPosts: (username, cursor) => request(`/users/${encodeURIComponent(username)}/posts${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`),
  updateMe: (payload) => request('/users/me', { method: 'PATCH', body: payload }),
  follow: (username) => request(`/users/${username}/follow`, { method: 'POST' }),
  unfollow: (username) => request(`/users/${username}/follow`, { method: 'DELETE' }),
  getFollowers: (username) => request(`/users/${username}/followers`),
  getFollowing: (username) => request(`/users/${username}/following`),
  setPrivacy: (isPrivate) => request('/users/me/privacy', { method: 'PATCH', body: { isPrivate } }),
  searchUsers: (q) => request(`/users?q=${encodeURIComponent(q)}`),

  // Section 190 — Nickname: private label on someone else's profile, also usable as an
  // alias when talking to Codex ("message bro").
  setNickname: (username, nickname) => request(`/users/${username}/nickname`, { method: 'PUT', body: { nickname } }),
  removeNickname: (username) => request(`/users/${username}/nickname`, { method: 'DELETE' }),

  coins: () => request('/coins/me'),
  startStreak: (timezone) => request('/coins/streak/start', { method: 'POST', body: { timezone } }),
  setProfileFrame: (frame) => request('/coins/frame', { method: 'POST', body: { frame } }),
  unlockCoinItem: (itemId) => request('/coins/unlock', { method: 'POST', body: { itemId } }),
  createPost: (payload) => request('/posts', { method: 'POST', body: payload }),
  // `edits` is only sent when given, so a caption-only edit never touches video settings.
  deletePost: (id) => request(`/posts/${id}`, { method: 'DELETE' }),
  editPost: (id, caption, edits, audience) => request(`/posts/${id}`, { method: 'PATCH', body: { ...(caption !== undefined ? { caption } : {}), ...(edits ? { edits } : {}), ...(audience ? { audience } : {}) } }),
  setShowOnline: (showOnline) => request('/users/me/presence', { method: 'PATCH', body: { showOnline } }),
  // Post with a photo or video from the device (gallery, camera, downloaded file).
  uploadPost: (file, caption, edits, audience) => requestForm('/posts/upload', mediaForm(file, { caption: caption || '', audience: audience || 'public' }, edits)),
  // CHEX Simulation: a 3D post = the transparent PNG cut-out of the object + its shape/look settings.
  uploadPost3D: (file, caption, model3d, audience) => requestForm('/posts/upload', mediaForm(file, { caption: caption || '', audience: audience || 'public', model3d: JSON.stringify(model3d || {}) })),
  replacePostMedia: (id, file, edits) => requestForm(`/posts/${id}/media`, mediaForm(file, {}, edits)),
  post: (id) => request(`/posts/${encodeURIComponent(id)}`),
  like: (id) => request(`/posts/${id}/like`, { method: 'POST' }),
  unlike: (id) => request(`/posts/${id}/like`, { method: 'DELETE' }),
  reactPost: (id, emoji) => request(`/posts/${id}/react`, { method: 'POST', body: { emoji } }),
  unreactPost: (id) => request(`/posts/${id}/react`, { method: 'DELETE' }),
  getComments: (id) => request(`/posts/${id}/comments`),
  addComment: (id, text, parentCommentId) => request(`/posts/${id}/comments`, { method: 'POST', body: { text, parentCommentId } }),
  editComment: (postId, commentId, text) => request(`/posts/${postId}/comments/${commentId}`, { method: 'PATCH', body: { text } }),
  deleteComment: (postId, commentId) => request(`/posts/${postId}/comments/${commentId}`, { method: 'DELETE' }),
  hideComment: (postId, commentId) => request(`/posts/${postId}/comments/${commentId}/hide`, { method: 'POST' }),
  unhideComment: (postId, commentId) => request(`/posts/${postId}/comments/${commentId}/hide`, { method: 'DELETE' }),

  feedFollowing: (cursor) => request(`/feed/following${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`),
  feedForYou: (cursor) => request(`/feed/foryou${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`),

  conversations: () => request('/messages/conversations'),
  conversationMessages: (id) => request(`/messages/conversations/${id}/messages`),
  markConversationRead: (id) => request(`/messages/conversations/${id}/read`, { method: 'POST' }),
  sendMessage: (payload) => request('/messages/send', { method: 'POST', body: payload }),
  callIce: () => request('/calls/ice'),
  selfChat: () => request('/messages/self', { method: 'POST' }),
  shareItem: (kind, id, toUsernames, text) => request('/messages/share', { method: 'POST', body: { kind, id, toUsernames, text } }),
  // Photo / video attachment (≤500MB). payload = { conversationId | toUsername }.
  sendMessageMedia: (file, payload, text, onProgress) => {
    const form = new FormData();
    form.append('media', file);
    for (const [k, v] of Object.entries(payload || {})) if (v) form.append(k, v);
    if (text) form.append('text', text);
    return requestFormProgress('/messages/send-media', form, onProgress);
  },
  requests: () => request('/messages/requests'),
  acceptRequest: (id) => request(`/messages/requests/${id}/accept`, { method: 'POST' }),
  deleteRequest: (id) => request(`/messages/requests/${id}/delete`, { method: 'POST' }),
  blockRequest: (id) => request(`/messages/requests/${id}/block`, { method: 'POST' }),
  reportRequest: (id) => request(`/messages/requests/${id}/report`, { method: 'POST' }),

  notifications: () => request('/notifications'),
  markNotificationRead: (id) => request(`/notifications/${id}/read`, { method: 'POST' }),
  markAllNotificationsRead: (scope) => request(`/notifications/read-all${scope ? `?scope=${scope}` : ''}`, { method: 'POST' }),
  markMessageNotificationsRead: (types) => request('/notifications/read-messages', { method: 'POST', body: types ? { types } : {} }),

  pushKey: () => request('/push/key'),
  pushSubscribe: (subscription) => request('/push/subscribe', { method: 'POST', body: { subscription } }),
  pushUnsubscribe: (endpoint) => request('/push/unsubscribe', { method: 'POST', body: { endpoint } }),
  pushTest: () => request('/push/test', { method: 'POST' }),

  notesFeed: () => request('/notes/feed'),
  noteMoods: () => request('/notes/moods'),
  // Empty term => trending chart; otherwise search by song name, lyrics line, artist or movie.
  noteSongs: (term, language) => request(`/notes/songs?term=${encodeURIComponent(term || '')}&language=${encodeURIComponent(language || 'tamil')}`),
  createNote: (payload) => request('/notes', { method: 'POST', body: payload }),
  editNote: (payload) => request('/notes/mine', { method: 'PATCH', body: payload }),
  deleteMyNote: () => request('/notes/mine', { method: 'DELETE' }),
  likeNote: (id) => request(`/notes/${id}/like`, { method: 'POST' }),
  unlikeNote: (id) => request(`/notes/${id}/like`, { method: 'DELETE' }),
  replyNote: (id, text) => request(`/notes/${id}/reply`, { method: 'POST', body: { text } }),

  storiesFeed: () => request('/stories/feed'),
  createStory: (payload) => request('/stories', { method: 'POST', body: payload }),
  uploadStory: (file, { caption, audience } = {}, edits) => requestForm('/stories/upload', mediaForm(file, { caption: caption || '', audience: audience || 'everyone' }, edits)),
  editStory: (id, payload) => request(`/stories/${id}`, { method: 'PATCH', body: payload }),
  replaceStoryMedia: (id, file, edits) => requestForm(`/stories/${id}/media`, mediaForm(file, {}, edits)),
  getStory: (id) => request(`/stories/${id}`),
  storyViewers: (id) => request(`/stories/${id}/viewers`),
  deleteStory: (id) => request(`/stories/${id}`, { method: 'DELETE' }),
  // DuoSync (link two accounts; both consent; chats view-only). Always the person's REAL login.
  duoStatus: () => request('/duosync/status', { real: true }),
  duoCreateCode: (consent) => request('/duosync/code', { method: 'POST', body: { consent }, real: true }),
  duoCancelCode: () => request('/duosync/code', { method: 'DELETE', real: true }),
  duoConnect: (code, consent) => request('/duosync/connect', { method: 'POST', body: { code, consent }, real: true }),
  duoAccept: (consent) => request('/duosync/accept', { method: 'POST', body: { consent }, real: true }),
  duoDecline: () => request('/duosync/decline', { method: 'POST', real: true }),
  duoDisconnect: () => request('/duosync/link', { method: 'DELETE', real: true }),
  duoSession: () => request('/duosync/session', { method: 'POST', real: true }),
  duoActivity: (before) => request(`/duosync/activity${before ? `?before=${encodeURIComponent(before)}` : ''}`, { real: true }),
  duoActivityMedia: (id) => requestBlob(`/duosync/activity/${encodeURIComponent(id)}/media`, { real: true }),
  likeStory: (id) => request(`/stories/${id}/like`, { method: 'POST' }),
  unlikeStory: (id) => request(`/stories/${id}/like`, { method: 'DELETE' }),

  reel: (id) => request(`/reels/${encodeURIComponent(id)}`),
  reelsFeed: (cursor) => request(`/reels/feed${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`),
  createReel: (payload) => request('/reels', { method: 'POST', body: payload }),
  // Real device upload — gallery, camera roll, or a downloaded file — as opposed to
  // createReel above, which only accepts a link to an already-hosted video.
  uploadReel: (file, caption, edits) => requestForm('/reels/upload', mediaForm(file, { caption: caption || '' }, edits)),
  replaceReelMedia: (id, file, edits) => requestForm(`/reels/${id}/media`, mediaForm(file, {}, edits)),
  editReel: (id, caption, edits) => request(`/reels/${id}`, { method: 'PATCH', body: { ...(caption !== undefined ? { caption } : {}), ...(edits ? { edits } : {}) } }),
  deleteReel: (id) => request(`/reels/${id}`, { method: 'DELETE' }),
  likeReel: (id) => request(`/reels/${id}/like`, { method: 'POST' }),
  unlikeReel: (id) => request(`/reels/${id}/like`, { method: 'DELETE' }),
  reelComments: (id) => request(`/reels/${id}/comments`),
  addReelComment: (id, text) => request(`/reels/${id}/comments`, { method: 'POST', body: { text } }),

  games: () => request('/games'),
  myGameRooms: () => request('/games/rooms/mine'),
  friendsGameRooms: () => request('/games/rooms/friends'),
  createGameRoom: (gameId) => request('/games/rooms', { method: 'POST', body: { gameId } }),
  joinGameRoom: (inviteCode) => request('/games/rooms/join', { method: 'POST', body: { inviteCode } }),
  getGameRoom: (id) => request(`/games/rooms/${id}`),
  inviteToGameRoom: (roomId, toUsername) => request(`/games/rooms/${roomId}/invite`, { method: 'POST', body: { toUsername } }),

  search: (q) => request(`/search?q=${encodeURIComponent(q)}`),
  hashtagPosts: (tag) => request(`/search/hashtags/${encodeURIComponent(tag)}`),

  mute: (username) => request(`/users/${username}/mute`, { method: 'POST' }),
  unmute: (username) => request(`/users/${username}/mute`, { method: 'DELETE' }),
  restrict: (username) => request(`/users/${username}/restrict`, { method: 'POST' }),
  unrestrict: (username) => request(`/users/${username}/restrict`, { method: 'DELETE' }),
  block: (username) => request(`/users/${username}/block`, { method: 'POST' }),
  unblock: (username) => request(`/users/${username}/block`, { method: 'DELETE' }),
  // Settings lists (always my own): who I have blocked / muted / restricted.
  blockedUsers: () => request('/users/me/blocked'),
  mutedUsers: () => request('/users/me/muted'),
  restrictedUsers: () => request('/users/me/restricted'),

  // Story highlights + story archive.
  storyArchive: () => request('/highlights/archive'),
  userHighlights: (username) => request(`/highlights/user/${encodeURIComponent(username)}`),
  getHighlight: (id) => request(`/highlights/${id}`),
  createHighlight: (payload) => request('/highlights', { method: 'POST', body: payload }),
  editHighlight: (id, payload) => request(`/highlights/${id}`, { method: 'PATCH', body: payload }),
  deleteHighlight: (id) => request(`/highlights/${id}`, { method: 'DELETE' }),

  savePost: (id) => request(`/posts/${id}/save`, { method: 'POST' }),
  unsavePost: (id) => request(`/posts/${id}/save`, { method: 'DELETE' }),
  savedPosts: () => request('/posts/saved/mine'),
  saveReel: (id) => request(`/reels/${id}/save`, { method: 'POST' }),
  unsaveReel: (id) => request(`/reels/${id}/save`, { method: 'DELETE' }),
  savedReels: () => request('/reels/saved/mine'),
  recordReelView: (id) => request(`/reels/${id}/view`, { method: 'POST' }),
  reelsHistory: () => request('/reels/history/mine'),

  // Section 127/128 — Profile Photo & Profile Video.
  uploadAvatarPhoto: (file) => {
    const form = new FormData();
    form.append('photo', file);
    return requestForm('/users/me/avatar-photo', form);
  },
  deleteAvatarPhoto: () => request('/users/me/avatar-photo', { method: 'DELETE' }),
  uploadProfileVideo: (file, coverFile, muted) => {
    const form = new FormData();
    form.append('video', file);
    if (coverFile) form.append('cover', coverFile);
    form.append('muted', muted ? 'true' : 'false');
    return requestForm('/users/me/profile-video', form);
  },
  deleteProfileVideo: () => request('/users/me/profile-video', { method: 'DELETE' }),
  setStudio: (studio) => request('/users/me/studio', { method: 'PATCH', body: studio }),
  setProfileDisplayMode: (mode) => request('/users/me/display-mode', { method: 'PATCH', body: { mode } }),

  giftOptions: () => request('/coins/gift-options'),
  sendGift: (body) => request('/coins/gift', { method: 'POST', body }),
  // Master account ("sanjiv") only — the server rejects everyone else.
  adminOverview: () => request('/admin/overview'),
  adminReports: (status = 'open') => request(`/admin/reports?status=${encodeURIComponent(status)}`),
  adminResolveReport: (id, body) => request(`/admin/reports/${id}/resolve`, { method: 'POST', body }),
  adminDeleteContent: (type, id) => request(`/admin/content/${encodeURIComponent(type)}/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminUsers: (q = '') => request(`/admin/users?q=${encodeURIComponent(q)}`),
  adminDeleteUser: (id) => request(`/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminGiftCoins: (username, amount) => request('/admin/gift/coins', { method: 'POST', body: { username, amount } }),
  adminGiftItem: (username, itemId, frame) => request('/admin/gift/item', { method: 'POST', body: { username, itemId, frame } }),

  report: (targetType, targetId, reason) => request('/reports', { method: 'POST', body: { targetType, targetId, reason } }),

  reactMessage: (id, emoji) => request(`/messages/${id}/react`, { method: 'POST', body: { emoji } }),
  unreactMessage: (id) => request(`/messages/${id}/react`, { method: 'DELETE' }),
  editMessage: (id, content) => request(`/messages/${id}`, { method: 'PATCH', body: { content } }),
  deleteMessage: (id) => request(`/messages/${id}`, { method: 'DELETE' }),
  pinMessage: (id) => request(`/messages/${id}/pin`, { method: 'POST' }),
  unpinMessage: (id) => request(`/messages/${id}/pin`, { method: 'DELETE' }),
  pinnedMessages: (conversationId) => request(`/messages/conversations/${conversationId}/pinned`),
  forwardMessage: (id, payload) => request(`/messages/${id}/forward`, { method: 'POST', body: payload }),
  hideMessage: (id) => request(`/messages/${id}/hide`, { method: 'POST' }),
  muteChat: (id) => request(`/messages/conversations/${id}/mute`, { method: 'POST' }),
  unmuteChat: (id) => request(`/messages/conversations/${id}/mute`, { method: 'DELETE' }),
  deleteChat: (id) => request(`/messages/conversations/${id}/delete`, { method: 'POST' }),
  renameGroup: (id, name) => request(`/messages/conversations/${id}`, { method: 'PATCH', body: { name } }),
  addGroupMembers: (id, usernames) => request(`/messages/conversations/${id}/members`, { method: 'POST', body: { usernames } }),
  removeGroupMember: (id, username) => request(`/messages/conversations/${id}/members/${encodeURIComponent(username)}`, { method: 'DELETE' }),
  createGroup: (name, usernames) => request('/messages/conversations/group', { method: 'POST', body: { name, usernames } }),
  getChatTheme: () => request('/messages/theme'),
  setChatTheme: (theme) => request('/messages/theme', { method: 'POST', body: { theme } }),

  resolveApp: (query, searchFor) => request('/apps/resolve', { method: 'POST', body: { query, searchFor } }),
  listApps: () => request('/apps'),

  callHistory: () => request('/calls/history'),

  setup2FA: () => request('/auth/2fa/setup', { method: 'POST' }),
  enable2FA: (totpCode) => request('/auth/2fa/enable', { method: 'POST', body: { totpCode } }),
  disable2FA: (password) => request('/auth/2fa/disable', { method: 'POST', body: { password } }),
  deactivateAccount: (password) => request('/auth/deactivate', { method: 'POST', body: { password } }),
  deleteAccount: (password, confirm) => request('/auth/delete-account', { method: 'POST', body: { password, confirm } }),

  bioAI: (action, currentBio, targetLanguage) => request('/users/me/bio/ai', { method: 'POST', body: { action, currentBio, targetLanguage } }),

  stickies: () => request('/stickies'),
  ringingStickies: () => request('/stickies/ringing'),
  addSticky: (body) => request('/stickies', { method: 'POST', body: { ...body, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } }),
  updateSticky: (id, body) => request(`/stickies/${id}`, { method: 'PATCH', body: { ...body, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } }),
  snoozeSticky: (id, minutes = 10) => request(`/stickies/${id}/snooze`, { method: 'POST', body: { minutes } }),
  dismissSticky: (id) => request(`/stickies/${id}/dismiss`, { method: 'POST' }),
  deleteSticky: (id) => request(`/stickies/${id}`, { method: 'DELETE' }),
  // "My life" hub: planner / timetable / assignment / habit / focus items
  lifeItems: (kind) => request(`/life?kind=${encodeURIComponent(kind)}`),
  addLifeItem: (kind, data) => request('/life', { method: 'POST', body: { kind, data, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } }),
  updateLifeItem: (id, data) => request(`/life/${id}`, { method: 'PATCH', body: { data, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } }),
  startFocusAlert: (minutes, label) => request('/life/focus-alert', { method: 'POST', body: { minutes, label, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } }),
  stopFocusAlert: () => request('/life/focus-alert', { method: 'DELETE' }),
  deleteLifeItem: (id) => request(`/life/${id}`, { method: 'DELETE' }),
  learnLevel: (lang, level) => request('/life/learn/level', { method: 'POST', body: { lang, level } }),   // records a finished level; pays 1 CHEX coin per section
  learnLanguages: () => request('/life/learn/languages'),   // which languages you own, levels done per language, and whether you can unlock another
  learnChooseLanguage: (lang) => request('/life/learn/language', { method: 'POST', body: { lang } }),   // pick your one free first language
  learnUnlockLanguage: (lang) => request('/life/learn/unlock', { method: 'POST', body: { lang } }),   // premium: 100 finished levels + 100 CHEX coins
  learnBoard: () => request('/life/learn-board'),   // CHEX learn leaderboard (you + people you follow)
  // ---- CODEX AI platform (text / vision / image / video / audio / memory) ----
  aiStatus: () => request('/ai/status'),
  aiChat: (payload, onEvent, signal) => streamSse('/ai/chat', payload, onEvent, { signal }),
  aiUpload: (file) => { const f = new FormData(); f.append('file', file); return requestForm('/ai/upload', f); },
  aiTranscribe: (attachmentId, language) => request('/ai/transcribe', { method: 'POST', body: { attachmentId, language } }),
  aiConversations: () => request('/ai/conversations'),
  aiConversation: (id) => request(`/ai/conversations/${id}`),
  aiRenameConversation: (id, title) => request(`/ai/conversations/${id}`, { method: 'PATCH', body: { title } }),
  aiDeleteConversation: (id) => request(`/ai/conversations/${id}`, { method: 'DELETE' }),
  aiMemory: () => request('/ai/memory'),
  aiAddMemory: (text, source = 'user') => request('/ai/memory', { method: 'POST', body: { text, source } }),
  aiDeleteMemory: (id) => request(`/ai/memory/${id}`, { method: 'DELETE' }),
  aiClearMemory: () => request('/ai/memory', { method: 'DELETE' }),
  aiMedia: (origin) => request(`/ai/media${origin ? `?origin=${origin}` : ''}`),
  aiDeleteMedia: (id) => request(`/ai/media/${id}`, { method: 'DELETE' }),
  aiDeleteAllData: () => request('/ai/data', { method: 'DELETE' }),
  aiAdminOverview: () => request('/admin/ai/overview'),
  aiAdminSetEngine: (engine, patch) => request(`/admin/ai/engines/${engine}`, { method: 'PUT', body: patch }),
  aiAdminTest: (engine) => request(`/admin/ai/engines/${engine}/test`, { method: 'POST', body: {} }),
  aiAdminReset: (engine) => request(`/admin/ai/engines/${engine}/reset`, { method: 'POST', body: {} }),
  aiAdminModels: () => request('/admin/ai/groq-models'),
  codexStatus: () => request('/codex/status'),
  codexAct: (text, context, history) => request('/codex/act', { method: 'POST', body: { text, context: withClock(context), history } }),
  codexConfirm: (pendingAction, remainingActions, context) => request('/codex/act', { method: 'POST', body: { confirmedAction: pendingAction, remainingActions, context: withClock(context) } }),
  codexResolve: (resolvedAction, remainingActions, context) => request('/codex/act', { method: 'POST', body: { resolvedAction, remainingActions, context: withClock(context) } }),
  codexConfirmPlan: (plan, context) => request('/codex/act', { method: 'POST', body: { confirmedPlan: plan, context: withClock(context) } }),
  codexHistory: () => request('/codex/history'),
  circleStatus: () => request('/codex/circle/status'),
  // Circle to Ask: the user-approved crop (or text only) goes in; an explanation comes back. Nothing is stored server-side.
  circleAsk: (payload) => request('/codex/circle', { method: 'POST', body: payload }),
  codexUiResolve: (payload) => request('/codex/ui-resolve', { method: 'POST', body: payload }),
  codexUiReport: (payload) => request('/codex/ui-report', { method: 'POST', body: payload }).catch(() => {}),

  gamesFriendsRooms: () => request('/games/rooms/friends'),
  inviteToGameRoom: (roomId, toUsername) => request(`/games/rooms/${roomId}/invite`, { method: 'POST', body: { toUsername } }),

  createTournament: (gameId, name) => request('/tournaments', { method: 'POST', body: { gameId, name } }),
  openTournaments: () => request('/tournaments/open'),
  myTournaments: () => request('/tournaments/mine'),
  getTournament: (id) => request(`/tournaments/${id}`),
  joinTournament: (id) => request(`/tournaments/${id}/join`, { method: 'POST' }),
  startTournament: (id) => request(`/tournaments/${id}/start`, { method: 'POST' }),
  // CHEX Simulation — 3D Scanning Studio (private projects, reconstruction jobs). See backend/src/routes/scan3d.js.
  scanCapabilities: () => request('/scan3d/capabilities'),
  scanUsage: () => request('/scan3d/usage'),
  scanProjects: () => request('/scan3d/projects'),
  scanCreateProject: (name) => request('/scan3d/projects', { method: 'POST', body: { name } }),
  scanGetProject: (id) => request(`/scan3d/projects/${id}`),
  scanSaveProject: (id, patch) => request(`/scan3d/projects/${id}`, { method: 'PATCH', body: patch }),
  scanDuplicateProject: (id) => request(`/scan3d/projects/${id}/duplicate`, { method: 'POST' }),
  scanDeleteProject: (id) => request(`/scan3d/projects/${id}?confirm=1`, { method: 'DELETE' }),
  scanPutModel: (id, blob, slot = 'current') => { const f = new FormData(); f.append('model', blob, `${slot}.glb`); return requestForm(`/scan3d/projects/${id}/model?slot=${slot}`, f, { method: 'PUT' }); },
  scanGetModel: (id, slot = 'current') => requestBlob(`/scan3d/projects/${id}/model?slot=${slot}`),
  scanPutThumb: (id, blob) => { const f = new FormData(); f.append('thumb', blob, 'thumb.png'); return requestForm(`/scan3d/projects/${id}/thumb`, f, { method: 'PUT' }); },
  scanGetThumb: (id) => requestBlob(`/scan3d/projects/${id}/thumb`),
  scanStartJob: (form, onProgress) => requestFormProgress('/scan3d/jobs', form, onProgress),
  scanJob: (id) => request(`/scan3d/jobs/${id}`),
  scanJobs: (projectId) => request(`/scan3d/jobs?projectId=${encodeURIComponent(projectId)}`),
  scanCancelJob: (id) => request(`/scan3d/jobs/${id}/cancel`, { method: 'POST' }),
  scanRetryJob: (id) => request(`/scan3d/jobs/${id}/retry`, { method: 'POST' }),
  scanJobResult: (id) => requestBlob(`/scan3d/jobs/${id}/result`),
  // Publish a studio model: the thumbnail is the post image, the GLB is copied server-side from the project.
  publishScan3D: (thumb, projectId, caption, audience) => requestForm('/posts/upload', mediaForm(thumb, { caption: caption || '', audience: audience || 'public', modelProjectId: projectId, confirmPublish: 'true' })),
};
