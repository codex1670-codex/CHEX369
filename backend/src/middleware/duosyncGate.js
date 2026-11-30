// Request gate for DuoSync view sessions. Mounted ONCE on /api, before every router.
//
// A request that carries a view-session token is checked against the live link and then against the view policy
// (see duosyncSession.js viewPolicy): messaging writes, calls, credentials/account security, push registration, admin
// and linking are refused here with a clear error. Requests with an ordinary token are not touched at all.
import { resolveViewToken, runAsViewer, viewPolicy } from '../duosyncSession.js';
import { ACCESS_SECRET } from './auth.js';

export function duosyncGate(req, res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return next();
  const view = resolveViewToken(header.slice(7), ACCESS_SECRET);
  if (!view) return next();            // not a (valid) view token — the normal auth middleware decides
  const verdict = viewPolicy(req.method, req.path);
  if (!verdict.allowed) return res.status(403).json({ error: { code: verdict.code, message: verdict.message } });
  req.duosync = view;
  return runAsViewer(view, () => next());
}
