// CHEX Owl settings: kept on this device (like the other appearance settings). Tiny external store, so only the parts of the
// UI that read a setting re-render when it changes, and the animation loop never touches React.
import { DEFAULT_OWL, OWLS, defaultLook } from './owlCatalog.js';
import { cleanLook } from '../pets/petWardrobeData.js';

export const OWL_KEY = 'chex.owl';
export const OWL_CHANGED = 'chex:owl-changed';
export const DEFAULTS = Object.freeze({
  enabled: true,
  owl: DEFAULT_OWL,
  quality: 'auto',      // auto | eco | normal | ultra
  side: 'left',         // left | right
  lift: 0,              // px the owl was dragged up from its default spot
  presence: 'perch',    // perch (stays in the corner, sleeps when idle) | visit (flies in only when needed, then leaves)
  flights: true,        // fly in / out (off = fade)
  voice: true,          // speak replies aloud
  notify: true,         // the owl delivers notifications (replaces the falling emoji)
  lang: 'auto',         // auto | en | ta
  bubbles: true,
  hideDetails: false,   // privacy: bubbles say "New notification" instead of showing names / message text
  render: 'auto',       // auto (3D when the device can afford it, light 2D otherwise) | 3d | 2d
  looks: {},            // per companion: { [id]: { outfit, color, acColor, acc[] } } — only what the person changed
});

const cleanLooks = (raw) => {
  const out = {}; if (!raw || typeof raw !== 'object') return out;
  for (const o of OWLS) if (raw[o.id] && typeof raw[o.id] === 'object') out[o.id] = cleanLook(raw[o.id], defaultLook(o.id));
  return out;
};
const clean = (raw) => {
  const r = raw && typeof raw === 'object' ? raw : {};
  const pick = (v, list, d) => (list.includes(v) ? v : d);
  return {
    enabled: r.enabled !== false,
    owl: OWLS.some((o) => o.id === r.owl) ? r.owl : DEFAULTS.owl,
    quality: pick(r.quality, ['auto', 'eco', 'normal', 'ultra'], 'auto'),
    side: pick(r.side, ['left', 'right'], 'left'),
    lift: Number.isFinite(r.lift) ? Math.max(0, Math.min(2000, Math.round(r.lift))) : 0,
    presence: pick(r.presence, ['perch', 'visit'], 'perch'),
    flights: r.flights !== false,
    voice: r.voice !== false,
    notify: r.notify !== false,
    lang: pick(r.lang, ['auto', 'en', 'ta'], 'auto'),
    bubbles: r.bubbles !== false,
    hideDetails: r.hideDetails === true,
    render: pick(r.render, ['auto', '3d', '2d'], 'auto'),
    looks: cleanLooks(r.looks),
  };
};

let snap = null;
const listeners = new Set();
function read() { try { return clean(JSON.parse(localStorage.getItem(OWL_KEY) || 'null')); } catch { return clean(null); } }
export function getOwlSettings() { if (!snap) snap = Object.freeze(read()); return snap; }
export function setOwlSettings(patch) {
  snap = Object.freeze(clean({ ...getOwlSettings(), ...patch }));
  try { localStorage.setItem(OWL_KEY, JSON.stringify(snap)); } catch { /* not persisted */ }
  listeners.forEach((f) => f());
  try { window.dispatchEvent(new Event(OWL_CHANGED)); } catch { /* ssr */ }
  return snap;
}
export function resetOwlSettings() { try { localStorage.removeItem(OWL_KEY); } catch { /* ignore */ } snap = null; listeners.forEach((f) => f()); window.dispatchEvent(new Event(OWL_CHANGED)); }
export function subscribeOwl(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export const owlEnabled = () => getOwlSettings().enabled;
// test hook
export function _reloadOwlSettings() { snap = null; }

// "Sent away" (double-tap / goodbye) is remembered on this device, so the pet stays gone after a reload until it is called back
// (long-press the logo / Home). Notifications and the settings screen never clear it.
const AWAY_KEY = 'chex.owl.away';
export const owlDismissed = () => { try { return localStorage.getItem(AWAY_KEY) === '1'; } catch { return false; } };
export const setOwlDismissed = (on) => { try { if (on) localStorage.setItem(AWAY_KEY, '1'); else localStorage.removeItem(AWAY_KEY); } catch { /* private mode */ } };

/** The look to show for a companion: its default outfit, overridden by whatever the person chose. */
export const lookFor = (id, s = getOwlSettings()) => cleanLook(s.looks?.[id], defaultLook(id));
export function setLook(id, patch) { const cur = lookFor(id); return setOwlSettings({ looks: { ...getOwlSettings().looks, [id]: cleanLook({ ...cur, ...patch }, cur) } }); }
export function resetLook(id) { const { [id]: _drop, ...rest } = getOwlSettings().looks; return setOwlSettings({ looks: rest }); }

// Bond: grows as you use your pet (taps, chats, notifications it delivers) and unlocks outfits, accessories and coats. Kept in its own tiny
// store (own key, own listeners) so earning a point never re-renders the companion; only the settings screen listens.
const BOND_KEY = 'chex.pet.bond'; const bondListeners = new Set(); let lastBond = 0, bondCache = null;
export const getBond = () => { if (bondCache === null) { try { bondCache = Math.max(0, Math.min(99999, parseInt(localStorage.getItem(BOND_KEY) || '0', 10) || 0)); } catch { bondCache = 0; } } return bondCache; };
export function addBond(n = 1) {
  const now = Date.now(); if (now - lastBond < 4000) return getBond();   // at most one point per 4 s, so it cannot be farmed by tapping
  lastBond = now; bondCache = Math.min(99999, getBond() + n);
  try { localStorage.setItem(BOND_KEY, String(bondCache)); } catch { /* not persisted */ }
  bondListeners.forEach((f) => f()); return bondCache;
}
export const subscribeBond = (fn) => { bondListeners.add(fn); return () => bondListeners.delete(fn); };
