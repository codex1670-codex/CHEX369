import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';

vi.mock('../src/api.js', () => ({ api: { circleAsk: vi.fn(), aiChat: vi.fn() }, inDuoSync: () => false }));
vi.mock('../src/perf/usePerf.js', () => ({ usePerf: () => ({ level: 'balanced', fps: 60 }) }));

const store = await import('../src/owl/owlStore.js');
const bus = await import('../src/owl/owlBus.js');
const quality = await import('../src/owl/owlQuality.js');
const voice = await import('../src/owl/owlVoice.js');
const { OWLS, LEGACY_OWLS, STAGES, SPECIES, palette } = await import('../src/owl/owlCatalog.js');
const { default: OwlFallback } = await import('../src/owl/OwlFallback.jsx');
const { default: OwlSettings } = await import('../src/owl/OwlSettings.jsx');
const { default: OwlRich, OwlMedia } = await import('../src/owl/OwlRich.jsx');
const owlAI = await import('../src/owl/owlAI.js');
const { api: mockApi } = await import('../src/api.js');
const { default: OwlCompanion } = await import('../src/owl/OwlCompanion.jsx');

beforeEach(() => { cleanup(); localStorage.clear(); store._reloadOwlSettings(); bus.markOwlGone(); window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} }); });
afterEach(() => vi.useRealTimers());

describe('owl settings store', () => {
  it('defaults: on, Ollie, auto quality, left corner, perched', () => {
    const s = store.getOwlSettings();
    expect(s).toMatchObject({ enabled: true, owl: 'ollie', quality: 'auto', side: 'left', presence: 'perch', notify: true, flights: true });
  });
  it('persists, and sanitises garbage from storage', () => {
    store.setOwlSettings({ owl: 'teenfoxy', side: 'right', quality: 'eco', lift: 120 });
    store._reloadOwlSettings();
    expect(store.getOwlSettings()).toMatchObject({ owl: 'teenfoxy', side: 'right', quality: 'eco', lift: 120 });
    localStorage.setItem(store.OWL_KEY, JSON.stringify({ owl: 'dragon', side: 'up', quality: 'insane', lift: 'x', enabled: 'no' }));
    store._reloadOwlSettings();
    expect(store.getOwlSettings()).toMatchObject({ owl: 'ollie', side: 'left', quality: 'auto', lift: 0, enabled: true });
    localStorage.setItem(store.OWL_KEY, '{not json'); store._reloadOwlSettings();
    expect(store.getOwlSettings().owl).toBe('ollie');
  });
  it('notifies subscribers and can be reset', () => {
    const fn = vi.fn(); const off = store.subscribeOwl(fn);
    store.setOwlSettings({ voice: false }); expect(fn).toHaveBeenCalled();
    store.resetOwlSettings(); expect(store.getOwlSettings().voice).toBe(true); off();
  });
});

describe('quality tiers', () => {
  it('explicit modes win; auto follows the device profile', () => {
    expect(quality.resolveTier('ultra', { level: 'lite' }, { dpr: 3 }).id).toBe('ultra');
    expect(quality.resolveTier('auto', { level: 'lite' }).id).toBe('eco');
    expect(quality.resolveTier('auto', { level: 'balanced' }).id).toBe('normal');
    expect(quality.resolveTier('auto', { level: 'ultra' }, { deviceMemory: 8, cores: 8 }).id).toBe('normal');   // Auto never picks Ultra
    expect(quality.resolveTier('ultra', null, { deviceMemory: 8 }).id).toBe('ultra');                           // Ultra is a deliberate choice
  });
  it('auto drops to eco for data saver / low memory / few cores, and ultra eases off for reduced motion', () => {
    expect(quality.resolveTier('auto', { level: 'ultra' }, { saver: true }).id).toBe('eco');
    expect(quality.resolveTier('auto', { level: 'ultra' }, { deviceMemory: 2 }).id).toBe('eco');
    expect(quality.resolveTier('auto', { level: 'balanced' }, { cores: 2 }).id).toBe('eco');
    expect(quality.resolveTier('ultra', null, { reduced: true }).id).toBe('normal');
  });
  it('caps pixel ratio, lowers frame rates on slow devices, and steps down', () => {
    expect(quality.resolveTier('ultra', null, { dpr: 1 }).dpr).toBe(1);
    expect(quality.resolveTier('ultra', null, { dpr: 3 }).dpr).toBe(2);
    const slow = quality.resolveTier('normal', { fps: 30 }, { dpr: 2 }); expect(slow.activeFps).toBeLessThanOrEqual(30);
    expect(quality.stepDownTier('ultra')).toBe('normal'); expect(quality.stepDownTier('normal')).toBe('eco'); expect(quality.stepDownTier('eco')).toBeNull();
    expect(quality.TIERS.eco.size).toBeLessThan(quality.TIERS.ultra.size);
    expect(quality.TIERS.eco.blur).toBe(false); expect(quality.TIERS.ultra.blur).toBe(true);
  });
});

describe('owl bus', () => {
  it('owlNotify: false when the owl or its notifications are off (so the emoji rain still runs)', () => {
    store.setOwlSettings({ enabled: false }); expect(bus.owlNotify({ text: 'x' })).toBe(false);
    store.setOwlSettings({ enabled: true, notify: false }); expect(bus.owlNotify({ text: 'x' })).toBe(false);
  });
  it('holds notifications until the owl is on screen, then hands them over (nothing lost)', () => {
    const seen = []; const on = (e) => seen.push(e.detail); window.addEventListener('chex:owl-notify', on);
    expect(bus.owlNotify({ text: 'early', kind: 'message' })).toBe(true); expect(seen).toHaveLength(0);
    expect(bus.markOwlReady()).toEqual([{ text: 'early', kind: 'message' }]);
    bus.owlNotify({ text: 'live' }); expect(seen).toEqual([{ text: 'live', kind: 'notice' }]);
    window.removeEventListener('chex:owl-notify', on);
  });
  it('detects Tamil and picks reaction emotions in both languages', () => {
    expect(bus.langOf('\u0BB5\u0BA3\u0B95\u0BCD\u0B95\u0BAE\u0BCD friend')).toBe('ta'); expect(bus.langOf('hello')).toBe('en'); expect(bus.langOf('\u0BB5\u0BA3\u0B95\u0BCD\u0B95\u0BAE\u0BCD', 'en')).toBe('en'); expect(bus.langOf('hello', 'ta')).toBe('ta');
    expect(bus.emotionFromText('Congratulations!! ðŸŽ‰')).toBe('excited'); expect(bus.emotionFromText('Sorry, I could not do that')).toBe('confused');
    expect(bus.emotionFromText('\u0BA8\u0BA9\u0BCD\u0BB1\u0BBF')).toBe('happy'); expect(bus.emotionFromText('plain text')).toBe('neutral');
    expect(bus.emotionForKind('message_request')).toBe('surprised');
  });
  it('trackSpeech reports the real start / boundary / end of an utterance', () => {
    const phases = []; const on = (e) => phases.push(e.detail.phase); window.addEventListener('chex:speech', on);
    const u = {}; bus.trackSpeech(u, 'hi'); u.onstart({}); u.onboundary({ charIndex: 3 }); u.onend({}); u.onerror({});
    expect(phases).toEqual(['start', 'boundary', 'end', 'end']); window.removeEventListener('chex:speech', on);
  });
});

describe('voice helpers', () => {
  it('splits English and Tamil text into speakable sentences', () => {
    expect(voice.splitSentences('One. Two! Three?')).toEqual(['One.', 'Two!', 'Three?']);
    expect(voice.splitSentences('à®µà®£à®•à¯à®•à®®à¯. à®¨à®²à®®à®¾? à®¨à®©à¯à®±à®¿à¥¤')).toHaveLength(3);
    expect(voice.splitSentences('a'.repeat(400), 180).every((x) => x.length <= 180)).toBe(true);
    expect(voice.splitSentences('**bold** `code`')).toEqual(['bold code']);
  });
  it('picks the recognition language from the setting or the device language', () => {
    expect(voice.recLang('ta')).toBe('ta-IN'); expect(voice.recLang('en')).toBe('en-IN');
    expect(voice.recLang('auto', { language: 'ta-IN' })).toBe('ta-IN'); expect(voice.recLang('auto', { language: 'en-US' })).toBe('en-IN');
  });
  it('never reads Tamil with a missing voice, and says so', () => {
    expect(voice.speak('à®µà®£à®•à¯à®•à®®à¯', { lang: 'ta' })).toBe(false);   // no speechSynthesis in jsdom
    expect(voice.voiceStatus('ta')).toBe('missing');
  });
});

describe('legacy 3D owl assets (GLB, no longer in the picker)', () => {
  const dir = path.resolve(__dirname, '../public/owls');
  const need = ['idle', 'listen', 'think', 'speak', 'explain', 'happy', 'excited', 'surprised', 'confused', 'calm', 'sleep', 'fly', 'land', 'takeoff', 'wave', 'welcome', 'celebrate', 'point', 'pointL'];
  const readGlb = (f) => {
    const b = fs.readFileSync(path.join(dir, f)); expect(b.toString('ascii', 0, 4)).toBe('glTF');
    const len = b.readUInt32LE(12); return { size: b.length, json: JSON.parse(b.toString('utf8', 20, 20 + len)) };
  };
  it('ships several distinct owls with posters', () => {
    expect(LEGACY_OWLS.length).toBeGreaterThanOrEqual(4); expect(new Set(LEGACY_OWLS.map((o) => o.id)).size).toBe(LEGACY_OWLS.length);
    expect(new Set(LEGACY_OWLS.map((o) => palette(o.id).base)).size).toBe(LEGACY_OWLS.length);
    for (const o of LEGACY_OWLS) expect(fs.existsSync(path.join(dir, `${o.id}.webp`))).toBe(true);
  });
  it.each(LEGACY_OWLS.map((o) => o.file))('%s is a compressed, skinned, animated GLB with every clip', (f) => {
    const { size, json } = readGlb(f);
    expect(size).toBeLessThan(250 * 1024);                                         // compressed
    expect(json.extensionsUsed).toContain('EXT_meshopt_compression');
    expect(json.skins).toHaveLength(1); expect(json.skins[0].joints.length).toBeGreaterThanOrEqual(25);
    expect(json.meshes[0].primitives.length).toBeLessThanOrEqual(4);              // â‰¤ 4 draw calls per owl
    expect((json.images || []).length).toBe(0);                                    // no textures to download / upload
    expect(json.animations.map((a) => a.name).sort()).toEqual([...need].sort());
  });
  it('every owl shares the same skeleton so clips and expressions are interchangeable', () => {
    const names = (f) => { const { json } = readGlb(f); return json.skins[0].joints.map((j) => json.nodes[j].name).sort().join(','); };
    const first = names(LEGACY_OWLS[0].file); for (const o of LEGACY_OWLS) expect(names(o.file)).toBe(first);
  });
});

describe('companion roster', () => {
  it('every animal comes in kid, teen and adult, all unique', () => {
    expect(OWLS).toHaveLength(9); expect(new Set(OWLS.map((o) => o.id)).size).toBe(9);
    for (const sp of SPECIES) for (const st of STAGES) expect(OWLS.filter((o) => o.species === sp && o.stage === st)).toHaveLength(1);
  });
  it('owls fly; cats and foxes run', () => {
    for (const o of OWLS) expect(o.moves).toBe(o.species === 'owl' ? 'fly' : 'run');
  });
  it('voices get lower as they grow up', () => {
    for (const sp of SPECIES) { const p = (st) => OWLS.find((o) => o.species === sp && o.stage === st).behave.pitch; expect(p('kid')).toBeGreaterThan(p('teen')); expect(p('teen')).toBeGreaterThan(p('adult')); }
  });
  it('every companion has a drawing, and the stylesheet has run and fly animations', async () => {
    const { default: Sprite } = await import('../src/owl/CompanionSprite.jsx');
    for (const o of OWLS) { const { container } = render(<Sprite id={o.id} />); expect(container.querySelector(`svg.cmp-${o.species}`)).toBeTruthy(); cleanup(); }
    const css = fs.readFileSync(path.resolve(__dirname, '../src/owl/sprite.css'), 'utf8');
    expect(css).toMatch(/data-state="run"[^{]*\.cmp-leg/); expect(css).toMatch(/data-state="fly"[^{]*\.cmp-owl[^{]*\.cmp-wing/);
  });
});

describe('rich replies (pictures, videos, links)', () => {
  it('links are tappable and open safely; bare picture / video addresses become the picture / video', () => {
    const { container } = render(<OwlRich text="See https://chex.app/docs. And https://x.com/a.png then https://x.com/b.mp4" />);
    const a = container.querySelector('a.owl-link'); expect(a.getAttribute('href')).toBe('https://chex.app/docs'); expect(a.rel).toMatch(/noopener/);
    expect(container.querySelector('img').getAttribute('src')).toBe('https://x.com/a.png'); expect(container.querySelector('video').getAttribute('src')).toBe('https://x.com/b.mp4');
  });
  it('never renders javascript: / data: addresses', () => {
    const { container } = render(<><OwlMedia m={{ kind: 'image', url: 'javascript:alert(1)' }} /><OwlMedia m={{ kind: 'video', url: 'data:text/html;base64,AA' }} /><OwlMedia m={{ kind: 'image', url: '//evil.example/x.png' }} /></>);
    expect(container.querySelector('img,video,a')).toBeNull();
  });
  it('shows generated images, videos and audio from the AI', () => {
    const { container } = render(<><OwlMedia m={{ kind: 'image', url: '/api/ai/media/1', prompt: 'a red fox' }} /><OwlMedia m={{ kind: 'video', url: '/api/ai/media/2' }} /><OwlMedia m={{ kind: 'audio', url: '/api/ai/media/3' }} /></>);
    expect(container.querySelector('img').alt).toBe('a red fox'); expect(container.querySelector('video[controls]')).toBeTruthy(); expect(container.querySelector('audio[controls]')).toBeTruthy();
  });
  it('chat() uses the same auto engine as CHEX AI, is not saved, and hands back media', async () => {
    mockApi.aiChat.mockImplementation(async (payload, cb) => { cb('route', { label: 'Drawing an image' }); cb('media', { kind: 'image', url: '/api/ai/media/9', id: '9' }); cb('token', { text: 'Here is your image.' }); });
    const seen = []; const r = await owlAI.chat('draw a red fox', { onMedia: (m) => seen.push(m.id), onRoute: (x) => seen.push(x.label) });
    const payload = mockApi.aiChat.mock.calls.at(-1)[0];
    expect(payload).toMatchObject({ engine: 'auto', save: false, text: 'draw a red fox' });
    expect(r.media).toHaveLength(1); expect(r.text).toBe('Here is your image.'); expect(seen).toEqual(['Drawing an image', '9']);
  });
});

describe('fallback owl', () => {
  it('renders an accessible-hidden SVG in the owl palette', () => {
    const { container } = render(<OwlFallback owlId="nova" />);
    expect(container.querySelector('svg.ofb')).toBeTruthy(); expect(container.innerHTML).toContain(palette('nova').iris);
  });
});

describe('OwlSettings', () => {
  it('lets people switch owls, quality, side and presence', () => {
    render(<OwlSettings />);
    fireEvent.click(screen.getByRole('tab', { name: /Teen/ }));
    fireEvent.click(screen.getByRole('radio', { name: /Teen Foxy/ })); expect(store.getOwlSettings().owl).toBe('teenfoxy');
    fireEvent.click(screen.getByRole('radio', { name: /Eco/ })); expect(store.getOwlSettings().quality).toBe('eco');
    fireEvent.click(screen.getByRole('button', { name: /Right corner/ })); expect(store.getOwlSettings().side).toBe('right');
    fireEvent.click(screen.getByRole('button', { name: /Only visits/ })); expect(store.getOwlSettings().presence).toBe('visit');
    fireEvent.click(screen.getByRole('switch', { name: /Owl on/ })); expect(store.getOwlSettings().enabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: /Tamil/ })); expect(store.getOwlSettings().lang).toBe('ta');
  });
});

describe('OwlCompanion (2D companions: no WebGL needed)', () => {
  it('renders nothing at all when switched off', () => {
    store.setOwlSettings({ enabled: false });
    const { container } = render(<OwlCompanion route="feed" />); expect(container.querySelector('.owl-dock')).toBeNull();
  });
  it('draws the 2D companion, never touches WebGL, and stays out of the way until tapped', async () => {
    const getCtx = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    const { container } = render(<OwlCompanion route="feed" />);
    await waitFor(() => expect(container.querySelector('.owl-dock').dataset.mode).toBe('sprite'), { timeout: 4000 });
    expect(container.querySelector('svg.cmp-owl')).toBeTruthy();
    const webgl = getCtx.mock.calls.filter((c) => /webgl/.test(c[0])); expect(webgl).toHaveLength(0);
    const hit = container.querySelector('.owl-hit'); expect(hit.getAttribute('aria-label')).toMatch(/Ollie the owl/);
  });
  it('the dock lets clicks through; only the owl body, bubble and panel catch them; blur is off by default', () => {
    const css = fs.readFileSync(path.resolve(__dirname, '../src/owl/owl.css'), 'utf8');
    const rule = (sel) => (css.match(new RegExp(`${sel.replace(/[.[\\]"=*]/g, '\\\\$&')}\\s*\\{([^}]*)\\}`)) || [])[1] || '';
    expect(rule('.owl-dock')).toMatch(/pointer-events:\s*none/); expect(rule('.owl-hit')).toMatch(/pointer-events:\s*auto/);
    expect(css).toMatch(/\.owl-bubble,\s*\.owl-panel\s*\{[^}]*pointer-events:\s*auto/);
    const base = css.split('.owl-dock.blur')[0]; expect(base).not.toMatch(/backdrop-filter:\s*blur/);          // live blur only via the Ultra-only .blur class
    expect(css).toMatch(/html\[data-scrolling\][^{]*\{[^}]*backdrop-filter:\s*none/);                      // and never while scrolling
    expect(css).toMatch(/prefers-reduced-motion/);
  });
  it('stands fully ABOVE the phone bottom bar (measured from the bar\'s real position) so Home stays tappable', () => {
    const css = fs.readFileSync(path.resolve(__dirname, '../src/owl/owl.css'), 'utf8');
    expect(css).toMatch(/bottom:\s*calc\(max\(var\(--owl-inset-bottom\)/);
    const src = fs.readFileSync(path.resolve(__dirname, '../src/owl/OwlCompanion.jsx'), 'utf8');
    expect(src).toMatch(/getBoundingClientRect\(\);\s*if \(r\.height > 20\) bottom = Math\.max\(0, Math\.round\(window\.innerHeight - r\.top\)\)/);
  });
  it('can be dragged the moment it is moved (no hold needed) and remembers where it was dropped', async () => {
    const { container } = render(<OwlCompanion route="feed" />);
    await waitFor(() => expect(container.querySelector('.owl-dock').dataset.away).toBe('0'), { timeout: 4000 });
    const hit = container.querySelector('.owl-hit');
    await act(async () => { fireEvent.pointerDown(hit, { button: 0, clientX: 20, clientY: 600, pointerId: 1 }); fireEvent.pointerMove(hit, { clientX: 300, clientY: 500, pointerId: 1 }); });
    expect(container.querySelector('.owl-dock').className).toContain('dragging');
    await act(async () => { fireEvent.pointerUp(hit, { pointerId: 1 }); });
    expect(container.querySelector('.owl-dock').className).not.toContain('dragging');
  });
  it('self-corrects: if its box still overlaps the bottom bar it lifts itself clear (--owl-fix)', () => {
    const css = fs.readFileSync(path.resolve(__dirname, '../src/owl/owl.css'), 'utf8');
    expect(css).toMatch(/var\(--owl-fix, 0px\)/);
    const src = fs.readFileSync(path.resolve(__dirname, '../src/owl/OwlCompanion.jsx'), 'utf8');
    expect(src).toMatch(/--owl-fix/); expect(src).toMatch(/setInterval\(\(\) => \{ if \(!C\.dragging/);
  });
  const boot = async (route = 'feed') => {
    const r = render(<OwlCompanion route={route} navigate={vi.fn()} />);
    await waitFor(() => expect(r.container.querySelector('.owl-dock').dataset.away).toBe('0'), { timeout: 4000 });
    return r;
  };
  const notify = (text, kind = 'message') => act(async () => { window.dispatchEvent(new CustomEvent('chex:owl-notify', { detail: { text, kind } })); });
  it('shows a glass bubble for a notification and dismisses with Escape', async () => {
    const { container } = await boot();
    await notify('Message from amy');
    expect(container.querySelector('.owl-bubble').textContent).toContain('Message from amy');
    await act(async () => { fireEvent.keyDown(window, { key: 'Escape' }); await new Promise((r) => setTimeout(r, 300)); });
    expect(container.querySelector('.owl-bubble')).toBeNull();
  });
  it('never nags: a burst is held, then delivered as ONE merged bubble after the cooldown', async () => {
    const { container } = await boot();
    vi.useFakeTimers();
    await notify('Message from amy'); await notify('Message from bob'); await notify('Message from carl');
    expect(container.querySelector('.owl-bubble').textContent).toContain('amy');           // first is shown at onceâ€¦
    expect(container.querySelector('.owl-bubble').textContent).not.toContain('carl');      // â€¦the rest wait
    await act(async () => { vi.advanceTimersByTime(8300); });
    const b = container.querySelector('.owl-bubble');
    expect(b.textContent).toContain('carl'); expect(container.querySelector('.owl-b-more').textContent).toContain('+1');
  });
  it('holds notifications while the person is typing, then delivers them', async () => {
    const { container } = await boot();
    const input = document.createElement('input'); document.body.appendChild(input); input.focus();
    await act(async () => { fireEvent.keyDown(window, { key: 'a' }); });
    vi.useFakeTimers();
    await notify('Message from dev');
    expect(container.querySelector('.owl-bubble')).toBeNull();
    await act(async () => { vi.advanceTimersByTime(7000); });
    expect(container.querySelector('.owl-bubble').textContent).toContain('dev'); input.remove();
  });
  it('privacy: "hide details" shows a generic bubble but still lets the person ask for an explanation', async () => {
    store.setOwlSettings({ hideDetails: true });
    const { container } = await boot();
    await notify('Message from my secret friend');
    const b = container.querySelector('.owl-bubble');
    expect(b.textContent).toContain('New notification'); expect(b.textContent).not.toContain('secret'); expect(b.textContent).toContain('Explain');
  });
  it('speech / mic / AI events drive the owl state (fallback uses the same state machine)', async () => {
    const { container } = render(<OwlCompanion route="feed" />);
    const dock = () => container.querySelector('.owl-dock');
    await waitFor(() => expect(dock().dataset.away).toBe('0'), { timeout: 4000 });
    const fire = (n, d) => act(async () => { window.dispatchEvent(new CustomEvent(n, { detail: d })); });
    await fire('chex:mic', { on: true }); expect(dock().dataset.state).toBe('listen');
    await fire('chex:mic', { on: false });
    await fire('chex:ai-state', { phase: 'thinking' }); expect(dock().dataset.state).toBe('think');
    await fire('chex:ai-state', { phase: 'answering' }); expect(dock().dataset.state).toBe('explain');
    await fire('chex:speech', { phase: 'start' }); expect(dock().dataset.state).toBe('explain');
    await fire('chex:ai-state', { phase: 'idle' });
    await fire('chex:speech', { phase: 'end' }); await act(async () => { await new Promise((r) => setTimeout(r, 400)); }); expect(dock().dataset.state).toBe('idle');
  });
  it('tap = listen (no panel), double-tap sends it away, long-pressing Home brings it back', async () => {
    const home = document.createElement('button'); home.setAttribute('data-owl-home', ''); document.body.appendChild(home);
    const { container, rerender } = render(<OwlCompanion route="feed" />);
    await waitFor(() => expect(container.querySelector('.owl-dock').dataset.away).toBe('0'), { timeout: 4000 });
    const hit = container.querySelector('.owl-hit');
    const tap = async () => act(async () => { fireEvent.pointerDown(hit, { button: 0, clientX: 10, clientY: 10, pointerId: 1 }); fireEvent.pointerUp(hit, { pointerId: 1 }); });
    await tap(); expect(container.querySelector('.owl-panel')).toBeNull();
    await waitFor(() => expect(container.querySelector('.owl-bubble')?.textContent).toMatch(/voice input|listening/i));   // no SpeechRecognition in jsdom -> says so
    await tap(); await tap();
    await waitFor(() => expect(container.querySelector('.owl-dock').dataset.away).toBe('1'), { timeout: 6000 });
    await act(async () => { fireEvent.pointerDown(home, { button: 0, clientX: 5, clientY: 5, pointerId: 2 }); await new Promise((r) => setTimeout(r, 600)); fireEvent.pointerUp(home, { pointerId: 2 }); });
    await waitFor(() => expect(container.querySelector('.owl-dock').dataset.away).toBe('0'), { timeout: 4000 });
    home.remove();
    rerender(<OwlCompanion route="snap" />); expect(container.querySelector('.owl-dock').hidden).toBe(true);
  }, 10000);
  it('a pet that was sent away stays away after a reload, until the logo / Home is long-pressed', async () => {
    const logo = document.createElement('button'); logo.setAttribute('data-owl-home', ''); document.body.appendChild(logo);
    const first = render(<OwlCompanion route="feed" />);
    await waitFor(() => expect(first.container.querySelector('.owl-dock').dataset.away).toBe('0'), { timeout: 4000 });
    const hit = first.container.querySelector('.owl-hit');
    const tap = async () => act(async () => { fireEvent.pointerDown(hit, { button: 0, clientX: 10, clientY: 10, pointerId: 1 }); fireEvent.pointerUp(hit, { pointerId: 1 }); });
    await tap(); await tap();
    await waitFor(() => expect(first.container.querySelector('.owl-dock').dataset.away).toBe('1'), { timeout: 6000 });
    expect(store.owlDismissed()).toBe(true);
    first.unmount();
    const second = render(<OwlCompanion route="feed" />);          // "reload"
    await new Promise((r) => setTimeout(r, 1500));
    expect(second.container.querySelector('.owl-dock').dataset.away).toBe('1');   // still away
    await act(async () => { fireEvent.pointerDown(logo, { button: 0, clientX: 5, clientY: 5, pointerId: 2 }); await new Promise((r) => setTimeout(r, 600)); fireEvent.pointerUp(logo, { pointerId: 2 }); });
    await waitFor(() => expect(second.container.querySelector('.owl-dock').dataset.away).toBe('0'), { timeout: 4000 });
    expect(store.owlDismissed()).toBe(false);
    logo.remove();
  }, 10000);
  it('a 2D pet never shares its box with the empty WebGL canvas (it pushed the drawing below the bottom bar)', async () => {
    const { container } = render(<OwlCompanion route="feed" />);
    await waitFor(() => expect(container.querySelector('.owl-dock').dataset.away).toBe('0'), { timeout: 4000 });
    expect(container.querySelector('.owl-dock').dataset.mode).toMatch(/sprite|fallback/);
    expect(container.querySelector('.owl-stage canvas')).toBeNull();
    expect(container.querySelector('.owl-stage svg')).not.toBeNull();
  });
});
