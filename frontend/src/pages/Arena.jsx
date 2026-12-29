// CHEX369 virtual arena: a third-person survival match for any phone or computer. No camera needed.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ITEMS, build, chime } from './ArSurvival.jsx';
import { START, applyCollect, spendMedkit, finishHeal, spendScan, regen } from './arRules.js';
import { MATCH, zoneRadius, hit, inArena } from './arenaRules.js';
import { api } from '../api.js';
import { fxLevel } from '../games/fx/quality.js';

const OUTFITS = { Violet: 0x8b5cf6, Coral: 0xff6b6b, Teal: 0x14b8a6, Gold: 0xf4b400 };
const LOOK = { body: ['Female', 'Male'], outfit: Object.keys(OUTFITS), hair: ['Short', 'Long', 'Cap'], glasses: ['No', 'Yes'], pet: ['Fox', 'Cat', 'Owl', 'Robot'] };
const PETS = { Fox: 0xf28c28, Cat: 0x8d8d99, Owl: 0x8a6240, Robot: 0x9ad7e8 };
const savedLook = () => {
  const d = Object.fromEntries(Object.entries(LOOK).map(([k, v]) => [k, v[0]]));
  try { return { ...d, ...JSON.parse(localStorage.getItem('chex_arena_look')) }; } catch { return d; }
};

function makeWorld(THREE, look, kit, maps, rich) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1b1440);
  scene.fog = new THREE.Fog(0x1b1440, 25, 60);
  const mats = new Map();
  const mat = (c) => mats.get(c) || mats.set(c, new THREE.MeshStandardMaterial({ color: c, roughness: .55, metalness: .2 })).get(c);
  const mesh = (parent, geo, c, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat(c)); m.position.set(x, y, z); parent.add(m); return m; };
  const box = (p, w, h, d, c, x, y, z) => mesh(p, new THREE.BoxGeometry(w, h, d), c, x, y, z);
  const ball = (p, r, c, x, y, z) => mesh(p, new THREE.SphereGeometry(r, 16, 12), c, x, y, z);
  scene.add(new THREE.HemisphereLight(0xdfe4ff, 0x302050, 2.4));
  const time = { value: 0 };
  scene.add(kit.reflectiveFloor(maps, { size: 50, resolution: rich ? 512 : 0, color: 0x3b2f6b }));
  // instanced towers around the training grounds, with glowing crystals between them
  scene.add(kit.instancedRing(new THREE.BoxGeometry(1, 1, 1), kit.pbrMaterial(maps, 0x8a72e0), { count: 90, inner: 11, outer: 24, minH: 1, maxH: 5, width: 1 }));
  const glow = new THREE.MeshStandardMaterial({ color: 0x103a44, emissive: 0x2af5d0, emissiveIntensity: 2.4 });
  scene.add(kit.instancedRing(new THREE.OctahedronGeometry(.5), glow, { count: 36, inner: 10, outer: 22, minH: .6, maxH: 2, width: .35, seed: 31 }));
  if (rich) scene.add(kit.lightShafts(0x8a5cff, [[-9, -10, -.15], [0, -14, 0], [9, -10, .15]], time));
  // hero
  const hero = new THREE.Group(), suit = OUTFITS[look.outfit], skin = 0xc98e6a, wide = look.body === 'Male' ? .56 : .46;
  box(hero, wide, .6, .3, suit, 0, 1.05, 0);
  ball(hero, .24, skin, 0, 1.6, 0);
  if (look.hair === 'Cap') { box(hero, .46, .14, .46, suit, 0, 1.8, 0); box(hero, .3, .04, .22, suit, 0, 1.76, .3); }
  else { ball(hero, .25, 0x2b1b12, 0, 1.68, -.05); if (look.hair === 'Long') box(hero, .42, .5, .14, 0x2b1b12, 0, 1.45, -.2); }
  if (look.glasses === 'Yes') box(hero, .36, .07, .04, 0x111111, 0, 1.62, .23);
  const limb = (x, y, len, c) => { const g = new THREE.Group(); g.position.set(x, y, 0); box(g, .15, len, .17, c, 0, -len / 2, 0); hero.add(g); return g; };
  const legs = [limb(-.14, .75, .75, 0x252044), limb(.14, .75, .75, 0x252044)];
  legs.forEach((l) => box(l, .19, .12, .3, 0xffffff, 0, -.72, .05)); // shoes
  const arms = [limb(-wide / 2 - .09, 1.32, .55, suit), limb(wide / 2 + .09, 1.32, .55, suit)];
  scene.add(hero);
  const pet = new THREE.Group(), pc = PETS[look.pet];
  ball(pet, .22, pc, 0, .25, 0); ball(pet, .16, pc, 0, .52, .12);
  [-.09, .09].forEach((x) => mesh(pet, look.pet === 'Robot' ? new THREE.BoxGeometry(.04, .2, .04) : new THREE.ConeGeometry(.06, .14, 8), pc, x, .72, .1));
  scene.add(pet);
  const drones = [0, 1, 2].map((i) => { const g = new THREE.Group(); ball(g, .35, 0xff3b6b, 0, 0, 0); box(g, 1, .06, .12, 0xffffff, 0, 0, 0); g.position.set(Math.cos(i * 2.1) * 14, 1, Math.sin(i * 2.1) * 14); scene.add(g); return g; });
  const zone = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 3, 48, 1, true), new THREE.MeshBasicMaterial({ color: 0x4cc9f0, transparent: true, opacity: .22, side: THREE.DoubleSide, depthWrite: false }));
  zone.position.y = 1.5; scene.add(zone);
  return { scene, hero, legs, arms, pet, drones, zone, time };
}

export default function Arena({ onClose }) {
  const host = useRef(null), game = useRef({ keys: {}, stick: { x: 0, y: 0 } });
  const [look, setLook] = useState(savedLook);
  const [phase, setPhase] = useState('setup'); // setup | play | end
  const [hud, setHud] = useState(null);
  const [end, setEnd] = useState(null);

  useEffect(() => {
    if (phase !== 'play') return undefined;
    let raf = 0, off = false, cleanup = () => {};
    const G = game.current;
    Object.assign(G, { s: { ...START }, t: 0, paused: false, jump: 0, boost: 0, heal: 0, cool: 0, safe: 0, keys: {}, stick: { x: 0, y: 0 } });
    const run = api.arStart('arena').then((r) => r.runId).catch(() => null);
    const counts = {};
    const audio = window.AudioContext ? new AudioContext() : null;
    Promise.all([import('three'), import('../games/fx/kit.js')]).then(([THREE, kit]) => {
      if (off) return;
      let renderer;
      try { renderer = new THREE.WebGLRenderer({ antialias: false }); } catch { setEnd({ title: '3D graphics are not available on this device.' }); setPhase('end'); return; }
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
      host.current.appendChild(renderer.domElement);
      const level = fxLevel(), rich = level !== 'off', maps = kit.pbrTextures();
      const W = makeWorld(THREE, look, kit, maps, rich), { scene, hero, pet } = W;
      const camera = new THREE.PerspectiveCamera(60, 1, .1, 80), cache = new Map(), items = [];
      const env = kit.addEnvironment(renderer, scene);
      const pipe = rich ? kit.createPipeline(renderer, scene, camera, { strength: level === 'ultra' ? .75 : .55 }) : null;
      const resize = () => { const w = window.innerWidth, h = window.innerHeight; renderer.setSize(w, h); pipe?.setSize(w, h, renderer.getPixelRatio()); camera.aspect = w / h; camera.updateProjectionMatrix(); };
      resize();
      const key = (e) => { G.keys[e.code] = e.type === 'keydown'; if (e.code === 'Space') { e.preventDefault(); if (e.type === 'keydown') G.doJump(); } };
      const hide = () => { if (document.hidden) G.paused = true; };
      window.addEventListener('resize', resize); window.addEventListener('keydown', key); window.addEventListener('keyup', key); document.addEventListener('visibilitychange', hide);
      G.doJump = () => { if (!G.jump && !G.paused) G.jump = .001; };
      let last = performance.now(), second = 0, spawn = 0, n = 0, hudAt = 0;
      const BAG = ['coin', 'medkit', 'shield', 'coin', 'energy', 'supply', 'coin', 'star'];
      const finish = (won) => {
        setEnd({ title: won ? 'You survived the match' : 'Deactivated. Try another round.', score: G.s.score, time: Math.round(G.t) });
        setPhase('end');
        run.then((id) => id && api.arFinish(id, counts)).then((r) => r && setEnd((v) => ({ ...v, xp: r.xp }))).catch(() => {});
      };
      const loop = (now) => {
        const dt = Math.min(.05, (now - last) / 1000); last = now;
        if (!G.paused) {
          G.t += dt; second += dt; spawn -= dt; G.safe -= dt; G.boost -= dt;
          const k = G.keys;
          const dx = G.stick.x + (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
          const dz = G.stick.y + (k.KeyS || k.ArrowDown ? 1 : 0) - (k.KeyW || k.ArrowUp ? 1 : 0);
          const len = Math.hypot(dx, dz), moving = len > .1, speed = G.boost > 0 ? 8 : 4.5;
          if (moving) {
            const m = speed * dt / Math.max(1, len);
            hero.position.x = inArena(hero.position.x + dx * m); hero.position.z = inArena(hero.position.z + dz * m);
            hero.rotation.y = Math.atan2(dx, dz);
          }
          const swing = moving ? Math.sin(G.t * speed * 2.2) * .7 : Math.sin(G.t * 2) * .05;
          W.legs[0].rotation.x = swing; W.legs[1].rotation.x = -swing; W.arms[0].rotation.x = -swing; W.arms[1].rotation.x = swing;
          if (G.jump) { G.jump += dt * 1.8; if (G.jump >= 1) G.jump = 0; }
          hero.position.y = Math.sin(G.jump * Math.PI) * 1.3;
          const back = new THREE.Vector3(hero.position.x - Math.sin(hero.rotation.y) * 1.2, 0, hero.position.z - Math.cos(hero.rotation.y) * 1.2);
          pet.position.lerp(back, Math.min(1, dt * 4)); pet.position.y = Math.abs(Math.sin(G.t * 6)) * (moving ? .15 : .03); pet.lookAt(hero.position.x, pet.position.y, hero.position.z);
          const R = zoneRadius(G.t); W.zone.scale.set(R, 1, R);
          if (spawn <= 0 && items.length < 10) {
            spawn = 2;
            const item = build(THREE, BAG[n++ % BAG.length], cache), a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * R * .9;
            item.position.set(Math.cos(a) * r, 0, Math.sin(a) * r); item.scale.setScalar(3.5); scene.add(item); items.push(item);
          }
          for (let i = items.length - 1; i >= 0; i--) {
            const it = items[i], type = it.userData.type;
            it.userData.spin.rotation.y += dt * 2;
            if (Math.hypot(it.position.x - hero.position.x, it.position.z - hero.position.z) < .8) {
              G.s = applyCollect(G.s, type); counts[type] = (counts[type] || 0) + 1; chime(audio, ITEMS[type].rarity);
              scene.remove(it); items.splice(i, 1);
            }
          }
          for (const d of W.drones) {
            const to = hero.position.clone().sub(d.position); to.y = 0;
            const dist = to.length();
            if (dist > .1 && G.safe <= 0) d.position.addScaledVector(to.normalize(), dt * (dist < 7 ? 2.8 : 1));
            d.position.y = 1 + Math.sin(G.t * 3 + d.id) * .2; d.rotation.y += dt * 6;
            if (dist < .8 && !G.jump && G.safe <= 0) { G.s = hit(G.s, 12); G.safe = 2; }
          }
          if (G.heal > 0) { G.heal -= dt; if (G.heal <= 0) { G.s = finishHeal(G.s); G.cool = 8; } }
          if (second >= 1) {
            second -= 1; G.cool = Math.max(0, G.cool - 1); G.s = regen(G.s);
            if (Math.hypot(hero.position.x, hero.position.z) > R) G.s = hit(G.s, 4);
          }
        }
        camera.position.set(hero.position.x, 5.5, hero.position.z + 7); camera.lookAt(hero.position.x, 1, hero.position.z);
        W.time.value = G.t;
        if (pipe) pipe.render(); else renderer.render(scene, camera);
        if (now - hudAt > 200) {
          hudAt = now;
          setHud({ ...G.s, left: Math.ceil(MATCH - G.t), paused: G.paused, heal: G.heal > 0, cool: G.cool, outside: Math.hypot(hero.position.x, hero.position.z) > zoneRadius(G.t) });
        }
        if (G.s.health <= 0) finish(false); else if (G.t >= MATCH) finish(true); else raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
      cleanup = () => {
        window.removeEventListener('resize', resize); window.removeEventListener('keydown', key); window.removeEventListener('keyup', key); document.removeEventListener('visibilitychange', hide);
        pipe?.dispose(); kit.disposeScene(scene); env.dispose(); Object.values(maps).forEach((t) => t.dispose());
        renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
      };
    });
    return () => { off = true; cancelAnimationFrame(raf); cleanup(); audio?.close(); };
  }, [phase, look]);

  const choose = (k, v) => {
    const next = { ...look, [k]: v };
    setLook(next);
    try { localStorage.setItem('chex_arena_look', JSON.stringify(next)); } catch { /* not saved */ }
  };
  const stick = (e) => {
    if (e.type !== 'pointerdown' && !e.buttons) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect(), c = (v) => Math.max(-1, Math.min(1, v));
    game.current.stick = { x: c((e.clientX - r.left) / r.width * 2 - 1), y: c((e.clientY - r.top) / r.height * 2 - 1) };
  };
  const release = () => { game.current.stick = { x: 0, y: 0 }; };
  const G = game.current;

  return createPortal(
    <div className="ar-root" data-noswipe>
      {phase !== 'play' ? (
        <div className="ar-card glass-card">
          <h2>{phase === 'end' ? end?.title : 'Virtual Arena'}</h2>
          {end?.score !== undefined && <p>Score {end.score}, {end.time} seconds{end.xp !== undefined ? `, +${end.xp} XP saved` : ''}</p>}
          <p>Collect items, avoid the red drones (jump to dodge) and stay inside the blue zone for 3 minutes.</p>
          {Object.entries(LOOK).map(([k, list]) => (
            <label key={k} className="arena-pick">{k[0].toUpperCase() + k.slice(1)}
              <select value={look[k]} onChange={(e) => choose(k, e.target.value)}>{list.map((v) => <option key={v}>{v}</option>)}</select>
            </label>
          ))}
          <button type="button" className="btn-primary" onClick={() => { setHud(null); setPhase('play'); }}>{phase === 'end' ? 'Play again' : 'Start match'}</button>
          <button type="button" className="btn-ghost" onClick={onClose}>Back to games</button>
        </div>
      ) : (
        <>
          <div ref={host} className="arena-view" />
          <div className="ar-hud arena-hud">
            {hud && <div className="ar-bar">
              <label>Health {hud.health}<progress max="100" value={hud.health} /></label>
              <label>Shield {hud.shield}<progress max="100" value={hud.shield} /></label>
              <label>Energy {hud.energy}<progress max="100" value={hud.energy} /></label>
              <span>Score {hud.score}</span><span>{Math.floor(hud.left / 60)}:{String(hud.left % 60).padStart(2, '0')}</span>
              {hud.outside && <span role="alert">Outside the safe zone</span>}
            </div>}
            <div className="ar-bar arena-controls">
              <div className="arena-stick" role="application" aria-label="Move" onPointerDown={stick} onPointerMove={stick} onPointerUp={release} onPointerCancel={release}>Move</div>
              <div>
                <button type="button" className="btn-primary" onClick={() => G.doJump?.()}>Jump</button>
                <button type="button" className="btn-ghost" disabled={!hud || hud.paused || hud.energy < 40} onClick={() => { const next = spendScan(G.s); if (next !== G.s) { G.s = next; G.boost = 4; } }}>Speed boost</button>
                <button type="button" className="btn-ghost" disabled={!hud || hud.paused || hud.heal || hud.cool > 0 || spendMedkit(G.s || START) === G.s} onClick={() => { const next = spendMedkit(G.s); if (next !== G.s) { G.s = next; G.heal = 2; } }}>{hud?.heal ? 'Healing' : `Medkit (${hud?.medkits || 0})`}</button>
                <button type="button" className="btn-ghost" onClick={() => { G.paused = !G.paused; }}>{hud?.paused ? 'Resume' : 'Pause'}</button>
                <button type="button" className="btn-ghost" onClick={() => setPhase('setup')}>Exit</button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>,
    document.body,
  );
}
