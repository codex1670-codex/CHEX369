// DuoSync "view session": what lets one linked partner open the other's account.
//
// Security model (read this before changing anything):
//   * A view session is a SEPARATE kind of token. It is signed with a secret derived from the normal access secret,
//     so it can never be accepted by (or confused with) a normal login token, and a normal token can never pass for a
//     view token. Code that verifies tokens the ordinary way simply rejects a view token.
//   * The token is only a ticket. EVERY request re-checks the database: the link must still be `active`, the viewer
//     must be one of its two members, the account being viewed must be the other member, and both accounts must be
//     active. Disconnecting therefore cuts access on the very next request — there is nothing to wait out.
//   * While a request runs inside a view session, `currentViewer()` is set (AsyncLocalStorage). Anything that writes
//     chat messages checks it as a last line of defence, so messaging stays disabled even if a route is forgotten
//     in the path policy below.
//
// This file deliberately imports only the database — middleware/auth.ts imports it, so it must not import auth back.
import jwt from 'jsonwebtoken';
import { AsyncLocalStorage } from 'async_hooks';
import db from './db.js';

export const VIEW_TOKEN_TTL_SECONDS = 60 * 60;
const TYP = 'duosync-view';
const als = new AsyncLocalStorage();

const viewSecret = (base) => `${base}::duosync-view-session`;

export function signViewToken(baseSecret, { ownerId, viewerId, linkId }) {
  return jwt.sign({ sub: ownerId, typ: TYP, vwr: viewerId, lnk: linkId }, viewSecret(baseSecret), { expiresIn: VIEW_TOKEN_TTL_SECONDS });
}

/** Returns { ownerId, viewerId, linkId } for a valid, still-authorised view token — otherwise null. */
export function resolveViewToken(token, baseSecret) {
  if (typeof token !== 'string' || !token) return null;
  let p;
  try { p = jwt.verify(token, viewSecret(baseSecret)); } catch { return null; }
  if (
  !p ||
  p.typ !== TYP ||
  typeof p.sub !== 'string' ||
  typeof p.vwr !== 'string' ||
  typeof p.lnk !== 'string'
) return null;
  const link = db.prepare("SELECT * FROM duosync_links WHERE id = ? AND status = 'active'").get(p.lnk);
  if (!link) return null;
  const pair = (link.user_a === p.sub && link.user_b === p.vwr) || (link.user_b === p.sub && link.user_a === p.vwr);
  if (!pair || p.sub === p.vwr) return null;
  const ok = db.prepare("SELECT COUNT(*) c FROM users WHERE id IN (?, ?) AND account_status = 'active'").get(p.sub, p.vwr).c === 2;
  return ok ? { ownerId: p.sub, viewerId: p.vwr, linkId: link.id } : null;
}

/** Runs `fn` inside a view-session context (used by the auth middleware and the request gate). */
export const runAsViewer = (ctx, fn) => als.run(ctx, fn);
/** The view-session context of the running request, or null for a normal request. */
export const currentViewer = () => als.getStore() || null;
export const isViewSession = () => !!als.getStore();

// ---------------------------------------------------------------------------------------------
// Path policy: what a view session may NOT do, on top of the "no messaging" rule.
//   * /messages writes, /calls  -> messaging, replying, reacting, calling are disabled (the whole point)
//   * /auth                     -> password, e-mail, 2FA, sessions, deactivate / delete account: never from a view
//   * /push                     -> would register the partner's device for the owner's push notifications
//   * /admin                    -> a master/admin account must never be inherited through a link
//   * /duosync                  -> linking is managed with your OWN session only (no nested or self-service changes)
// Everything else behaves like the account itself (read AND write) — "full account access".
// ---------------------------------------------------------------------------------------------
// (Express matches routes case-insensitively, so these must too.)
const NEVER = [/^\/calls(\/|$)/i, /^\/auth(\/|$)/i, /^\/push(\/|$)/i, /^\/admin(\/|$)/i, /^\/duosync(\/|$)/i];
const MESSAGING = /^\/messages(\/|$)/i;
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Pure decision used by the gate: { allowed, code, message }. `path` is relative to /api. */
export function viewPolicy(method, path) {
  const m = String(method || 'GET').toUpperCase();
  const p = String(path || '/').split('?')[0].replace(/\/{2,}/g, '/');
  if (NEVER.some(re => re.test(p))) {
    return { allowed: false, code: 'DUOSYNC_RESTRICTED', message: 'This is not available while viewing a DuoSync account.' };
  }
  if (MESSAGING.test(p) && !READ_METHODS.has(m)) {
    return { allowed: false, code: 'DUOSYNC_READ_ONLY', message: 'Messaging is disabled in a DuoSync view: chats are view-only.' };
  }
  return { allowed: true };
}

export const READ_ONLY_ERROR = { code: 'DUOSYNC_READ_ONLY', message: 'Messaging is disabled in a DuoSync view: chats are view-only.' };
