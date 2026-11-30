import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { getOwlSettings, subscribeOwl, setOwlSettings, owlDismissed, setOwlDismissed, lookFor, addBond } from './owlStore.js';
import { usePerf } from '../perf/usePerf.js';
import { resolveTier, readEnv, stepDownTier, TIERS } from './owlQuality.js';
import { getOwl, hasModel } from './owlCatalog.js';
import { emotionFromText, emotionForKind, langOf, markOwlReady, markOwlGone } from './owlBus.js';
import { speak as voiceSpeak, stopSpeaking, createRecognizer, sttSupported } from './owlVoice.js';
import { explainText, explainScreen, chat } from './owlAI.js';
import { pageHelp, FEATURE_TOUR } from './owlFeatures.js';
import { parseCommand, NAV_LABEL } from './owlCommands.js';
import OwlFallback from './OwlFallback.jsx';
import CompanionSprite from './CompanionSprite.jsx';
import OwlRich, { OwlMedia } from './OwlRich.jsx';
import './owl.css';

// CHEX OWL â€” the companion. Mounted once (lazy) in App. It owns: where the owl sits, flying in / out, notification bubbles, tap-to-open
// mini assistant, drag-to-reposition, sleeping when idle, and wiring the app's real mic / speech / AI events to the 3D engine.
// All animation state lives in refs + the engine: React only re-renders for settings, and bubbles.
const HIDE_ROUTES = new Set(['snap', 'sim3d']);       // camera / 3D-editor pages own the GPU: the owl rests there
const SLEEP_MS = 45_000, LONG_PRESS_MS = 450;
const FLIGHT = { in: 1750, out: 1500 };
const EMOTION_STATE = { excited: 'excited', happy: 'celebrate', surprised: 'surprised', confused: 'confused', sad: 'sad', curious: 'curious', calm: 'calm', neutral: 'idle' };
// Interruption policy: never nag. One bubble per COOLDOWN, at most MAX_PER_WINDOW per WINDOW, and never while the person is typing.
const COOLDOWN = 8_000, WINDOW = 5 * 60_000, MAX_PER_WINDOW = 4, TYPING_HOLD = 4_000;
const GENERIC = { en: 'New notification', ta: 'à®ªà¯à®¤à®¿à®¯ à®…à®±à®¿à®µà®¿à®ªà¯à®ªà¯' };
let welcomed = false;      // the welcome wave happens once per session
let disposeT = 0;          // pending permanent teardown of the GL context
let seq = 0;

let engineMod = null;     // the lazily imported OwlEngine module (null until the owl has actually loaded)
const permaDispose = () => { try { engineMod?.disposeOwlEngine(); } catch { /* already gone */ } engineMod = null; if (canvasEl) { canvasEl.remove(); canvasEl = null; } };
const isTyping = (C) => { const a = document.activeElement; const ed = a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable); return !!ed && Date.now() - (C.lastKey || 0) < TYPING_HOLD; };
let canvasEl = null;      // ONE canvas for the whole session; the engine is bound to it forever
const getCanvas = () => canvasEl || (canvasEl = Object.assign(document.createElement('canvas'), { className: 'owl-canvas', width: 152, height: 152 }));
// Owls FLY; cats and foxes RUN along the ground. The pose names stay the same everywhere in this file; only what is drawn / how they travel differs.
const GROUND_POSE = { fly: 'run', takeoff: 'crouch', land: 'skid' };
const isGround = (id) => getOwl(id).moves === 'run';
// 3D or the light 2D sprite? A companion with a model uses 3D unless the person chose 2D, or (Auto) the device is clearly weak.
const wants3D = (id, s, env) => {
  if (!hasModel(id)) return false;
  if (s.render === '2d') return false;
  if (s.render === '3d') return true;
  return !(s.quality === 'auto' && (env.saver || (env.deviceMemory && env.deviceMemory <= 2) || (env.cores && env.cores <= 2)));
};
// What to show when 3D is unavailable (no WebGL, lost context, failed download): the 2D sprite when the companion has one, else the SVG owl.
const lightMode = (id) => (getOwl(id).sprite ? 'sprite' : 'fallback');
const idle = (fn, ms = 1500) => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: ms }) : setTimeout(fn, 200));
const canAnimate = (el) => typeof el?.animate === 'function';
const reducedNow = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

function measureInsets(dock) {
  let left = 0, bottom = 0;
  const rail = document.querySelector('.nav-rail'), bar = document.querySelector('.nav-bar-mobile');
  if (rail && rail.offsetWidth > 20 && rail.offsetHeight > 100 && getComputedStyle(rail).display !== 'none') left = Math.round(rail.getBoundingClientRect().right);
  // the phone bar floats (margins, rounded, safe area) and can slide away: use where it REALLY is, so the whole pet stands above it
  if (bar && getComputedStyle(bar).display !== 'none') { const r = bar.getBoundingClientRect(); if (r.height > 20) bottom = Math.max(0, Math.round(window.innerHeight - r.top)); }
  dock.style.setProperty('--owl-inset-left', `${left}px`); dock.style.setProperty('--owl-inset-bottom', `${bottom}px`);
  // self-check: whatever the cause (bar still sliding in, odd containers, zoom), if the pet's box still overlaps the bar, lift it clear of it
  dock.style.setProperty('--owl-fix', '0px');
  if (bar && getComputedStyle(bar).display !== 'none' && !dock.hidden) {
    const b = bar.getBoundingClientRect(), d = dock.getBoundingClientRect();
    const sameColumn = d.right > b.left + 4 && d.left < b.right - 4;
    if (b.height > 20 && b.top < window.innerHeight - 4 && sameColumn && d.height > 0 && d.bottom > b.top + 2) dock.style.setProperty('--owl-fix', `${Math.ceil(d.bottom - b.top + 6)}px`);
  }
}

export default function OwlCompanion({ route = '', navigate }) {
  const s = useSyncExternalStore(subscribeOwl, getOwlSettings, getOwlSettings);
  const perf = usePerf();
  const env = useMemo(readEnv, []);
  const tier = useMemo(() => resolveTier(s.quality, perf, env), [s.quality, perf, env]);
  const [mode, setMode] = useState('boot');          // boot | 3d | fallback
  const [bubble, setBubble] = useState(null);
  const [leaving, setLeaving] = useState(false);
  const [drag, setDrag] = useState(false);
  const dockRef = useRef(null), stageRef = useRef(null);
  const C = useRef({ eng: null, away: true, flying: false, speaking: false, aiPhase: 'idle', mic: false, present: false, tier }).current;
  const sRef = useRef(s); sRef.current = s;
  const routeRef = useRef(route); routeRef.current = route;
  const tierRef = useRef(tier); tierRef.current = tier;
  const hidden = HIDE_ROUTES.has(route);

  // ---------- low-level: pose / presence ----------
  const act = useCallback((name) => {
    C.state = name;
    const shown = isGround(sRef.current.owl) ? (GROUND_POSE[name] || name) : name;
    if (dockRef.current) dockRef.current.dataset.state = shown;
    C.eng?.play(name);
    // the 2D fallback has no clip end event: return once-poses to a resting pose ourselves
    if (!C.eng) { clearTimeout(C.fbT); const next = { land: ['idle', 1200], wave: ['idle', 1700], takeoff: ['fly', isGround(sRef.current.owl) ? 450 : 900], surprised: ['idle', 1500] }[name]; if (next) C.fbT = setTimeout(() => { if (C.state === name) act(next[0]); }, next[1]); }
  }, [C]);
  const settle = useCallback((name, ms) => {
    act(name); clearTimeout(C.revertT);
    C.revertT = setTimeout(() => { if (!C.speaking && !C.mic && !C.flying && C.aiPhase === 'idle') act('idle'); }, ms);
  }, [C, act]);
  const setAway = useCallback((away) => {
    C.away = away; const d = dockRef.current, st = stageRef.current; if (!d || !st) return;
    d.dataset.away = away ? '1' : '0'; st.style.visibility = away ? 'hidden' : 'visible';
    C.eng?.setVisible(!away && !HIDE_ROUTES.has(routeRef.current));
  }, [C]);

  // sleeping: after a quiet spell the owl dozes and the engine stops rendering completely
  const touch = useCallback(() => {
    clearTimeout(C.sleepT);
    if (C.state === 'sleep' && !C.away && !C.flying) act('idle');
    C.sleepT = setTimeout(() => {
      if (!C.away && !C.flying && !C.speaking && !C.mic && C.aiPhase === 'idle' && !C.dragging) act('sleep');
    }, SLEEP_MS);
  }, [C, act]);

  const face = useCallback((dir) => { if (dockRef.current) dockRef.current.dataset.face = dir < 0 ? 'l' : 'r'; }, []);
  const flightPath = useCallback((out, edge = false) => {
    const W = window.innerWidth, H = window.innerHeight, side = sRef.current.side;
    let far, c;
    if (isGround(sRef.current.owl)) {   // cats & foxes: sprint along the ground from / to the screen edge, with little bounces
      const r = dockRef.current?.getBoundingClientRect() || { left: 0, right: 150 };
      far = { x: side === 'left' ? -(r.right + 30) : (W - r.left) + 30, y: 0 };
      const P0g = out ? { x: 0, y: 0 } : far, P1g = out ? far : { x: 0, y: 0 }, pts = [];
      for (let i = 0; i <= 16; i++) { const t = i / 16; pts.push({ x: P0g.x + (P1g.x - P0g.x) * t, y: -Math.abs(Math.sin(t * Math.PI * 6)) * 9, t }); }
      return { pts, dirX: Math.sign(P1g.x - P0g.x) || 1, ground: true };
    }
    if (edge) {   // notification: glide in from the owl's own screen edge (left corner by default)
      const r = dockRef.current?.getBoundingClientRect() || { left: 0, right: 150 };
      far = { x: side === 'left' ? -(r.right + 30) : (W - r.left) + 30, y: -12 }; c = { x: far.x * 0.45, y: -120 };
    } else { far = { x: side === 'left' ? W * 0.8 : -W * 0.8, y: -H * 0.75 }; c = { x: far.x * 0.3, y: far.y * 0.1 - 140 }; }
    const P0 = out ? { x: 0, y: 0 } : far, P1 = out ? far : { x: 0, y: 0 };
    const pts = [];
    for (let i = 0; i <= 12; i++) { const t = i / 12, u = 1 - t; pts.push({ x: u * u * P0.x + 2 * u * t * c.x + t * t * P1.x, y: u * u * P0.y + 2 * u * t * c.y + t * t * P1.y, t }); }
    return { pts, dirX: Math.sign(P1.x - P0.x) || 1 };
  }, []);

  const flyIn = useCallback(async ({ edge = false } = {}) => {
    const d = dockRef.current, st = stageRef.current; if (!d || !st || C.flying) return;
    C.present = true; C.flying = true; setAway(false);
    const fly = sRef.current.flights && !reducedNow() && canAnimate(st);
    if (!fly) {
      if (canAnimate(st)) st.animate([{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'ease-out' });
      C.flying = false; if (!welcomed && !edge) { welcomed = true; settle('welcome', 2400); } else settle('happy', 1400); touch(); return;
    }
    const { pts, dirX, ground } = flightPath(false, edge);
    const dur = ground ? 1500 : edge ? FLIGHT.in * 0.8 : FLIGHT.in;
    C.eng?.setFacing(dirX < 0 ? -0.95 : 0.95); face(dirX); act('fly');
    const frames = pts.map((p) => ({ transform: `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0) scale(${ground ? 1 : ((edge ? 0.8 : 0.55) + (edge ? 0.2 : 0.45) * p.t).toFixed(3)})`, opacity: ground ? 1 : Math.min(1, p.t * 6 + 0.05), offset: p.t }));
    const anim = st.animate(frames, { duration: dur, easing: 'cubic-bezier(.25,.55,.3,1)' });
    C.flightAnim = anim;
    setTimeout(() => { if (C.flying) { C.eng?.setFacing(0); act('land'); } }, ground ? dur * 0.88 : dur * 0.7);
    try { await anim.finished; } catch { /* cancelled */ }
    C.flying = false; C.eng?.setFacing(0);
    if (C.state === 'fly') act('land');
    setTimeout(() => { if (!C.flying && (C.state === 'land')) { if (!welcomed && !edge) { welcomed = true; act('welcome'); } else act('idle'); } }, 1250);
    touch();
  }, [C, act, settle, setAway, touch, flightPath, face]);

  const flyOut = useCallback(async ({ wave = false } = {}) => {
    const d = dockRef.current, st = stageRef.current; if (!d || !st || C.away || C.flying) return;
    C.flying = true; clearTimeout(C.sleepT); clearTimeout(C.revertT);
    const fly = sRef.current.flights && !reducedNow() && canAnimate(st);
    if (!fly) { if (canAnimate(st)) { const a = st.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'forwards' }); try { await a.finished; } catch { /* */ } a.cancel(); } setAway(true); C.flying = false; C.present = false; return; }
    if (wave) { act('wave'); await new Promise((r) => setTimeout(r, 1500)); }
    const { pts, dirX, ground } = flightPath(true);
    C.eng?.setFacing(dirX < 0 ? -0.95 : 0.95); face(dirX); act('takeoff');
    await new Promise((r) => setTimeout(r, ground ? 380 : 650)); act('fly');
    const frames = pts.map((p) => ({ transform: `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0) scale(${ground ? 1 : (1 - 0.5 * p.t).toFixed(3)})`, opacity: Math.max(0, 1 - Math.max(0, p.t - 0.7) / 0.3), offset: p.t }));
    const anim = st.animate(frames, { duration: ground ? 1200 : FLIGHT.out, easing: 'cubic-bezier(.5,0,.8,.55)', fill: 'forwards' });
    try { await anim.finished; } catch { /* */ }
    anim.cancel(); setAway(true); act('idle'); C.eng?.setFacing(0); C.flying = false; C.present = false;
  }, [C, act, setAway, flightPath, face]);

  // Double-tap sends the companion away and remembers the choice.
  const sendAway = useCallback(() => {
    setOwlDismissed(true);
    flyOut();
  }, [flyOut]);

  // ---------- bubbles ----------
  const dismiss = useCallback(() => {
    clearTimeout(C.bubbleT);
    setBubble((b) => (b ? { ...b, closing: true } : b));
    setTimeout(() => setBubble(null), 200);
    if (sRef.current.presence === 'visit') { clearTimeout(C.leaveT); C.leaveT = setTimeout(() => { if (!C.speaking && !C.mic) flyOut(); }, 5000); }
  }, [C, flyOut]);
  const showBubble = useCallback((b) => {
    if (!sRef.current.bubbles && !b.force) return;
    clearTimeout(C.bubbleT); clearTimeout(C.leaveT);
    setBubble((prev) => (prev && !prev.closing && b.merge && Date.now() - prev.t < 4500 ? { ...b, id: prev.id, t: prev.t, more: (prev.more || 0) + 1 } : { ...b, id: ++seq, t: Date.now(), more: b.more || 0 }));
    C.bubbleT = setTimeout(dismiss, b.ttl || 6500);
  }, [C, dismiss]);

  const speakOut = useCallback((text) => {
    const st = sRef.current; if (!st.voice) return;
    const o = getOwl(st.owl); voiceSpeak(text, { lang: st.lang, pitch: o.behave.pitch, rate: o.behave.rate });
  }, []);

  const explainBubble = useCallback(async (b) => {
    setBubble((p) => (p ? { ...p, busy: true } : p)); act('think'); clearTimeout(C.bubbleT);
    const raw = b.raw || b.text; const lang = langOf(raw, sRef.current.lang);
    try {
      const ans = await explainText(raw, { lang, route: routeRef.current, question: lang === 'ta' ? 'à®‡à®¨à¯à®¤ à®…à®±à®¿à®µà®¿à®ªà¯à®ªà¯ à®Žà®©à¯à®©, à®¨à®¾à®©à¯ à®Žà®©à¯à®© à®šà¯†à®¯à¯à®¯à®²à®¾à®®à¯?' : 'What is this notification and what can I do about it?' });
      showBubble({ text: ans, kind: 'answer', ttl: 16000, actions: [] }); settle(EMOTION_STATE[emotionFromText(ans)] === 'idle' ? 'explain' : EMOTION_STATE[emotionFromText(ans)], 1800); speakOut(ans);
    } catch (e) { showBubble({ text: e.message, kind: 'error', ttl: 5000 }); settle('confused', 2200); }
  }, [C, act, settle, showBubble, speakOut]);

  // Interruption policy: notifications queue up; ONE merged bubble per cooldown, a rolling cap, never while typing or while the assistant is open.
  const flushNotify = useCallback(() => {
    clearTimeout(C.qT);
    if (!C.q?.length) return;
    const st = sRef.current, now = Date.now();
    C.times = (C.times || []).filter((t) => now - t < WINDOW);
    let wait = 0;
    if (C.listening || C.busy) wait = 3000;
    else if (isTyping(C)) wait = 2500;
    else if (now - (C.lastBubbleAt || 0) < COOLDOWN) wait = COOLDOWN - (now - C.lastBubbleAt) + 50;
    else if (C.times.length >= MAX_PER_WINDOW) wait = WINDOW - (now - C.times[0]) + 50;
    if (wait > 0) { C.qT = setTimeout(flushNotify, wait); return; }
    const items = C.q.splice(0); C.lastBubbleAt = now; C.times.push(now);
    const last = items[items.length - 1]; const raw = last.text || ''; const lang = langOf(raw, st.lang) === 'ta' ? 'ta' : 'en';
    const text = st.hideDetails || !raw ? GENERIC[lang] : raw;
    const go = () => { showBubble({ text, raw, kind: last.kind, more: items.length - 1, actions: raw ? ['explain', 'open'] : ['open'] }); settle(EMOTION_STATE[emotionForKind(last.kind)] || 'celebrate', 2400); touch(); };
    if (C.away && !C.flying) flyIn({ edge: true }).then(go); else go();
  }, [C, showBubble, settle, touch, flyIn]);


  // ---------- tap the owl -> it listens, understands, answers with emotion and takes action ----------
  const reply = useCallback((text, emo, { speak = true, ttl, media } = {}) => {
    addBond(2);   // a conversation brings you closer
    const hasMedia = !!media?.length;
    const e = emo || (hasMedia ? 'excited' : emotionFromText(text));
    C.emo = EMOTION_STATE[e] && EMOTION_STATE[e] !== 'idle' ? EMOTION_STATE[e] : 'explain';
    showBubble({ force: true, text, kind: 'answer', ttl: hasMedia ? 90_000 : (ttl || Math.min(20000, 5000 + text.length * 55)), actions: [], media: hasMedia ? media : undefined });
    settle(C.emo, 2600); if (speak && !hasMedia) speakOut(text);
  }, [C, settle, showBubble, speakOut]);

  const askAI = useCallback(async (q) => {
    const lang = langOf(q, sRef.current.lang); C.busy = true;
    const ac = new AbortController(); C.abort = ac;
    showBubble({ force: true, text: lang === 'ta' ? 'ðŸ¤” à®¯à¯‹à®šà®¿à®•à¯à®•à®¿à®±à¯‡à®©à¯â€¦' : 'ðŸ¤” Thinkingâ€¦', kind: 'think', ttl: 90000, actions: [] }); act('think');
    window.dispatchEvent(new CustomEvent('chex:ai-state', { detail: { phase: 'thinking' } }));
    try {
      let first = true;
      const { text: out, command, media, aborted } = await chat(q, {
        lang, signal: ac.signal,
        onRoute: (r) => { if (r?.label) setBubble((p) => (p && p.kind === 'think' ? { ...p, text: `âœ¨ ${r.label}â€¦` } : p)); },   // "Drawing an imageâ€¦" while it works
        onMedia: (m) => setBubble((p) => (p ? { ...p, kind: 'answer', media: [...(p.media || []), m] } : p)),
        onToken: (_t, all) => { if (first) { first = false; window.dispatchEvent(new CustomEvent('chex:ai-state', { detail: { phase: 'answering' } })); } setBubble((p) => (p ? { ...p, text: all, kind: 'answer' } : p)); },
      });
      if (aborted) return;
      let final = out;
      if (command && !out) { final = lang === 'ta' ? 'à®‡à®¤à¯ à®’à®°à¯ à®šà¯†à®¯à®²à¯. CHEX AI à®•à®Ÿà¯à®Ÿà®³à¯ˆà®ªà¯ à®ªà®Ÿà¯à®Ÿà®¿à®¯à®¿à®²à¯ à®¤à®¿à®±à®•à¯à®•à®¿à®±à¯‡à®©à¯.' : 'That is an app action. Opening the CHEX AI command bar for it.'; setTimeout(() => window.dispatchEvent(new CustomEvent('chex:codex-open', { detail: { mode: 'full', run: command } })), 400); }
      window.dispatchEvent(new CustomEvent('chex:ai-state', { detail: { phase: 'idle' } }));
      reply(final || (media?.length ? '' : 'â€¦'), undefined, { ttl: Math.min(22000, 6000 + (final || '').length * 60), media });
    } catch (e) { window.dispatchEvent(new CustomEvent('chex:ai-state', { detail: { phase: 'idle' } })); reply(e.message || 'Something went wrong.', 'confused', { speak: false, ttl: 5000 }); }
    finally { C.busy = false; C.abort = null; }
  }, [C, act, reply, showBubble]);

  const doCommand = useCallback(async (cmd, q) => {
    const lang = langOf(q, sRef.current.lang), ta = lang === 'ta', route = routeRef.current;
    switch (cmd.type) {
      case 'nav': {
        const name = NAV_LABEL[cmd.route] || cmd.route;
        reply(ta ? `à®šà®°à®¿! à®¤à®¿à®±à®•à¯à®•à®¿à®±à¯‡à®©à¯: ${name}` : `Sure! Opening ${name}.`, 'excited', { speak: false, ttl: 2600 });
        act('point'); if (sRef.current.voice) speakOut(ta ? 'à®šà®°à®¿, à®¤à®¿à®±à®•à¯à®•à®¿à®±à¯‡à®©à¯' : `Opening ${name}`);
        setTimeout(() => { navigate?.(cmd.route); }, 550); break;
      }
      case 'ai': reply(ta ? 'CHEX AI-à®à®¤à¯ à®¤à®¿à®±à®•à¯à®•à®¿à®±à¯‡à®©à¯.' : 'Opening CHEX AI.', 'happy'); setTimeout(() => window.dispatchEvent(new Event('chex:ai-open')), 500); break;
      case 'circle': reply(ta ? 'à®šà®°à®¿! à®Žà®¤à¯ˆ à®µà®¿à®³à®•à¯à®• à®µà¯‡à®£à¯à®Ÿà¯à®®à¯‹ à®…à®¤à¯ˆ à®µà®Ÿà¯à®Ÿà®®à®¿à®Ÿà¯à®™à¯à®•à®³à¯.' : 'Okay! Circle whatever you want me to explain.', 'excited'); setTimeout(() => window.dispatchEvent(new Event('chex:circle-ask-start')), 900); break;
      case 'tour': reply(FEATURE_TOUR.map((f) => `â€¢ ${f[ta ? 'ta' : 'en']}`).join('\n'), 'excited', { ttl: 20000 }); break;
      case 'screen': {
        C.busy = true; act('think'); showBubble({ force: true, text: ta ? 'ðŸ‘€ à®ªà®¾à®°à¯à®•à¯à®•à®¿à®±à¯‡à®©à¯â€¦' : 'ðŸ‘€ Taking a lookâ€¦', kind: 'think', ttl: 60000, actions: [] });
        try { reply(await explainScreen({ route, lang: ta ? 'ta' : 'en' })); } catch (e) { reply(pageHelp(route, ta ? 'ta' : 'en'), 'happy'); } finally { C.busy = false; }
        break;
      }
      case 'bye': reply(ta ? 'à®šà®°à®¿, à®ªà®¿à®±à®•à¯ à®ªà®¾à®°à¯à®ªà¯à®ªà¯‹à®®à¯! Home à® à®…à®´à¯à®¤à¯à®¤à®¿à®ªà¯ à®ªà®¿à®Ÿà®¿à®¤à¯à®¤à®¾à®²à¯ à®µà®°à¯à®µà¯‡à®©à¯.' : 'Bye! Long-press Home to call me back.', 'happy', { ttl: 3000 }); setOwlDismissed(true); setTimeout(() => flyOut({ wave: true }), 2200); break;
      case 'dance': reply(ta ? 'à®¹à¯‚à®°à¯à®°à¯‡! ðŸŽ‰' : 'Woohoo! ðŸŽ‰', 'excited', { ttl: 3000 }); act('celebrate'); clearTimeout(C.revertT); C.revertT = setTimeout(() => { if (!C.speaking && !C.flying) act('idle'); }, 3600); break;
      case 'sleep': reply(ta ? 'à®‡à®©à®¿à®¯ à®‡à®°à®µà¯â€¦ ðŸ˜´' : 'Good nightâ€¦ ðŸ˜´', 'calm', { ttl: 2500 }); setTimeout(() => { if (!C.flying && !C.mic) act('sleep'); }, 2600); break;
      case 'hello': reply(ta ? 'à®µà®£à®•à¯à®•à®®à¯! à®¨à®¾à®©à¯ à®‰à®™à¯à®•à®³à¯à®•à¯à®•à¯ à®Žà®ªà¯à®ªà®Ÿà®¿ à®‰à®¤à®µà®²à®¾à®®à¯?' : 'Hi there! How can I help you?', 'happy'); act('wave'); break;
      case 'stop': stopSpeaking(); dismiss(); settle('idle', 100); break;
      case 'lang': setOwlSettings({ lang: cmd.lang }); sRef.current = { ...sRef.current, lang: cmd.lang }; reply(cmd.lang === 'ta' ? 'à®šà®°à®¿, à®‡à®©à®¿ à®¤à®®à®¿à®´à®¿à®²à¯ à®ªà¯‡à®šà¯à®µà¯‡à®©à¯.' : 'Okay, I will speak English now.', 'happy'); break;
      default: break;
    }
  }, [C, act, reply, showBubble, speakOut, flyOut, dismiss, settle, navigate]);

  const heard = useCallback((raw) => {
    const q = (raw || '').trim(); if (!q) return;
    showBubble({ force: true, text: `â€œ${q}â€`, kind: 'heard', ttl: 1800, actions: [] });
    const cmd = parseCommand(q);
    setTimeout(() => { if (cmd) doCommand(cmd, q); else askAI(q); }, 350);
  }, [showBubble, doCommand, askAI]);

  const stopListen = useCallback(() => { C.recTok = (C.recTok || 0) + 1; try { C.rec?.stop(); } catch { /* */ } C.rec = null; C.listening = false; }, [C]);
  const listen = useCallback(() => {
    const ta = sRef.current.lang === 'ta'; stopSpeaking(); stopListen(); clearTimeout(C.leaveT); clearTimeout(C.bubbleT);
    if (!sttSupported()) { reply('This browser cannot do voice input (Chrome, Edge and Safari can).', 'confused', { speak: false, ttl: 5000 }); return; }
    const tok = C.recTok; let gotFinal = false, errored = false;
    C.listening = true; wake();
    showBubble({ force: true, text: ta ? 'ðŸŽ¤ à®šà¯Šà®²à¯à®²à¯à®™à¯à®•à®³à¯â€¦' : 'ðŸŽ¤ Iâ€™m listeningâ€¦', kind: 'listen', ttl: 25000, actions: [] });
    const rec = createRecognizer({
      lang: sRef.current.lang,
      onInterim: (t) => { if (tok === C.recTok) setBubble((p) => (p ? { ...p, text: `ðŸŽ¤ ${t}` } : p)); },
      onFinal: (t) => { if (tok !== C.recTok) return; gotFinal = true; C.listening = false; heard(t); },
      onError: (m) => { if (tok !== C.recTok) return; errored = true; C.listening = false; reply(m, 'confused', { speak: false, ttl: 6000 }); },
      onEnd: () => { if (tok !== C.recTok) return; C.listening = false; if (!gotFinal && !errored) reply(ta ? 'à®Žà®©à®•à¯à®•à¯à®•à¯ à®•à¯‡à®Ÿà¯à®•à®µà®¿à®²à¯à®²à¯ˆ. à®®à¯€à®£à¯à®Ÿà¯à®®à¯ à®¤à®Ÿà¯à®Ÿà®¿à®ªà¯ à®ªà¯‡à®šà¯à®™à¯à®•à®³à¯.' : 'I didnâ€™t catch that. Tap me and try again.', 'confused', { speak: false, ttl: 3500 }); },
    });
    C.rec = rec; if (!rec.start()) C.listening = false;
    function wake() { C.eng?.wake(); act('listen'); }
  }, [C, act, reply, showBubble, heard, stopListen]);

  const tapOwl = useCallback(() => {
    addBond(1);
    if (C.abort) { C.abort.abort(); C.busy = false; }
    if (C.listening) { stopListen(); setBubble(null); act('idle'); return; }
    listen();
  }, [C, act, listen, stopListen]);

  // ---------- engine boot (lazy, after idle) ----------
  useEffect(() => {
    if (!s.enabled) return undefined;
    let dead = false, off = () => {};
    idle(async () => {
      if (dead) return;
      const already = C.present;                                  // re-booting after a 2D/3D switch: do not replay the fly-in
      if (getOwl(sRef.current.owl).sprite && !wants3D(sRef.current.owl, sRef.current, env)) { C.eng = null; if (engineMod) permaDispose(); setMode('sprite'); }   // 2D companions need no WebGL, no three.js, no download
      else try {
        // Data Saver / very low memory (Auto quality): never download three.js + the GLB, use the light 2D owl
        if (sRef.current.quality === 'auto' && (env.saver || (env.deviceMemory && env.deviceMemory <= 1))) throw new Error('lite');
        const mod = await import('./OwlEngine.js'); if (dead) return; engineMod = mod;
        if (!mod.webglSupported()) throw new Error('no webgl');
        const eng = mod.getEngine();
        if (!eng.init(getCanvas(), tierRef.current)) throw new Error('init');
        off = eng.on((type, data) => {
          if (type === 'lost') { if (getOwl(sRef.current.owl).sprite) { C.eng = null; permaDispose(); setMode('sprite'); } else setMode('fallback'); }   // a lost GL context drops a pet to its 2D sprite for the session
          else if (type === 'restored') setMode('3d');
          else if (type === 'slow' && sRef.current.quality === 'auto') { const next = stepDownTier(tierRef.current.id); if (next) { C.tierOverride = TIERS[next]; eng.setTier({ ...TIERS[next], dpr: Math.min(TIERS[next].dpr, tierRef.current.dpr) }); dockRef.current?.style.setProperty('--owl-size', `${TIERS[next].size}px`); } }
          else if (type === 'state' && dockRef.current) dockRef.current.dataset.state = data;
        });
        await eng.setOwl(sRef.current.owl, lookFor(sRef.current.owl, sRef.current)); if (dead) return;
        eng.setReduced(reducedNow()); C.eng = eng; setMode('3d');
      } catch { if (!dead) { C.eng = null; setMode(lightMode(sRef.current.owl)); } }
      if (dead) return;
      if (dockRef.current) measureInsets(dockRef.current);
      if (already) { setAway(!!C.away); act('idle'); }
      else if (sRef.current.presence === 'perch' && !HIDE_ROUTES.has(routeRef.current) && !owlDismissed()) await flyIn(); else { setAway(true); act('idle'); }
      if (dead) return;
      // anything that arrived while the owl was still on its way is delivered now
      markOwlReady().forEach((d) => window.dispatchEvent(new CustomEvent('chex:owl-notify', { detail: d })));
    });
    return () => { dead = true; markOwlGone(); off(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.enabled, s.render]);

  useLayoutEffect(() => {
    if (mode !== 'fallback' && mode !== 'sprite' && stageRef.current) { const cv = getCanvas(); if (cv.parentNode !== stageRef.current) stageRef.current.prepend(cv); }
    else if (canvasEl?.parentNode) canvasEl.remove();   // 2D pets need no WebGL canvas: an empty block-level canvas here pushed the drawing a full pet-height below its box (behind the bottom bar)
  }, [mode, s.enabled, leaving]);

  // owl swap + quality + motion
  useEffect(() => { if (mode === 'sprite') { if (!C.away) settle('happy', 1300); return; } const eng = C.eng; if (!eng || mode !== '3d') return; eng.setOwl(s.owl, lookFor(s.owl, sRef.current)).then(() => { if (!C.away) settle('happy', 1300); }).catch(() => { C.eng = null; setMode(lightMode(s.owl)); }); }, [s.owl, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const lookKey = JSON.stringify(lookFor(s.owl, s));
  useEffect(() => { if (mode === '3d') C.eng?.setLook(JSON.parse(lookKey)); }, [lookKey, mode, C]);
  useEffect(() => {
    const t = C.tierOverride && s.quality === 'auto' ? C.tierOverride : tier;
    dockRef.current?.style.setProperty('--owl-size', `${Math.round(t.size * (window.innerWidth <= 480 ? 0.86 : 1))}px`);
    if (C.eng) C.eng.setTier(t);
  }, [tier, s.quality, mode, C]);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)'); if (!mq) return undefined;
    const on = () => C.eng?.setReduced(mq.matches); mq.addEventListener?.('change', on); return () => mq.removeEventListener?.('change', on);
  }, [C]);

  // keep clear of the app's own navigation (left rail on desktop, bottom bar on phones)
  useEffect(() => {
    const d = dockRef.current; if (!d) return undefined;
    const run = () => measureInsets(d); run();
    const ro = window.ResizeObserver ? new ResizeObserver(run) : null;
    ['.nav-rail', '.nav-bar-mobile'].forEach((q) => { const el = document.querySelector(q); if (el) ro?.observe(el); });
    const iv = setInterval(() => { if (!C.dragging && !document.hidden) run(); }, 1200);   // the bar may still be sliding in / changing: keep the pet clear of it
    const barEl = document.querySelector('.nav-bar-mobile'); let mt = 0;
    const mo = window.MutationObserver && barEl ? new MutationObserver(() => { run(); clearTimeout(mt); mt = setTimeout(run, 420); }) : null; mo?.observe(barEl, { attributes: true, attributeFilter: ['class', 'style'] });
    barEl?.addEventListener('transitionend', run);
    window.addEventListener('resize', run); window.addEventListener('orientationchange', run);
    return () => { clearInterval(iv); ro?.disconnect(); mo?.disconnect(); clearTimeout(mt); barEl?.removeEventListener('transitionend', run); window.removeEventListener('resize', run); window.removeEventListener('orientationchange', run); };
  }, [s.enabled, mode, route, C]);

  // rest on heavy / camera pages
  useEffect(() => {
    if (!s.enabled || C.away) return;
    if (hidden) C.eng?.setVisible(false); else C.eng?.setVisible(true);
  }, [hidden, s.enabled, C]);

  // switched off in Settings â†’ say goodbye, then unmount
  useEffect(() => {
    if (s.enabled || !C.present || C.away) return;
    setLeaving(true); setBubble(null);
    flyOut({ wave: true }).finally(() => setLeaving(false));
  }, [s.enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  // switching presence mode in Settings
  useEffect(() => {
    if (!s.enabled || mode === 'boot') return;
    if (s.presence === 'perch' && C.away && !hidden && !owlDismissed()) flyIn(); else if (s.presence === 'visit' && !C.away) flyOut();
  }, [s.presence]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- the app's real events ----------
  useEffect(() => {
    const ev = (name, fn) => { window.addEventListener(name, fn); return () => window.removeEventListener(name, fn); };
    const offs = [
      ev('chex:owl-notify', (e) => {
        const st = sRef.current; if (!st.enabled || !st.notify || HIDE_ROUTES.has(routeRef.current)) return;
        const { text = '', kind = 'notice' } = e.detail || {};
        (C.q = C.q || []).push({ text, kind }); if (C.q.length > 10) C.q.shift();
        flushNotify();
      }),
      ev('chex:owl-point', async (e) => {
        const st = sRef.current; if (!st.enabled || HIDE_ROUTES.has(routeRef.current)) return;
        if (C.away && !C.flying) await flyIn({ edge: true }); if (C.away || C.flying || !dockRef.current) return;
        const r = dockRef.current.getBoundingClientRect(), cx = r.left + r.width / 2, x = Number(e.detail?.x);
        const dir = !Number.isFinite(x) || x >= cx ? 1 : -1, mag = Number.isFinite(x) ? Math.min(1, Math.abs(x - cx) / (window.innerWidth * 0.4)) : 0.5;
        C.pointUntil = Date.now() + 3600; C.eng?.setFacing(dir * (0.25 + 0.35 * mag)); act(dir > 0 ? 'point' : 'pointL'); touch();
        clearTimeout(C.pointT); C.pointT = setTimeout(() => { C.eng?.setFacing(0); if (!C.speaking && !C.mic) act('idle'); }, 3600);
      }),
      ev('chex:owl-say', (e) => {
        const st = sRef.current; if (!st.enabled || HIDE_ROUTES.has(routeRef.current)) return;
        const { text = '', emotion, speak, ttl, actions } = e.detail || {}; if (!text) return;
        const emo = emotion || emotionFromText(text);
        const go = () => { showBubble({ text, kind: 'answer', ttl: ttl || Math.min(20000, 5000 + text.length * 55), actions: actions || [] }); settle(EMOTION_STATE[emo] === 'idle' ? 'explain' : EMOTION_STATE[emo], 2600); if (speak) speakOut(text); touch(); };
        if (C.away && !C.flying) flyIn().then(go); else go();
      }),
      ev('chex:mic', (e) => {
        if (!sRef.current.enabled) return; C.mic = !!e.detail?.on; touch();
        if (C.mic) { clearTimeout(C.revertT); if (C.away && !C.flying) flyIn().then(() => act('listen')); else act('listen'); }
        else if (!C.speaking && C.aiPhase === 'idle') { clearTimeout(C.revertT); C.revertT = setTimeout(() => { if (!C.mic && !C.speaking && C.aiPhase === 'idle') act('idle'); }, 700); }
      }),
      ev('chex:ai-state', (e) => {
        if (!sRef.current.enabled || C.away || C.flying) return; const ph = e.detail?.phase || 'idle'; C.aiPhase = ph; touch();
        const pointing = Date.now() < (C.pointUntil || 0);   // keep pointing at the circled content while the answer is on screen
        if (ph === 'thinking') act('think'); else if (ph === 'answering') { if (!pointing) act('explain'); } else if (!C.speaking && !C.mic && !pointing) act('idle');
      }),
      ev('chex:speech', (e) => {
        if (!sRef.current.enabled || C.away || C.flying) return; const d = e.detail || {}; touch();
        if (d.phase === 'start') { clearTimeout(C.speechEnd); clearTimeout(C.revertT); C.speaking = true; C.eng?.setTalking(true); act(C.aiPhase === 'answering' ? 'explain' : 'speak'); }
        else if (d.phase === 'boundary') C.eng?.pulseMouth(0.55);
        else if (d.phase === 'end') { clearTimeout(C.speechEnd); C.speechEnd = setTimeout(() => { C.speaking = false; C.eng?.setTalking(false); if (!C.mic) act(C.aiPhase === 'thinking' ? 'think' : 'idle'); if (C.emo && !C.mic && C.aiPhase === 'idle') { const e = C.emo; C.emo = null; settle(e, 1800); } if (sRef.current.presence === 'visit') dismiss(); }, 280); }
      }),
      ev('chex:ai-open', () => {
        const st = sRef.current; if (!st.enabled || HIDE_ROUTES.has(routeRef.current)) return;
        if (C.away) flyIn(); else { C.eng?.wake(); settle('happy', 1400); } touch();
      }),
      ev('chex:owl-open', () => { const st = sRef.current; if (!st.enabled) return; setOwlDismissed(false); if (C.away && !C.flying) flyIn(); }),
      ev('chex:owl-goodbye', () => { flyOut({ wave: true }); }),
    ];
    return () => offs.forEach((f) => f());
  }, [C, act, settle, showBubble, flyIn, flyOut, speakOut, touch, dismiss, flushNotify]);

  // Long-press the CHEX logo on Home, or the Home icon (bottom bar on phones, first icon on the left) -> the pet comes back.
  useEffect(() => {
    if (!s.enabled) return undefined;
    let timer = 0, sx = 0, sy = 0, fired = false;
    const cancel = () => { clearTimeout(timer); timer = 0; };
    const down = (e) => {
      const btn = e.target?.closest?.('[data-owl-home]'); if (!btn || (e.button !== undefined && e.button > 0)) return;
      fired = false; sx = e.clientX; sy = e.clientY; cancel();
      timer = setTimeout(() => {
        timer = 0; fired = true; navigator.vibrate?.(15);
        if (HIDE_ROUTES.has(routeRef.current)) return;
        setOwlDismissed(false); if (C.away && !C.flying) flyIn(); else if (!C.flying) settle('wave', 1700);
      }, LONG_PRESS_MS + 50);
    };
    const move = (e) => { if (timer && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) cancel(); };
    const click = (e) => { if (fired && e.target?.closest?.('[data-owl-home]')) { fired = false; e.stopPropagation(); e.preventDefault(); } };   // the long press must not also navigate
    const menu = (e) => { if (e.target?.closest?.('[data-owl-home]')) e.preventDefault(); };
    document.addEventListener('pointerdown', down, true); document.addEventListener('pointermove', move, true);
    document.addEventListener('pointerup', cancel, true); document.addEventListener('pointercancel', cancel, true);
    document.addEventListener('click', click, true); document.addEventListener('contextmenu', menu, true);
    return () => { cancel(); document.removeEventListener('pointerdown', down, true); document.removeEventListener('pointermove', move, true); document.removeEventListener('pointerup', cancel, true); document.removeEventListener('pointercancel', cancel, true); document.removeEventListener('click', click, true); document.removeEventListener('contextmenu', menu, true); };
  }, [s.enabled, C, flyIn, settle]);

  // Never compete with the person's hands: while the page scrolls or they type in a field, the owl holds its last frame (no GPU work),
  // then carries on ~0.25 s after they stop.
  useEffect(() => {
    if (!s.enabled) return undefined;
    let t = 0; const hold = (ms) => { C.eng?.pause(); clearTimeout(t); t = setTimeout(() => C.eng?.resume(), ms); };
    const onScroll = () => hold(250);
    const onPress = () => hold(500);                       // taps / clicks start UI transitions (composer opening, page changes): give them the frame budget first
    const onKey = (e) => { const a = e.target; if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable)) hold(700); };
    window.addEventListener('scroll', onScroll, { capture: true, passive: true }); window.addEventListener('wheel', onScroll, { passive: true });
    window.addEventListener('touchmove', onScroll, { passive: true }); window.addEventListener('keydown', onKey, true); window.addEventListener('pointerdown', onPress, { capture: true, passive: true });
    return () => { clearTimeout(t); C.eng?.resume(); window.removeEventListener('scroll', onScroll, true); window.removeEventListener('wheel', onScroll); window.removeEventListener('touchmove', onScroll); window.removeEventListener('keydown', onKey, true); window.removeEventListener('pointerdown', onPress, true); };
  }, [s.enabled, C]);

  // Escape closes the bubble; the owl glances at the pointer (cheap: only updates a target, never wakes a sleeping owl)
  useEffect(() => {
    if (!s.enabled) return undefined;
    const onKey = (e) => { if (e.key !== 'Escape') C.lastKey = Date.now(); if (e.key === 'Escape') { if (bubble) dismiss(); } };
    let raf = 0, px = 0, py = 0;
    const glance = (e) => {
      px = e.clientX; py = e.clientY;
      if (raf || reducedNow()) return;
      raf = requestAnimationFrame(() => { raf = 0; const eng = C.eng, d = dockRef.current; if (!eng || eng.frozen || C.away || C.flying || !d) return; const r = d.getBoundingClientRect(); eng.setLook((px - (r.left + r.width / 2)) / (window.innerWidth * 0.5), ((r.top + r.height * 0.55) - py) / (window.innerHeight * 0.5)); });
    };
    window.addEventListener('keydown', onKey); window.addEventListener('pointermove', glance, { passive: true }); window.addEventListener('pointerdown', glance, { passive: true });
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointermove', glance); window.removeEventListener('pointerdown', glance); cancelAnimationFrame(raf); };
  }, [s.enabled, bubble, C, dismiss]);

  useEffect(() => {
    clearTimeout(disposeT);       // (StrictMode / quick remounts keep the renderer)
    return () => {
      ['sleepT', 'revertT', 'bubbleT', 'speechEnd', 'leaveT', 'fbT', 'qT', 'pointT', 'tapT'].forEach((k) => clearTimeout(C[k])); C.eng?.setVisible(false); stopSpeaking(); C.recTok = (C.recTok || 0) + 1; try { C.rec?.stop(); } catch { /* */ }
      disposeT = setTimeout(permaDispose, 2500);          // really gone (logout / owl unmounted): release every GPU object and the GL context
    };
  }, [C]);
  // switched off for good: after a quiet 30 s release the GPU entirely (re-enabling boots a fresh engine)
  useEffect(() => {
    clearTimeout(C.offT);
    if (!s.enabled && !leaving) C.offT = setTimeout(() => { permaDispose(); C.eng = null; C.present = false; C.away = true; setMode('boot'); }, 30_000);
    return () => clearTimeout(C.offT);
  }, [s.enabled, leaving, C]);

  // ---------- tap = mini assistant Â· hold = drag to reposition ----------
  const onPointerDown = (e) => {
    if (e.button > 0) return; const el = e.currentTarget; const d = dockRef.current; const start = { x: e.clientX, y: e.clientY }; let moved = false, held = false;
    el.setPointerCapture?.(e.pointerId); touch();
    const begin = () => { if (held) return; held = true; C.dragging = true; C.lastTap = 0; clearTimeout(C.tapT); setDrag(true); C.eng?.wake(); act('surprised'); navigator.vibrate?.(12); };
    const hold = setTimeout(begin, LONG_PRESS_MS);
    const size = d.offsetWidth;
    const move = (ev) => {
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 8) moved = true;
      if (!held) { if (!moved) return; clearTimeout(hold); begin(); }   // drag the moment it is moved; a hold also picks it up
      d.style.left = `${Math.max(0, Math.min(window.innerWidth - size, ev.clientX - size / 2))}px`; d.style.right = 'auto';
      d.style.bottom = `${Math.max(0, Math.min(window.innerHeight - size, window.innerHeight - ev.clientY - size * 0.4))}px`;
    };
    const up = () => {
      clearTimeout(hold); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      if (held) {
        const r = d.getBoundingClientRect(); const side = r.left + r.width / 2 < window.innerWidth / 2 ? 'left' : 'right';
        const inset = parseFloat(d.style.getPropertyValue('--owl-inset-bottom')) || 0;
        const fix = parseFloat(d.style.getPropertyValue('--owl-fix')) || 0;
        const lift = Math.max(0, Math.round(window.innerHeight - r.bottom - inset - 2 - fix));
        d.style.left = d.style.right = d.style.bottom = ''; C.dragging = false; setDrag(false);
        setOwlSettings({ side, lift: Math.min(lift, window.innerHeight - size - 40) }); settle('happy', 1400);
      } else if (!moved) {
        const now = Date.now();
        if (now - (C.lastTap || 0) < 340) { C.lastTap = 0; clearTimeout(C.tapT); stopListen(); C.abort?.abort(); stopSpeaking(); setBubble(null); sendAway(); }   // double-tap: send away and remember choice
        else { C.lastTap = now; clearTimeout(C.tapT); C.tapT = setTimeout(() => { C.lastTap = 0; tapOwl(); }, 330); }                                          // single tap: listen (after the double-tap window)
      }
    };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };

  const o = getOwl(s.owl);
  const hud = useHud(C);
  if (!s.enabled && !leaving) return null;
  const t = C.tierOverride && s.quality === 'auto' ? C.tierOverride : tier;
  return (
    <div ref={dockRef} className={`owl-dock${t.blur ? ' blur' : ''}${drag ? ' dragging' : ''}`} data-side={s.side} data-state="idle" data-away="1" data-mode={mode}
      style={{ '--owl-lift': `${s.lift}px` }} hidden={hidden}>
      <div ref={stageRef} className="owl-stage" style={{ visibility: 'hidden' }}>{mode === 'fallback' && <OwlFallback owlId={s.owl} />}{mode === 'sprite' && <CompanionSprite id={s.owl} />}</div>
      <button type="button" className="owl-hit" onPointerDown={onPointerDown} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tapOwl(); } }}
        aria-label={`${o.name} the ${o.species}. Tap to talk to me, double-tap to send me away, drag to move me. Long-press Home to call me back.`} title={`${o.name} â€” tap to talk, double-tap to ${o.moves === 'run' ? 'run away' : 'fly away'}, hold to move`} />
      {bubble && (
        <div className={`owl-bubble${bubble.closing ? ' out' : ''}`} role="status" aria-live="polite"
          onPointerEnter={() => clearTimeout(C.bubbleT)} onPlayCapture={() => clearTimeout(C.bubbleT)} onPointerLeave={() => { C.bubbleT = setTimeout(dismiss, bubble.media?.length ? 20000 : 3500); }}>
          <button type="button" className="owl-x" onClick={dismiss} aria-label="Dismiss">Ã—</button>
          {!!bubble.text && <div className="owl-b-text"><OwlRich text={bubble.text} /></div>}
          {!!bubble.media?.length && <div className="owl-b-media">{bubble.media.map((m, i) => <OwlMedia key={m.id || m.url || i} m={m} />)}</div>}
          {bubble.more > 0 && <div className="owl-b-more">+{bubble.more} more</div>}
          {!!bubble.actions?.length && (
            <div className="owl-b-row">
              {bubble.actions.includes('explain') && <button type="button" className="owl-chip primary" disabled={bubble.busy} onClick={() => explainBubble(bubble)}>{bubble.busy ? 'â€¦' : (langOf(bubble.text, s.lang) === 'ta' ? 'à®µà®¿à®³à®•à¯à®•à¯' : 'Explain')}</button>}
              {bubble.actions.includes('open') && <button type="button" className="owl-chip" onClick={() => { dismiss(); navigate?.('notifications'); }}>{langOf(bubble.text, s.lang) === 'ta' ? 'à®¤à®¿à®±' : 'Open'}</button>}
            </div>
          )}
        </div>
      )}
      {hud}
    </div>
  );
}

// Optional live performance read-out for testing on a real device: add ?owlperf=1 to the URL (or localStorage chex.owl.hud = 1).
function useHud(C) {
  const on = useMemo(() => { try { return /[?&]owlperf=1/.test(location.search) || localStorage.getItem('chex.owl.hud') === '1'; } catch { return false; } }, []);
  const [txt, setTxt] = useState('');
  useEffect(() => { try { if (localStorage.getItem('chex.owl.debug') === '1') window.__owl = C; } catch { /* ignore */ } }, [C]);   // test hook only (no HUD, no timers)
  useEffect(() => {
    if (!on) return undefined;
    window.__owl = C;
    const iv = setInterval(() => { const st = C.eng?.stats(); const m = performance.memory; setTxt(st ? `${st.tier} ${st.state} ${st.running ? 'â–¶' : 'â– '}  ${st.fps.toFixed(0)}fps  cpu ${st.cpuMsAvg.toFixed(1)}ms  ${st.calls}dc ${st.triangles}tri  geo ${st.geometries} tex ${st.textures}${m ? `  heap ${(m.usedJSHeapSize / 1048576).toFixed(0)}MB` : ''}` : '2D / no frames'); }, 700);
    return () => clearInterval(iv);
  }, [on, C]);
  return on ? <pre style={{ position: 'absolute', bottom: '100%', left: 0, margin: 0, font: '10px monospace', background: 'rgba(0,0,0,.7)', color: '#8f8', padding: 3, pointerEvents: 'none', whiteSpace: 'pre' }}>{txt}</pre> : null;
}
