import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { getOwlSettings, setOwlSettings, subscribeOwl, lookFor, setLook, resetLook, getBond, addBond, subscribeBond, setOwlDismissed } from '../owl/owlStore.js';
import { OWLS, STAGES, PET_VERSION } from '../owl/owlCatalog.js';
import { OUTFITS, ACCESSORIES, COATS, SWATCHES, MAX_ACCESSORIES, BOND_STEPS, bondLevel, unlocked } from '../pets/petWardrobeData.js';
import PetStage3D from '../pets/PetStage3D.jsx';
import '../pets/pets.css';

const toast = (text) => window.dispatchEvent(new CustomEvent('chex:toast', { detail: { text } }));
// Pre-rendered thumbnails of the real 3D models (scripts/pets/render-cards.py). Lazy, tiny, and they cost the GPU nothing.
const thumb = (id) => `/pets/cards/${id}.webp?v=${PET_VERSION}`;
const SPECIES_ORDER = ['fox', 'cat', 'owl'];
const TABS = [
  { id: 'adult', label: 'Adults', line: 'A calm, smart & supportive companion' },
  { id: 'teen', label: 'Teens', line: 'A stylish, curious & creative companion' },
  { id: 'kid', label: 'Kids', line: 'A sweet, playful & cheerful companion' },
];
const SIGNOFF = { fox: 'Let’s explore together!', cat: 'Let’s relax together!', owl: 'Let’s learn together!' };
const EMOTIONS = [
  { id: 'happy', label: 'Happy', icon: '😊', say: 'I’m so happy you’re here!' },
  { id: 'excited', label: 'Excited', icon: '🤩', say: 'This is going to be amazing!' },
  { id: 'surprised', label: 'Surprised', icon: '😲', say: 'Oh! I did not see that coming!' },
  { id: 'curious', label: 'Curious', icon: '🧐', say: 'Hmm, tell me more…' },
  { id: 'think', label: 'Thinking', icon: '🤔', say: 'Let me think about that…' },
  { id: 'sad', label: 'Sad', icon: '🥺', say: 'Stay with me a little?' },
  { id: 'sleep', label: 'Sleepy', icon: '😴', say: 'Zzz… five more minutes…' },
  { id: 'wave', label: 'Wave', icon: '👋', say: 'Hi hi! Over here!' },
  { id: 'celebrate', label: 'Celebrate', icon: '🎉', say: 'We did it! Party time!' },
];

const Ico = ({ n }) => {
  const P = {
    outfits: <path d="M8 4l-5 3 2 4 3-1v10h8V10l3 1 2-4-5-3a4 4 0 0 1-8 0z" />,
    accessories: <><path d="M5 16c0-5 3-9 7-9s7 4 7 9" /><path d="M3 16h18v2.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z" /></>,
    emotions: <><circle cx="12" cy="12" r="9" /><path d="M8 14.2c1 1.6 2.4 2.4 4 2.4s3-.8 4-2.4" /><circle cx="9" cy="9.7" r=".9" fill="currentColor" /><circle cx="15" cy="9.7" r=".9" fill="currentColor" /></>,
    rewards: <><rect x="3.5" y="9" width="17" height="4" rx="1" /><path d="M5 13v7h14v-7M12 9v11" /><path d="M12 9c-2.6 0-4.5-1-4.5-2.7S9.3 4 12 9zM12 9c2.6 0 4.5-1 4.5-2.7S14.7 4 12 9z" /></>,
    paw: <><ellipse cx="12" cy="16" rx="4.6" ry="3.7" /><circle cx="6" cy="11" r="1.9" /><circle cx="9.6" cy="6.8" r="1.9" /><circle cx="14.4" cy="6.8" r="1.9" /><circle cx="18" cy="11" r="1.9" /></>,
    crown: <path d="M4 18l-1-10 5 4 4-7 4 7 5-4-1 10z" />,
    gear: <><circle cx="12" cy="12" r="3.2" /><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1" /></>,
    close: <path d="M6 6l12 12M18 6L6 18" />,
    back: <path d="M14.5 5.5L8 12l6.5 6.5" />,
    next: <path d="M9.5 5.5L16 12l-6.5 6.5" />,
    lock: <><rect x="5.5" y="10.5" width="13" height="9.5" rx="2.5" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" /></>,
    check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  }[n];
  return <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P}</svg>;
};

function PetCard({ pet, active, previewing, onPreview, onSelect, compact }) {
  return (
    <div className={`pets-card${previewing ? ' is-preview' : ''}${active ? ' is-active' : ''}${compact ? ' compact' : ''}`}>
      <button type="button" className="pets-card-hit" onClick={onPreview} aria-label={`Preview ${pet.name}`} aria-pressed={previewing}>
        <span className="pets-card-art"><img src={thumb(pet.id)} alt="" loading="lazy" decoding="async" draggable="false" /></span>
        <span className="pets-card-name"><b>{pet.name}</b></span>
        <span className="pets-card-tag">{pet.tagline}</span>
      </button>
      <button type="button" className={`pets-btn pets-btn-sm${active ? ' on' : ''}`} onClick={onSelect} aria-label={active ? `${pet.name} is your companion` : `Select ${pet.name}`}>
        {active ? <><Ico n="check" /> Selected</> : 'Select'}
      </button>
    </div>
  );
}

const Swatch = ({ value, onPick, label }) => (
  <div className="pets-swatches" role="radiogroup" aria-label={label}>
    {SWATCHES.map((c) => <button key={c} type="button" role="radio" aria-checked={value === c} aria-label={c} className={value === c ? 'on' : ''} style={{ background: c }} onClick={() => onPick(c)} />)}
  </div>
);

export default function Pets({ onBack, onOpenSettings }) {
  const s = useSyncExternalStore(subscribeOwl, getOwlSettings, getOwlSettings);
  const bond = useSyncExternalStore(subscribeBond, getBond, getBond);
  const lvl = bondLevel(bond);
  const active = OWLS.find((o) => o.id === s.owl) || OWLS[2];
  const [tab, setTab] = useState(active.stage);
  const [heroId, setHeroId] = useState(active.id);
  const [view, setView] = useState('pick');          // pick | mypets | outfits | accessories | emotions | rewards
  const [emo, setEmo] = useState(null);
  const [bubble, setBubble] = useState(null);       // custom line from an emotion
  const rootRef = useRef(null), emoTimer = useRef(0);
  const hero = OWLS.find((o) => o.id === heroId) || active;
  const heroLook = useMemo(() => lookFor(hero.id, s), [hero.id, s]);   // the real wardrobe, drawn by the 3D engine
  const tabInfo = TABS.find((t) => t.id === tab);
  const roster = useMemo(() => SPECIES_ORDER.map((sp) => OWLS.find((o) => o.species === sp && o.stage === tab)), [tab]);

  useEffect(() => { rootRef.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') (view === 'pick' ? onBack?.() : setView('pick')); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, onBack]);
  useEffect(() => () => clearTimeout(emoTimer.current), []);
  useEffect(() => {   // tab hidden: pause the few CSS animations too
    const f = () => rootRef.current?.classList.toggle('paused', document.hidden);
    document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f);
  }, []);

  const preview = (id) => { setHeroId(id); setBubble(null); setEmo(null); };
  const choose = (id, quiet) => {
    const p = OWLS.find((o) => o.id === id); if (!p) return;
    setOwlSettings({ owl: id, enabled: true }); setOwlDismissed(false); setHeroId(id);
    if (!quiet) toast(`${p.species === 'owl' ? '🦉' : p.species === 'cat' ? '🐱' : '🦊'} ${p.name} is now your companion!`);
  };
  const pickTab = (id) => { setTab(id); const first = OWLS.find((o) => o.species === 'fox' && o.stage === id); if (first) preview(first.id); };
  const open = (v) => setView((cur) => (cur === v ? 'pick' : v));
  const confirm = () => { if (hero.id !== s.owl) choose(hero.id, true); toast(`💜 ${hero.name} is ready! Tap them any time to chat.`); onBack?.(); };

  const react = (e) => {
    setEmo(e.id); setBubble(e.say); clearTimeout(emoTimer.current);
    if (e.id !== 'sleep') emoTimer.current = setTimeout(() => { setEmo(null); setBubble(null); }, 4200);
  };
  const play = () => {
    const before = getBond(); const after = addBond(1);
    if (after > before) { react(EMOTIONS[0]); toast(`💞 Bond +1 with ${hero.name}`); } else toast('Give them a few seconds, then play again 💜');
  };

  const editLook = heroLook;
  const pickLook = (patch) => setLook(hero.id, patch);   // each pet keeps its own wardrobe
  const toggleAcc = (id) => pickLook({ acc: editLook.acc.includes(id) ? editLook.acc.filter((a) => a !== id) : [...editLook.acc, id].slice(-MAX_ACCESSORIES) });
  const lockTag = (it) => (unlocked(it, bond) ? null : <span className="pets-lock"><Ico n="lock" /> Lv {it.level}</span>);
  const nextAt = BOND_STEPS[lvl + 1];
  const pct = nextAt ? Math.min(100, Math.round(((bond - BOND_STEPS[lvl]) / (nextAt - BOND_STEPS[lvl])) * 100)) : 100;
  const unlockList = useMemo(() => {
    const items = [...OUTFITS.map((i) => ({ ...i, kind: 'Outfit' })), ...ACCESSORIES.map((i) => ({ ...i, kind: 'Accessory' })), ...COATS.map((i) => ({ ...i, kind: 'Coat', icon: '🎨' }))].filter((i) => i.level);
    return [1, 2, 3, 4, 5].map((l) => ({ l, pts: BOND_STEPS[l], items: items.filter((i) => i.level === l) }));
  }, []);

  const RAIL = [['outfits', 'Outfits'], ['accessories', 'Accessories'], ['emotions', 'Emotions'], ['rewards', 'Rewards']];
  const speechName = bubble ? null : hero.name;

  const ui = (
    <div className="pets-root" ref={rootRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="CHEX Pets">
      <picture>
        <source media="(max-width: 720px)" srcSet={`/pets/bg/pets-world-m.webp?v=${PET_VERSION}`} />
        <img className="pets-world" src={`/pets/bg/pets-world.webp?v=${PET_VERSION}`} alt="" decoding="async" fetchpriority="high" draggable="false" />
      </picture>

      <header className="pets-top">
        <div className="pets-brand">
          <span className="pets-brand-paw"><Ico n="paw" /></span>
          <div>
            <h1><span className="pets-brand-chex">CHEX</span> <i>Pets</i> <span className="pets-heart" aria-hidden="true">♡</span></h1>
            <p>Your Perfect Companion <span aria-hidden="true">♡</span></p>
          </div>
        </div>
        <nav className="pets-glass pets-topbar" aria-label="Pets menu">
          <button type="button" className={`pets-top-btn${view === 'mypets' ? ' on' : ''}`} onClick={() => open('mypets')}><span className="pets-orb gold"><Ico n="crown" /></span>My Pets</button>
          <button type="button" className="pets-top-btn" onClick={() => onOpenSettings?.()}><span className="pets-orb plain"><Ico n="gear" /></span>Settings</button>
          <button type="button" className="pets-orb close" onClick={onBack} aria-label="Close CHEX Pets"><Ico n="close" /></button>
        </nav>
      </header>

      <main className="pets-main">
        {/* ------- left: the stage ------- */}
        <section className="pets-stage" aria-label={`${hero.name} preview`}>
          <div className={`pets-bubble pets-glass${bubble ? ' say' : ''}`} role="status" aria-live="polite">
            {bubble ? <span className="pets-bubble-line">{bubble}</span> : <><b>Hey there! <span aria-hidden="true">💜</span><br />I’m {speechName}!</b><span>{SIGNOFF[hero.species]} <span aria-hidden="true" className="pets-pink">♡</span></span></>}
          </div>
          <div className="pets-spot">
          <img className="pets-podium" src={`/pets/bg/podium.webp?v=${PET_VERSION}`} alt="" decoding="async" draggable="false" />
            <button type="button" className="pets-hero" onClick={() => react(EMOTIONS[7])} aria-label={`Say hi to ${hero.name}`}>
              <PetStage3D id={hero.id} look={heroLook} state={emo || 'idle'} quality={s.quality} thumb={thumb(hero.id)} alt={hero.name} />
            </button>
          </div>
          <button type="button" className="pets-dock pets-glass" onClick={() => preview(active.id)} aria-label={`Your companion: ${active.name}`}>
            <span className="pets-dock-art"><img src={thumb(active.id)} alt="" decoding="async" draggable="false" /><span className="pets-dock-heart" aria-hidden="true">♥</span></span>
            <span className="pets-dock-txt"><small>Your companion</small><b>{active.name}</b></span>
          </button>
        </section>

        {/* ------- centre: the glass panel ------- */}
        <section className="pets-panel pets-glass" aria-live="polite">
          {view === 'pick' && (
            <>
              <div className="pets-tabs" role="tablist" aria-label="Pet collections">
                {TABS.map((t) => (
                  <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`pets-tab${tab === t.id ? ' on' : ''}`} onClick={() => pickTab(t.id)}>
                    <span className="pets-tab-ico" aria-hidden="true">{{ adult: '🧑', teen: '⭐', kid: '😊' }[t.id]}</span>{t.label}
                  </button>
                ))}
              </div>
              <p className="pets-sub"><span /> {tabInfo.line} <span /></p>
              <div className="pets-cards">
                {roster.map((p) => <PetCard key={p.id} pet={p} active={s.owl === p.id} previewing={hero.id === p.id} onPreview={() => preview(p.id)} onSelect={() => choose(p.id)} />)}
              </div>
            </>
          )}

          {view !== 'pick' && (
            <div className="pets-sheet">
              <div className="pets-sheet-head">
                <button type="button" className="pets-back" onClick={() => setView('pick')} aria-label="Back to pets"><Ico n="back" /></button>
                <h2>{{ mypets: 'My Pets', outfits: 'Outfits', accessories: 'Accessories', emotions: 'Emotions', rewards: 'Rewards' }[view]}</h2>
                {view !== 'mypets' && view !== 'rewards' && <span className="pets-sheet-for">for {hero.name}</span>}
              </div>

              {view === 'mypets' && (
                <div className="pets-scroll">
                  {STAGES.slice().reverse().map((st) => (
                    <div key={st} className="pets-group">
                      <h3>{TABS.find((t) => t.id === st).label}</h3>
                      <div className="pets-cards">
                        {SPECIES_ORDER.map((sp) => OWLS.find((o) => o.species === sp && o.stage === st)).map((p) => <PetCard key={p.id} compact pet={p} active={s.owl === p.id} previewing={hero.id === p.id} onPreview={() => { setTab(p.stage); preview(p.id); }} onSelect={() => choose(p.id)} />)}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {view === 'outfits' && (
                <div className="pets-scroll">
                  <div className="pets-grid">
                    {OUTFITS.map((o) => (
                      <button key={o.id} type="button" disabled={!unlocked(o, bond)} className={`pets-tile${editLook.outfit === o.id ? ' on' : ''}`} aria-pressed={editLook.outfit === o.id} onClick={() => pickLook({ outfit: o.id })}>
                        <span className="pets-tile-ico">{o.icon}</span><b>{o.label}</b>{lockTag(o)}
                      </button>
                    ))}
                  </div>
                  <h3>Outfit colour</h3><Swatch value={editLook.color} onPick={(color) => pickLook({ color })} label="Outfit colour" />
                  <h3>Fur / feather colour</h3>
                  <div className="pets-chips">{COATS.map((c) => <button key={c.id} type="button" disabled={!unlocked(c, bond)} className={`pets-chip${editLook.coat === c.id ? ' on' : ''}`} aria-pressed={editLook.coat === c.id} onClick={() => pickLook({ coat: c.id })}><i style={{ background: c.sw }} />{c.label}{lockTag(c)}</button>)}</div>
                </div>
              )}

              {view === 'accessories' && (
                <div className="pets-scroll">
                  <p className="pets-note">Wear up to {MAX_ACCESSORIES} · {editLook.acc.length}/{MAX_ACCESSORIES} on</p>
                  <div className="pets-grid">
                    {ACCESSORIES.map((a) => {
                      const on = editLook.acc.includes(a.id);
                      return (
                        <button key={a.id} type="button" disabled={!unlocked(a, bond) && !on} className={`pets-tile${on ? ' on' : ''}`} aria-pressed={on} onClick={() => toggleAcc(a.id)}>
                          <span className="pets-tile-ico">{a.icon}</span><b>{a.label}</b>{lockTag(a)}
                        </button>
                      );
                    })}
                  </div>
                  <h3>Accessory colour</h3><Swatch value={editLook.acColor} onPick={(acColor) => pickLook({ acColor })} label="Accessory colour" />
                </div>
              )}

              {view === 'emotions' && (
                <div className="pets-scroll">
                  <div className="pets-grid">
                    {EMOTIONS.map((e) => <button key={e.id} type="button" className={`pets-tile${emo === e.id ? ' on' : ''}`} aria-pressed={emo === e.id} onClick={() => react(e)}><span className="pets-tile-ico">{e.icon}</span><b>{e.label}</b></button>)}
                  </div>
                  <p className="pets-note">Tap a feeling and {hero.name} acts it out. Tap the pet to say hi!</p>
                </div>
              )}

              {view === 'rewards' && (
                <div className="pets-scroll">
                  <div className="pets-bond">
                    <div className="pets-bond-top"><span>💞 Bond level</span><b>{lvl}</b></div>
                    <div className="pets-meter" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Progress to next bond level"><i style={{ width: `${pct}%` }} /></div>
                    <small>{nextAt ? `${bond} / ${nextAt} to level ${lvl + 1}` : 'Max level reached'}</small>
                    <button type="button" className="pets-btn pets-btn-sm" onClick={play}>🎾 Play with {hero.name}</button>
                  </div>
                  <div className="pets-unlocks">
                    {unlockList.map((u) => (
                      <div key={u.l} className={`pets-unlock${lvl >= u.l ? ' got' : ''}`}>
                        <div className="pets-unlock-lv"><b>Lv {u.l}</b><small>{u.pts} pts</small></div>
                        <div className="pets-unlock-items">{u.items.map((i) => <span key={i.id}>{i.icon} {i.label}</span>)}</div>
                        <span className="pets-unlock-state">{lvl >= u.l ? <Ico n="check" /> : <Ico n="lock" />}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(view === 'outfits' || view === 'accessories') && (
                <div className="pets-sheet-foot">
                  <span className="pets-note">Saved for {hero.name}{s.owl === hero.id ? ' · shown on your companion' : ''}</span>
                  <button type="button" className="pets-link" onClick={() => resetLook(hero.id)} disabled={!s.looks?.[hero.id]}>Reset look</button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* ------- right: the rail ------- */}
        <nav className="pets-rail pets-glass" aria-label="Customise">
          {RAIL.map(([id, label]) => (
            <button key={id} type="button" className={`pets-rail-btn${view === id ? ' on' : ''}`} onClick={() => open(id)} aria-pressed={view === id}>
              <span className="pets-orb"><Ico n={id} /></span>{label}
            </button>
          ))}
        </nav>
      </main>

      <footer className="pets-foot">
        <button type="button" className="pets-btn pets-btn-lg" onClick={confirm}>
          <span className="pets-paw"><Ico n="paw" /></span>Choose Your Pet<Ico n="next" />
        </button>
      </footer>
    </div>
  );
  return createPortal(ui, document.body);
}
