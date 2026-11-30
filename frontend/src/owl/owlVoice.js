// Voice for the owl: browser speech recognition (mic) + speech synthesis (voice), English and Tamil.
// Everything here reports REAL state through the owl bus (chex:mic / chex:speech), which is what drives the owl's ears and beak.
// Privacy: the microphone is only ever started by a tap, never in the background; audio never leaves the browser's own recogniser.
import { emitMic, trackSpeech, langOf } from './owlBus.js';

export const BCP = { en: 'en-IN', ta: 'ta-IN' };
const Rec = () => (typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null);
export const sttSupported = () => !!Rec();
export const ttsSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';

export const MIC_ERRORS = {
  'not-allowed': 'Microphone is blocked. Allow it in your browser settings, then tap the mic.',
  'service-not-allowed': 'Microphone is blocked. Allow it in your browser settings, then tap the mic.',
  'audio-capture': 'No microphone was found on this device.',
  network: 'Voice needs an internet connection.',
  'language-not-supported': 'This browser cannot listen in that language. Type instead.',
};

/** Pick the recognition language: explicit choice wins, otherwise the browser language (Tamil if the device is Tamil). */
export function recLang(pref = 'auto', nav = typeof navigator !== 'undefined' ? navigator : {}) {
  if (pref === 'ta' || pref === 'en') return BCP[pref];
  return /^ta/i.test(nav.language || '') ? BCP.ta : BCP.en;
}

/** One-shot recogniser. Returns { start(), stop() }. Callbacks: onInterim(text), onFinal(text), onError(message), onEnd(). */
export function createRecognizer({ lang = 'auto', onInterim, onFinal, onError, onEnd } = {}) {
  const Ctor = Rec(); let rec = null; let done = false; let heard = false;
  const stop = () => { try { rec?.abort(); } catch { /* already stopped */ } rec = null; };
  const start = () => {
    if (!Ctor) { onError?.('This browser cannot do voice input (Chrome, Edge and Safari can). Type instead.'); return false; }
    if (typeof window !== 'undefined' && !window.isSecureContext) { onError?.('The microphone only works on a secure page (https:// or localhost).'); return false; }
    stop(); done = false; heard = false;
    try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }   // never listen to our own voice
    rec = new Ctor(); rec.lang = recLang(lang); rec.continuous = false; rec.interimResults = true; rec.maxAlternatives = 1;
    rec.onstart = () => emitMic(true, 'owl');
    rec.onspeechstart = () => { heard = true; };
    rec.onresult = (e) => {
      let said = '', fin = false;
      for (let i = e.resultIndex; i < e.results.length; i++) { said += e.results[i][0].transcript; if (e.results[i].isFinal) fin = true; }
      if (fin && !done) { done = true; onFinal?.(said.trim()); } else onInterim?.(said);
    };
    rec.onerror = (e) => { if (e.error !== 'aborted' && e.error !== 'no-speech') onError?.(MIC_ERRORS[e.error] || 'Voice input stopped. Tap the mic to try again.'); };
    rec.onend = () => { emitMic(false, 'owl'); rec = null; onEnd?.({ heard, done }); };
    try { rec.start(); return true; } catch { emitMic(false, 'owl'); onError?.('Voice input could not start. Tap the mic to try again.'); return false; }
  };
  return { start, stop };
}

// ---- speech ------------------------------------------------------------------------------------------------------
export function pickVoice(lang) {
  const list = (typeof window !== 'undefined' && window.speechSynthesis?.getVoices?.()) || [];
  const bcp = BCP[lang] || lang;
  return list.find((v) => v.lang === bcp) || list.find((v) => v.lang?.toLowerCase().startsWith(bcp.split('-')[0])) || null;
}
/** 'ok' | 'missing' — Tamil needs a Tamil voice installed on the device; we say so instead of reading Tamil with an English voice. */
export function voiceStatus(lang) { return !ttsSupported() ? 'missing' : pickVoice(lang) ? 'ok' : (lang === 'ta' ? 'missing' : 'ok'); }

export function splitSentences(text, max = 180) {
  const clean = String(text || '').replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const parts = clean.match(/[^.!?।\n]+[.!?।]*/g) || [clean];
  const out = [];
  for (const p of parts.map((x) => x.trim()).filter(Boolean)) {
    if (p.length <= max) out.push(p); else for (let i = 0; i < p.length; i += max) out.push(p.slice(i, i + max));
  }
  return out;
}

/** Speak text sentence by sentence (so the owl starts talking right away). Resolves false if nothing could be spoken. */
export function speak(text, { lang = 'auto', pitch = 1, rate = 1, onEnd } = {}) {
  if (!ttsSupported()) return false;
  const chunks = splitSentences(text).slice(0, 12); if (!chunks.length) return false;
  const l = langOf(chunks.join(' '), lang);
  const voice = pickVoice(l);
  if (l === 'ta' && !voice) return false;                 // no Tamil voice installed: show the text, don't mangle it
  const synth = window.speechSynthesis; synth.cancel();
  chunks.forEach((c, i) => {
    const u = new SpeechSynthesisUtterance(c); u.lang = BCP[l]; if (voice) u.voice = voice; u.pitch = pitch; u.rate = rate;
    trackSpeech(u, c);
    if (i === chunks.length - 1) { const prev = u.onend; u.onend = (e) => { prev?.(e); onEnd?.(); }; }
    synth.speak(u);
  });
  return true;
}
export function stopSpeaking() { try { window.speechSynthesis?.cancel(); } catch { /* ignore */ } }
