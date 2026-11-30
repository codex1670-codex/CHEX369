// The owl's tiny event bus. Everything here is dependency-free (no three.js), so App / ChexAI / Codex / announce can call it at
// no cost. The owl itself (OwlCompanion) is lazy-loaded and listens for these window events.
//   chex:owl-notify  {text, kind}            → the owl delivers a notification (App)
//   chex:owl-say     {text, emotion, speak}  → the owl shows / says something (Circle to Ask answers, tours, …)
//   chex:speech      {phase, text, boundary} → REAL speech-synthesis state (start / boundary / end)  → drives the beak
//   chex:mic         {on, src}               → REAL microphone / recognition state                    → drives listening
//   chex:ai-state    {phase}                 → thinking | answering | idle  (ChexAI chat)             → drives thinking / explaining
import { getOwlSettings } from './owlStore.js';

const fire = (name, detail) => { try { window.dispatchEvent(new CustomEvent(name, { detail })); } catch { /* no window */ } };

// The owl loads lazily (after idle). Notifications that arrive before it is on screen wait here and are replayed once it lands,
// so nothing is lost and the old emoji rain is not needed as a stand-in.
let ready = false; const pending = [];
export const markOwlReady = () => { ready = true; return pending.splice(0).filter((p) => Date.now() - p.t < 60_000).map((p) => p.detail); };
export const markOwlGone = () => { ready = false; };

/** Ask the owl to deliver a notification. Returns true when the owl took it (so the caller skips the old emoji rain). */
export function owlNotify({ text = '', kind = 'notice' } = {}) {
  const s = getOwlSettings();
  if (!s.enabled || !s.notify) return false;
  const detail = { text, kind };
  if (ready) fire('chex:owl-notify', detail); else { pending.push({ t: Date.now(), detail }); if (pending.length > 3) pending.shift(); }
  return true;
}
export const owlSay = (detail) => fire('chex:owl-say', detail);
export const emitMic = (on, src = '') => fire('chex:mic', { on: !!on, src });
export const emitAiState = (phase) => fire('chex:ai-state', { phase });

/** Wire a SpeechSynthesisUtterance so the owl sees the REAL start / word boundaries / end. Safe to call on any utterance. */
export function trackSpeech(u, text = '') {
  if (!u) return u;
  const prevStart = u.onstart, prevEnd = u.onend, prevErr = u.onerror, prevB = u.onboundary;
  u.onstart = (e) => { prevStart?.call(u, e); fire('chex:speech', { phase: 'start', text }); };
  u.onboundary = (e) => { prevB?.call(u, e); fire('chex:speech', { phase: 'boundary', text, char: e?.charIndex || 0 }); };
  u.onend = (e) => { prevEnd?.call(u, e); fire('chex:speech', { phase: 'end', text }); };
  u.onerror = (e) => { prevErr?.call(u, e); fire('chex:speech', { phase: 'end', text, error: true }); };
  return u;
}

const TAMIL = /[\u0B80-\u0BFF]/;
export const hasTamil = (t) => TAMIL.test(t || '');
/** 'ta' | 'en' for a piece of text (settings language wins unless it is 'auto'). */
export function langOf(text, pref = 'auto') { return pref === 'ta' || pref === 'en' ? pref : hasTamil(text) ? 'ta' : 'en'; }

// Cheap feeling-from-text so the owl can react in character (works for English and Tamil text and emoji).
const RX = {
  excited: /(!{2,}|🎉|🥳|🔥|amazing|awesome|congrat|winner|you won|wow|வாழ்த்து|அருமை|சூப்பர்)/i,
  surprised: /(😮|😲|whoa|really\?|unexpected|surpris|ஆச்சரிய)/i,
  confused: /(\bnot sure\b|sorry,? i|can.?t|couldn.?t|unable|error|failed|didn.?t understand|confus|புரியவில்லை|முடியவில்லை|பிழை)/i,
  happy: /(😊|😀|😍|❤|💖|thanks|thank you|glad|great|nice|welcome|happy|love|நன்றி|மகிழ்ச்சி|வணக்கம்)/i,
  calm: /(relax|calm|breathe|sleep|good night|slowly|அமைதி)/i,
  sad: /(😢|😭|☹|🥺|sorry to hear|sad|unfortunately|miss you|lost|காயம்|வருத்தம்|சோகம்)/i,
  curious: /(🤔|\bhow does\b|\bwhy\b|\bwhat if\b|wonder|interesting|\?{1}\s*$|ஏன்|எப்படி)/i,
};
export function emotionFromText(text) {
  const t = String(text || '');
  for (const k of ['excited', 'surprised', 'sad', 'confused', 'curious', 'happy', 'calm']) if (RX[k].test(t)) return k;
  return 'neutral';
}
const KIND_EMOTION = { message: 'excited', message_request: 'surprised', game_invite: 'excited', like: 'happy', follow: 'happy', comment: 'happy', error: 'confused', notice: 'happy', sad: 'sad', question: 'curious' };
export const emotionForKind = (kind) => KIND_EMOTION[kind] || 'happy';
