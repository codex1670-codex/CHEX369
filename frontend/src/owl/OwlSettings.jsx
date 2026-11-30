import { useSyncExternalStore, useState } from 'react';
import { getOwlSettings, setOwlSettings, resetOwlSettings, subscribeOwl, DEFAULTS, lookFor, setLook, resetLook, getBond, subscribeBond } from './owlStore.js';
import { OUTFITS, ACCESSORIES, SWATCHES, MAX_ACCESSORIES, COATS, BOND_STEPS, bondLevel, unlocked } from '../pets/petWardrobeData.js';
import { OWLS, SPECIES, STAGES } from './owlCatalog.js';
import CompanionSprite from './CompanionSprite.jsx';
import { owlSay } from './owlBus.js';
import { readEnv, resolveTier } from './owlQuality.js';
import { sttSupported, ttsSupported, voiceStatus } from './owlVoice.js';

// Settings → Smart features → CHEX Owl. Pure settings UI (no three.js): the owl itself is previewed live in the corner.
const QUALITY = [
  ['auto', 'Auto', 'Matches your device and battery saver'],
  ['eco', 'Eco', 'Smallest, lowest frame rate, easiest on battery'],
  ['normal', 'Normal', 'Smooth and sharp, a good balance'],
  ['ultra', 'Ultra', 'Highest detail, 60 fps, glass blur'],
];
const RENDER = [['auto', 'Auto', '3D when your device can handle it, light 2D otherwise'], ['3d', '3D', 'Always the real 3D pet'], ['2d', '2D (lightest)', 'Flat sprite, least battery']];
const Swatches = ({ value, onPick, label }) => (
  <div role="radiogroup" aria-label={label} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
    {SWATCHES.map((c) => <button key={c} type="button" role="radio" aria-checked={value === c} aria-label={c} onClick={() => onPick(c)} style={{ width: 28, height: 28, borderRadius: 14, background: c, border: value === c ? '3px solid var(--text-hi, #fff)' : '2px solid rgba(255,255,255,.35)', padding: 0 }} />)}
  </div>
);
const sw = (on, label, onClick) => (
  <button type="button" role="switch" aria-checked={on} className={`btn-ghost${on ? ' sel' : ''}`} style={{ width: 'auto', padding: '9px 16px' }} onClick={onClick}>{on ? '✓ ' : ''}{label}</button>
);
const H = ({ children }) => <div style={{ fontSize: 13.5, fontWeight: 700, margin: '14px 0 8px' }}>{children}</div>;
const Row = ({ children }) => <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>{children}</div>;

export default function OwlSettings() {
  const s = useSyncExternalStore(subscribeOwl, getOwlSettings, getOwlSettings);
  const [hud, setHud] = useState(() => { try { return localStorage.getItem('chex.owl.hud') === '1'; } catch { return false; } });
  const env = readEnv(); const auto = resolveTier('auto', null, env);
  const set = (p) => setOwlSettings(p);
  const bond = useSyncExternalStore(subscribeBond, getBond, getBond); const lvl = bondLevel(bond);
  const [tab, setTab] = useState(() => OWLS.find((o) => o.id === s.owl)?.stage || 'adult');
  const toggleHud = () => { const v = !hud; setHud(v); try { localStorage.setItem('chex.owl.hud', v ? '1' : '0'); } catch { /* ignore */ } };
  return (
    <div className="glass-card" style={{ padding: 20, marginBottom: 20 }}>
      <h3 style={{ margin: '0 0 4px', fontFamily: 'var(--font-display)', fontSize: 16 }}>🦉 CHEX Companion</h3>
      <p style={{ fontSize: 12.5, color: 'var(--text-mid)', margin: '0 0 12px' }}>
        A companion (owl, cat or fox) that delivers your notifications, listens, talks and explains things in English or Tamil. Tap your companion any time to ask something; double-tap and it jumps and flies; press and hold to drag it where you like. Owls fly in; cats and foxes run in.
        It is easy on your battery: it sleeps when you are not using it, and it never listens unless you tap the mic.
      </p>
      <Row>
        {sw(s.enabled, 'Owl on', () => set({ enabled: !s.enabled }))}
        {sw(s.notify, 'Owl delivers notifications', () => set({ notify: !s.notify }))}
        {sw(s.bubbles, 'Speech bubbles', () => set({ bubbles: !s.bubbles }))}
        {sw(s.hideDetails, 'Hide details in bubbles', () => set({ hideDetails: !s.hideDetails }))}
      </Row>

      <H>Choose your companion</H>
      <div role="tablist" aria-label="Collections" style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
        {STAGES.slice().reverse().map((st) => (
          <button key={st} type="button" role="tab" aria-selected={tab === st} className={`btn-ghost${tab === st ? ' sel' : ''}`} style={{ width: 'auto', flex: 1, padding: '9px 8px' }} onClick={() => setTab(st)}>
            {{ adult: '🧑‍🦳 Adults', teen: '🧑 Teens', kid: '🧒 Kids' }[st]}
          </button>
        ))}
      </div>
      <div role="radiogroup" aria-label={`${tab} companions`} style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 10 }}>
        {SPECIES.map((sp) => OWLS.filter((o) => o.species === sp && o.stage === tab).map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={s.owl === o.id} className={`btn-ghost${s.owl === o.id ? ' sel' : ''}`} onClick={() => { set({ owl: o.id, enabled: true }); }}
            style={{ padding: 8, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, borderRadius: 16, height: 'auto', width: 'auto', background: s.owl === o.id ? `linear-gradient(160deg, ${o.ui.a}33, ${o.ui.b}33)` : undefined }}>
            <div style={{ width: 88, height: 92 }}><CompanionSprite id={o.id} /></div>
            <b style={{ fontSize: 13 }}>{o.name}</b><span style={{ fontSize: 11, opacity: .75, textAlign: 'center' }}>{o.tagline}</span>
            <span style={{ fontSize: 10.5, opacity: .7 }}>{{ owl: '🦉 flies', cat: '🐱 runs', fox: '🦊 runs' }[sp]}</span>
          </button>
        )))}
      </div>
      <p style={{ fontSize: 12, color: 'var(--text-mid)', margin: '8px 0 0' }}>{OWLS.find((o) => o.id === s.owl)?.personality}</p>

      <H>Look: 3D or 2D</H>
      <div role="radiogroup" aria-label="Companion rendering" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 8 }}>
        {RENDER.map(([id, name, d]) => (
          <button key={id} type="button" role="radio" aria-checked={s.render === id} className={`btn-ghost${s.render === id ? ' sel' : ''}`} style={{ width: 'auto', padding: '9px 12px', textAlign: 'left', height: 'auto' }} onClick={() => set({ render: id })}>
            <b style={{ display: 'block', fontSize: 13 }}>{name}</b><span style={{ fontSize: 11, opacity: .75 }}>{d}</span>
          </button>
        ))}
      </div>

      <H>Style, colour &amp; accessories (3D)</H>
      {(() => {
        const look = lookFor(s.owl, s); const pick = (patch) => setLook(s.owl, patch);
        const nextAt = BOND_STEPS[lvl + 1]; const lockLabel = (it) => (unlocked(it, bond) ? '' : ` 🔒 Lv ${it.level}`);
        const toggleAcc = (id) => pick({ acc: look.acc.includes(id) ? look.acc.filter((a) => a !== id) : [...look.acc, id].slice(-MAX_ACCESSORIES) });
        return (
          <>
            <p style={{ fontSize: 12.5, margin: '0 0 8px' }}>💞 Bond level <b>{lvl}</b>{nextAt ? ` · ${bond}/${nextAt} to level ${lvl + 1}` : ' · max'}. Tap, chat and play with your pet to unlock more.</p>
            <div style={{ fontSize: 12, fontWeight: 700, opacity: .8, margin: '4px 0 6px' }}>Fur / feather colour</div>
            <Row>{COATS.map((c) => <button key={c.id} type="button" disabled={!unlocked(c, bond)} className={`btn-ghost${look.coat === c.id ? ' sel' : ''}`} style={{ width: 'auto', padding: '7px 11px', opacity: unlocked(c, bond) ? 1 : 0.5 }} aria-pressed={look.coat === c.id} onClick={() => pick({ coat: c.id })}><span style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 6, background: c.sw, marginRight: 6, verticalAlign: -1 }} />{c.label}{lockLabel(c)}</button>)}</Row>
            <div style={{ fontSize: 12, fontWeight: 700, opacity: .8, margin: '12px 0 6px' }}>Outfit</div>
            <Row>{OUTFITS.map((o) => <button key={o.id} type="button" disabled={!unlocked(o, bond)} className={`btn-ghost${look.outfit === o.id ? ' sel' : ''}`} style={{ width: 'auto', padding: '8px 12px', opacity: unlocked(o, bond) ? 1 : 0.5 }} aria-pressed={look.outfit === o.id} onClick={() => pick({ outfit: o.id })}>{o.icon} {o.label}{lockLabel(o)}</button>)}</Row>
            <Swatches value={look.color} onPick={(color) => pick({ color })} label="Outfit colour" />
            <div style={{ fontSize: 12, fontWeight: 700, opacity: .8, margin: '12px 0 2px' }}>Accessories (up to {MAX_ACCESSORIES})</div>
            <Row>{ACCESSORIES.map((a) => <button key={a.id} type="button" disabled={!unlocked(a, bond) && !look.acc.includes(a.id)} className={`btn-ghost${look.acc.includes(a.id) ? ' sel' : ''}`} style={{ width: 'auto', padding: '8px 12px', opacity: unlocked(a, bond) ? 1 : 0.5 }} aria-pressed={look.acc.includes(a.id)} onClick={() => toggleAcc(a.id)}>{a.icon} {a.label}{lockLabel(a)}</button>)}</Row>
            <Swatches value={look.acColor} onPick={(acColor) => pick({ acColor })} label="Accessory colour" />
            <Row><button type="button" className="btn-ghost" style={{ marginTop: 10 }} onClick={() => resetLook(s.owl)}>Reset this look</button></Row>
            <p style={{ fontSize: 12, color: 'var(--text-mid)', margin: '8px 0 0' }}>Outfits and accessories show on the 3D pet. In 2D mode your companion keeps its classic look.</p>
          </>
        );
      })()}

      <H>Where your companion sits</H>
      <Row>
        {[['left', '⬅️ Left corner'], ['right', 'Right corner ➡️']].map(([id, label]) => (
          <button key={id} type="button" className={`btn-ghost${s.side === id ? ' sel' : ''}`} style={{ width: 'auto', padding: '9px 16px' }} aria-pressed={s.side === id} onClick={() => set({ side: id })}>{label}</button>
        ))}
        <button type="button" className="btn-ghost" style={{ width: 'auto', padding: '9px 16px' }} onClick={() => set({ side: DEFAULTS.side, lift: 0 })}>Reset position</button>
      </Row>
      <Row>
        {[['perch', '🪺 Always perched'], ['visit', '🕊️ Only visits when needed']].map(([id, label]) => (
          <button key={id} type="button" className={`btn-ghost${s.presence === id ? ' sel' : ''}`} style={{ width: 'auto', padding: '9px 16px', marginTop: 10 }} aria-pressed={s.presence === id} onClick={() => set({ presence: id })}>{label}</button>
        ))}
      </Row>

      <H>Quality &amp; battery</H>
      <div role="radiogroup" aria-label="Owl quality" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 8 }}>
        {QUALITY.map(([id, name, d]) => (
          <button key={id} type="button" role="radio" aria-checked={s.quality === id} className={`btn-ghost${s.quality === id ? ' sel' : ''}`} style={{ width: 'auto', padding: '9px 12px', textAlign: 'left', height: 'auto' }} onClick={() => set({ quality: id })}>
            <b style={{ display: 'block', fontSize: 13 }}>{name}{id === 'auto' ? ` (now: ${auto.id})` : ''}</b><span style={{ fontSize: 11, opacity: .75 }}>{d}</span>
          </button>
        ))}
      </div>
      <p style={{ fontSize: 12, color: 'var(--text-mid)', margin: '8px 0 0' }}>
        {env.reduced ? 'Your device asks for reduced motion, so the owl will not fly or run; it fades in and keeps still poses. ' : ''}
        The 3D pet loads only when it is on screen, draws one pet at a time, rests while you scroll, type or switch tabs, and drops to a lower quality on its own if your device struggles.
      </p>

      <H>Motion, voice &amp; language</H>
      <Row>
        {sw(s.flights, 'Fly / run in and out', () => set({ flights: !s.flights }))}
        {sw(s.voice, 'Speak replies aloud', () => set({ voice: !s.voice }))}
      </Row>
      <Row>
        {[['auto', 'Auto language'], ['en', 'English'], ['ta', 'தமிழ் (Tamil)']].map(([id, label]) => (
          <button key={id} type="button" className={`btn-ghost${s.lang === id ? ' sel' : ''}`} style={{ width: 'auto', padding: '9px 16px', marginTop: 10 }} aria-pressed={s.lang === id} onClick={() => set({ lang: id })}>{label}</button>
        ))}
      </Row>
      <p style={{ fontSize: 12, color: 'var(--text-mid)', margin: '8px 0 0' }}>
        Voice input: {sttSupported() ? 'available' : 'not supported by this browser (type instead)'} · Voice output: {ttsSupported() ? 'available' : 'not available'} · Tamil voice: {voiceStatus('ta') === 'ok' ? 'installed' : 'not installed on this device (text only)'}.
        The microphone is only used when you tap the mic in the owl's chat.
      </p>

      <Row>
        <button type="button" className="btn-primary" style={{ width: 'auto', padding: '9px 18px', marginTop: 14 }} onClick={() => owlSay({ text: s.lang === 'ta' ? 'வணக்கம்! நான் உங்கள் ஆந்தை.' : 'Hi! I am your CHEX owl. Tap me any time.', emotion: 'happy', speak: true })}>▶ Say hi</button>
        <button type="button" className="btn-ghost" style={{ marginTop: 14 }} onClick={() => window.dispatchEvent(new Event('chex:owl-goodbye'))}>👋 Send away</button>
        <button type="button" className="btn-ghost" style={{ marginTop: 14 }} onClick={() => resetOwlSettings()}>Reset owl</button>
        <button type="button" className="btn-ghost" style={{ marginTop: 14 }} aria-pressed={hud} onClick={toggleHud}>{hud ? '✓ ' : ''}Performance read-out (reload)</button>
      </Row>
    </div>
  );
}
