// CHEX369 AR Survival: real WebXR AR (ARCore phones, Chrome). The browser draws the live camera;
// three.js draws objects on detected surfaces. Nothing is recorded or uploaded.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { START, applyCollect, drain, spendMedkit, finishHeal, outside, GOALS, regen, spendScan } from './arRules.js';
import { api } from '../api.js';

export const ITEMS = {
  medkit: { rarity: 'Common', name: 'Medkit', info: 'Carry it, then use it to restore 30 health.', color: 0xff4d6d },
  shield: { rarity: 'Common', name: 'Shield cell', info: 'Adds 25 shield.', color: 0x4cc9f0 },
  energy: { rarity: 'Common', name: 'Energy orb', info: 'Restores 10 health at once.', color: 0x80ffdb },
  coin: { rarity: 'Common', name: 'CHEX coin', info: 'Worth 10 points.', color: 0xffd166 },
  supply: { rarity: 'Rare', name: 'Supply box', info: 'One medkit and 20 points.', color: 0xb8864b },
  star: { rarity: 'Epic', name: 'Mission star', info: 'Special reward, 100 points.', color: 0xc77dff },
};
const MODES = {
  training: { name: 'Training', hint: 'Stay where you are. Items appear close to you.', gap: .35, radius: 1.5, bag: ['medkit', 'coin', 'shield', 'energy'] },
  hunt: { name: 'Treasure Hunt', hint: 'Find coins and mission stars.', gap: .9, radius: 4, bag: ['coin', 'coin', 'supply', 'coin', 'star'] },
  survival: { name: 'Survival', hint: 'Health drains. Collect medkits and shields.', gap: .8, radius: 4, bag: ['medkit', 'shield', 'energy', 'coin', 'supply'], drain: 2 },
};

export function build(THREE, type, cache) {
  const keep = (key, make) => cache.get(key) || cache.set(key, make()).get(key);
  const g = new THREE.Group();
  const mat = (color) => keep(`m${color}`, () => new THREE.MeshStandardMaterial({ color, metalness: .3, roughness: .35, emissive: color, emissiveIntensity: .15 }));
  const add = (geo, color, y = 0) => { const shared = keep(`g${geo.type}${JSON.stringify(geo.parameters)}`, () => geo); if (shared !== geo) geo.dispose(); const m = new THREE.Mesh(shared, mat(color)); m.position.y = y; g.userData.spin.add(m); return m; };
  g.userData = { type, spin: new THREE.Group() };
  g.add(g.userData.spin);
  const c = ITEMS[type].color;
  if (type === 'medkit') { add(new THREE.BoxGeometry(.16, .12, .08), c); add(new THREE.BoxGeometry(.07, .022, .086), 0xffffff); add(new THREE.BoxGeometry(.022, .07, .086), 0xffffff); }
  else if (type === 'coin') add(new THREE.CylinderGeometry(.07, .07, .015, 24), c).rotation.x = Math.PI / 2;
  else if (type === 'supply') { add(new THREE.BoxGeometry(.18, .14, .18), c); add(new THREE.BoxGeometry(.19, .025, .19), 0x3a2a18); }
  else if (type === 'shield') add(new THREE.OctahedronGeometry(.085), c);
  else if (type === 'star') add(new THREE.IcosahedronGeometry(.08), c);
  else add(new THREE.SphereGeometry(.065, 20, 14), c);
  g.userData.spin.position.y = .16;
  const shadow = new THREE.Mesh(keep('sg', () => new THREE.CircleGeometry(.09, 24)), keep('sm', () => new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: .35, depthWrite: false })));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = .003; g.add(shadow);
  return g;
}

// short original tone, higher for rarer items
export function chime(ctx, rarity) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
  o.type = 'triangle'; o.frequency.setValueAtTime({ Common: 520, Rare: 660, Epic: 880 }[rarity], t); o.frequency.exponentialRampToValueAtTime(1320, t + .18);
  g.gain.setValueAtTime(.15, t); g.gain.exponentialRampToValueAtTime(.001, t + .25);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + .25);
}

export default function ArSurvival({ onClose }) {
  const root = useRef(null);
  const engine = useRef(null);
  const [support, setSupport] = useState('checking');
  const [mode, setMode] = useState('training');
  const [live, setLive] = useState(false);
  const [paused, setPaused] = useState(false);
  const [stats, setStats] = useState(START);
  const [msg, setMsg] = useState('');
  const [near, setNear] = useState(null);
  const [heal, setHeal] = useState(0); // 0..100 while healing
  const [cool, setCool] = useState(0); // seconds left
  const [away, setAway] = useState(false); // outside the play area
  const hud = useRef(null);
  const busy = useRef(false);   // blocks a second start while one is opening
  const gone = useRef(false);   // component closed while AR was still starting
  const [log, setLog] = useState([]);       // collection history for this game
  const [result, setResult] = useState(null);
  const [scan, setScan] = useState(null);   // items found by Scanner Pulse
  const run = useRef({ id: null, counts: {} });
  const audio = useRef(null);
  const flags = useRef({});
  flags.current = { paused, down: stats.health <= 0 };
  // one listener for the whole HUD (added once), so button taps don't also collect items
  useEffect(() => {
    const el = hud.current;
    if (!el) return undefined;
    const block = (e) => { if (e.target.closest?.('.ar-bar')) e.preventDefault(); };
    el.addEventListener('beforexrselect', block);
    return () => el.removeEventListener('beforexrselect', block);
  }, [live]);

  useEffect(() => {
    let off = false;
    gone.current = false;
    if (!window.isSecureContext || !navigator.xr) setSupport('no');
    else navigator.xr.isSessionSupported('immersive-ar').then((ok) => !off && setSupport(ok ? 'yes' : 'no')).catch(() => !off && setSupport('no'));
    import('three').catch(() => {}); // warm the chunk so the start tap stays quick
    return () => { off = true; gone.current = true; engine.current?.end(); };
  }, []);

  // one-second game clock: drain, cooldown
  useEffect(() => {
    if (!live || paused || away) return undefined;
    let n = 0;
    const id = setInterval(() => {
      n += 1;
      setCool((c) => Math.max(0, c - 1));
      setStats(regen);
      const every = MODES[mode].drain;
      if (every && n % every === 0 && engine.current?.count()) setStats(drain);
    }, 1000);
    return () => clearInterval(id);
  }, [live, paused, away, mode]);

  const healing = heal > 0;
  useEffect(() => {
    if (!healing || paused || away) return undefined;
    const id = setInterval(() => setHeal((h) => (h >= 100 ? h : h + 5)), 100);
    return () => clearInterval(id);
  }, [healing, paused, away]);
  useEffect(() => {
    if (heal < 100) return;
    setStats(finishHeal);
    setHeal(0); setCool(8);
  }, [heal]);

  const collect = (type) => {
    setStats((v) => applyCollect(v, type));
    run.current.counts[type] = (run.current.counts[type] || 0) + 1;
    setLog((l) => [...l, type]);
    chime(audio.current, ITEMS[type].rarity);
    setMsg(`${ITEMS[type].name} collected. ${ITEMS[type].info}`);
  };

  async function start() {
    if (busy.current) return;
    busy.current = true;
    setMsg(''); setResult(null); setLog([]); setScan(null);
    run.current = { id: null, counts: {} };
    audio.current ||= window.AudioContext ? new AudioContext() : null;
    let session;
    try {
      // the browser asks for camera permission here, on the person's tap
      session = await navigator.xr.requestSession('immersive-ar', {
        requiredFeatures: ['hit-test', 'dom-overlay'], domOverlay: { root: root.current },
        optionalFeatures: ['anchors', 'depth-sensing'],
        depthSensing: { usagePreference: ['gpu-optimized'], dataFormatPreference: ['unsigned-short', 'float32', 'luminance-alpha'] },
      });
      const THREE = await import('three');
      if (gone.current) { busy.current = false; session.end(); return; }
      const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false });
      renderer.xr.enabled = true;
      renderer.xr.setFramebufferScaleFactor(.8); // lighter on the GPU
      await renderer.xr.setSession(session);
      const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
      scene.add(new THREE.HemisphereLight(0xffffff, 0x555566, 2.2));
      const world = new THREE.Group(); scene.add(world);
      const reticle = new THREE.Mesh(new THREE.RingGeometry(.07, .09, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      reticle.visible = false; world.add(reticle);
      const hitSource = await session.requestHitTestSource({ space: await session.requestReferenceSpace('viewer') });
      const items = [], ray = new THREE.Raycaster(), here = new THREE.Vector3(), m4 = new THREE.Matrix4();
      const M = MODES[mode];
      let placed = 0, lastPlace = 0, lastHud = 0, origin = null, isAway = false;
      const cache = new Map(), up = new THREE.Vector3(), turn = new THREE.Quaternion();
      const drop = (i) => { i.userData.anchor?.delete?.(); world.remove(i); items.splice(items.indexOf(i), 1); };

      session.addEventListener('select', (ev) => {
        if (flags.current.paused || flags.current.down || isAway) return;
        const pose = ev.frame.getPose(ev.inputSource.targetRaySpace, renderer.xr.getReferenceSpace());
        if (!pose) return;
        m4.fromArray(pose.transform.matrix);
        ray.ray.origin.setFromMatrixPosition(m4);
        ray.ray.direction.set(0, 0, -1).transformDirection(m4);
        const hit = ray.intersectObjects(items.filter((i) => !i.userData.gone), true)[0];
        if (!hit) return;
        let o = hit.object; while (!o.userData.type) o = o.parent;
        if (o.position.distanceTo(here) > 2) { setMsg('Too far. Walk closer, only if the way is clear.'); return; }
        o.userData.gone = performance.now();
        collect(o.userData.type);
      });
      session.addEventListener('visibilitychange', () => { if (session.visibilityState !== 'visible') setPaused(true); });
      session.addEventListener('end', () => {
        renderer.setAnimationLoop(null); hitSource.cancel?.();
        cache.forEach((r) => r.dispose()); reticle.geometry.dispose(); reticle.material.dispose(); renderer.dispose();
        engine.current = null; setLive(false); setPaused(false); setNear(null); setHeal(0); setAway(false);
        setMsg('AR ended. Start again when you are ready.');
        const { id, counts } = run.current;
        run.current.id = null;
        if (id) api.arFinish(id, counts).then(setResult).catch(() => setMsg('AR ended. Your progress could not be saved.'));
      });

      renderer.setAnimationLoop((now, frame) => {
        if (!frame) return;
        const space = renderer.xr.getReferenceSpace();
        const viewer = frame.getViewerPose(space);
        if (viewer) here.copy(viewer.transform.position);
        if (viewer && !origin) origin = here.clone();
        const left = !!origin && outside(origin, here, M.radius);
        if (left !== isAway) { isAway = left; setAway(left); }
        world.visible = !flags.current.paused && !isAway && !!viewer;
        if (world.visible) {
          const hit = frame.getHitTestResults(hitSource)[0];
          const pose = hit?.getPose(space);
          // accept only surfaces facing up (floors and tables, not walls)
          const flat = !!pose && up.set(0, 1, 0).applyQuaternion(turn.copy(pose.transform.orientation)).y > .9 && !outside(origin || here, pose.transform.position, M.radius);
          reticle.visible = flat;
          if (flat) {
            reticle.position.copy(pose.transform.position);
            const p = reticle.position;
            const alive = items.filter((i) => !i.userData.gone);
            if (alive.length < 6 && now - lastPlace > 1200 && p.distanceTo(here) > .5 && alive.every((i) => i.position.distanceTo(p) > M.gap)) {
              const item = build(THREE, M.bag[placed++ % M.bag.length], cache);
              item.position.copy(p); world.add(item); items.push(item); lastPlace = now;
              hit.createAnchor?.().then((a) => { item.userData.anchor = a; }).catch(() => {});
            }
          }
          let best = null, bd = 99;
          for (const i of [...items]) {
            const u = i.userData;
            if (u.gone) {
              const k = (now - u.gone) / 400;
              if (k >= 1) { drop(i); continue; }
              u.spin.scale.setScalar(Math.max(0, 1 - k)); u.spin.position.y = .16 + k * .3;
              continue;
            }
            const ap = u.anchor && frame.getPose(u.anchor.anchorSpace, space);
            if (ap) i.position.copy(ap.transform.position);
            u.spin.rotation.y = now / 700;
            const d = i.position.distanceTo(here);
            if (d < bd) { bd = d; best = u.type; }
          }
          if (now - lastHud > 300) { lastHud = now; setNear(best && { type: best, d: bd }); }
        }
        renderer.render(scene, camera);
      });

      busy.current = false;
      api.arStart(mode).then((r) => { run.current.id = r.runId; }).catch(() => setMsg('Playing without saving: the server did not respond.'));
      engine.current = {
        scan: () => items.filter((i) => !i.userData.gone).map((i) => `${ITEMS[i.userData.type].name} ${i.position.distanceTo(here).toFixed(1)} m`), end: () => session.end().catch(() => {}), count: () => placed };
      setStats(START); setCool(0); setLive(true);
      setMsg('Point the camera at the floor and move slowly. Tap an item to collect it.');
    } catch (err) {
      session?.end().catch(() => {});
      busy.current = false;
      setMsg(err?.name === 'NotAllowedError' || err?.name === 'SecurityError' ? 'Camera permission was not given. Allow it in site settings and try again.' : 'AR could not start on this device.');
    }
  }

  const tap = (fn) => (e) => { e.stopPropagation(); fn(); };
  return createPortal(
    <div ref={root} className={`ar-root${live ? ' live' : ''}`} data-noswipe>
      {!live ? (
        <div className="ar-card glass-card">
          <h2>AR Survival</h2>
          <p>Uses your rear camera. Nothing is recorded or uploaded.</p>
          <p>Play indoors or in a safe open space. Stay off roads, do not climb, and watch where you walk.</p>
          {Object.entries(MODES).map(([k, m]) => (
            <button key={k} type="button" className={mode === k ? 'btn-primary' : 'btn-ghost'} aria-pressed={mode === k} onClick={() => setMode(k)}>{m.name}: {m.hint}</button>
          ))}
          {support === 'no' && <p role="alert">AR is not available on this browser or device. It needs an ARCore Android phone, Chrome and HTTPS.</p>}
          {msg && <p role="status">{msg}</p>}
          {log.length > 0 && <p>Last game: {Object.keys(ITEMS).filter((k) => log.includes(k)).map((k) => `${log.filter((x) => x === k).length} × ${ITEMS[k].name} (${ITEMS[k].rarity})`).join(', ')}</p>}
          {result && <><p>+{result.xp} XP. Level {result.me.level}, {result.me.xp} XP in total.</p>
            <ol>{result.top.map((r) => <li key={r.username}>{r.username}: {r.xp} XP</li>)}</ol></>}
          <button type="button" className="btn-primary" disabled={support !== 'yes'} onClick={start}>{support === 'checking' ? 'Checking AR…' : 'Allow camera and start'}</button>
          <button type="button" className="btn-ghost" onClick={onClose}>Back to games</button>
        </div>
      ) : (
        <div className="ar-hud" ref={hud}>
          <div className="ar-bar">
            <span className="ar-live">● Camera live</span>
            <label>Health {stats.health}<progress max="100" value={stats.health} /></label>
            <label>Shield {stats.shield}<progress max="100" value={stats.shield} /></label>
            <label>Energy {stats.energy}<progress max="100" value={stats.energy} /></label>
            <span>Score {stats.score}</span>
            <span>{log.length >= GOALS[mode] ? 'Mission complete' : `Mission: ${log.length} of ${GOALS[mode]} items`}</span>
          </div>
          <div className="ar-bar ar-bottom">
            {near && <span>{ITEMS[near.type].name}, {near.d.toFixed(1)} m away</span>}
            <span role="status">{away ? 'You left the play area. Walk back to where you started.' : stats.health <= 0 ? 'You are down. Exit and start again.' : msg}</span>
            {scan && <span>{scan.length ? scan.join(', ') : 'Nothing placed nearby yet.'}</span>}
            {healing && <progress max="100" value={heal} aria-label="Healing" />}
            <div>
              <button type="button" className="btn-primary" disabled={healing || cool > 0 || paused || away || spendMedkit(stats) === stats}
                onClick={tap(() => { setStats(spendMedkit); setHeal(5); })}>{cool ? `Wait ${cool}s` : `Use medkit (${stats.medkits})`}</button>
              <button type="button" className="btn-ghost" disabled={paused || away || spendScan(stats) === stats}
                onClick={tap(() => { setStats(spendScan); setScan(engine.current?.scan() || []); setTimeout(() => setScan(null), 5000); })}>Scan (40 energy)</button>
              <button type="button" className="btn-ghost" onClick={tap(() => setPaused((p) => !p))}>{paused ? 'Resume' : 'Pause'}</button>
              <button type="button" className="btn-ghost" onClick={tap(() => engine.current?.end())}>Exit AR</button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
