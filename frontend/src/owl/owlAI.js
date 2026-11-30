// The owl's brain = the AI the app already has. No new backend: text chat uses /ai/chat (streamed, NOT saved to history),
// "explain this" uses the existing Circle-to-Ask endpoint, and it keeps Circle-to-Ask's privacy rules:
//   • screen text is redacted before it leaves the device (collectRegionText) and private screens are refused,
//   • a picture is sent only after the person picked it and pressed "Explain" (consent:true), and is never stored.
import { api, inDuoSync } from '../api.js';
import { collectRegionText, encodeJpeg } from '../circleAsk/capture.js';
import { routeStatus, CONTROLS_ONLY_ROUTES } from '../circleAsk/sensitive.js';

const langName = (l) => (l === 'ta' ? 'Tamil' : undefined);
const locale = (l) => (l === 'ta' ? 'ta-IN' : (typeof navigator !== 'undefined' && navigator.language) || 'en');
const ctx = (route) => ({ screen: route || '' });
export class OwlAIError extends Error { constructor(message, code) { super(message); this.code = code; } }
const friendly = (e) => {
  const map = { NOT_CONFIGURED: 'The AI service is not set up on this server yet.', BLOCKED_SCREEN: 'I stay quiet on private screens.', NO_CONSENT: 'I need your OK before looking at a picture.', NOTHING_SELECTED: 'I could not find anything readable to explain.' };
  return new OwlAIError(map[e?.code] || e?.message || 'Something went wrong. Please try again.', e?.code);
};

export async function explainText(text, { lang = 'en', route = '', question } = {}) {
  try {
    const res = await api.circleAsk({ mode: question ? 'ask' : 'explain', question, regionText: String(text).slice(0, 1400), language: langName(lang), locale: locale(lang), context: ctx(route), history: [] });
    return res.answer;
  } catch (e) { throw friendly(e); }
}

/** Explain what is on the current screen using only its (redacted) text — no screenshot is taken. */
export async function explainScreen({ route = '', lang = 'en' } = {}) {
  if (routeStatus(route, inDuoSync()) === 'blocked') throw new OwlAIError('I stay quiet on private screens.', 'BLOCKED_SCREEN');
  const read = collectRegionText({ x: 0, y: 0, w: window.innerWidth, h: window.innerHeight }, { route });
  const text = CONTROLS_ONLY_ROUTES.has(route) ? (read.controls || []).join(', ') : read.text;
  if (!text) throw new OwlAIError('I could not find anything readable on this screen.', 'NOTHING_SELECTED');
  return explainText(text, { lang, route, question: lang === 'ta' ? 'இந்தத் திரையில் என்ன இருக்கிறது, என்ன செய்யலாம்?' : 'What is on this screen and what can I do here?' });
}

async function toBitmap(file) {
  if (typeof createImageBitmap === 'function') { try { return await createImageBitmap(file); } catch { /* fall through */ } }
  return new Promise((res, rej) => { const u = URL.createObjectURL(file); const i = new Image(); i.onload = () => { URL.revokeObjectURL(u); res(i); }; i.onerror = () => rej(new OwlAIError('That picture could not be read.', 'BAD_IMAGE')); i.src = u; });
}
/** Step 1 (local only): shrink the picked image and return a preview. Nothing is sent yet. */
export async function prepareImage(file) {
  if (!file || !/^image\//.test(file.type)) throw new OwlAIError('Please pick a picture.', 'BAD_IMAGE');
  const bmp = await toBitmap(file);
  try { return encodeJpeg(bmp, { maxEdge: 1024 }); } catch { throw new OwlAIError('That picture is too large. Try a smaller one.', 'BAD_IMAGE'); } finally { bmp.close?.(); }
}

/** Step 2 (after the person pressed Explain): send the prepared image once. */
export async function explainImage(img, { lang = 'en', route = '' } = {}) {
  try {
    const res = await api.circleAsk({ mode: 'explain', language: langName(lang), locale: locale(lang), context: ctx(route), history: [], consent: true, image: { mediaType: img.mediaType, data: img.data } });
    return res.answer;
  } catch (e) { throw friendly(e); }
}

/** Streamed chat in "auto" mode, exactly like the main CHEX AI: it answers, or draws a picture, or makes a video / audio when asked.
 *  Not saved to the person's AI history (save:false). Returns { text, command, media[] }. */
export async function chat(text, { lang = 'en', onToken, onMedia, onRoute, signal } = {}) {
  let out = '', command = null, error = null; const media = [];
  try {
    await api.aiChat({ text, engine: 'auto', save: false, language: langName(lang) }, (ev, d) => {
      if (ev === 'token') { out += d.text; onToken?.(d.text, out); }
      else if (ev === 'media') { if (d?.url) { media.push(d); onMedia?.(d, media); } }
      else if (ev === 'route') onRoute?.(d);
      else if (ev === 'command') command = d.text;
      else if (ev === 'error') error = d.message || 'Something went wrong. Please try again.';
    }, signal);
  } catch (e) { if (e?.name === 'AbortError') return { text: out, command, media, aborted: true }; throw friendly(e); }
  if (error && !out && !media.length) throw new OwlAIError(error);
  return { text: out, command, media };
}
