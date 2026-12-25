// CHEX369 Drone Strike: landscape live-camera shooter. Targets are virtual drones only.
// Full AR (WebXR) keeps drones fixed in the room as you move. Camera mode (other phones) tracks turning only.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { hit } from './arenaRules.js';
import Blaster from './Blaster.jsx';
import { api } from '../api.js';

const START = { health: 100, shield: 50, kills: 0, wave: 1, medkits: 1, ammo: 12, reloading: false, shot: 0, hits: 0, hurt: 0 };

function beep(ctx, from, to, len) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
  o.type = 'sawtooth'; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(.08, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len);
}

export default function ShooterGame({ onClose }) {
  const root = useRef(null), video = useRef(null), host = useRef(null), game = useRef(null);
  const [phase, setPhase] = useState('menu'); // menu | full | camera | over
  const [hud, setHud] = useState(START);
  const [paused, setPaused] = useState(false);
  const [msg, setMsg] = useState('');
  const [ar, setAr] = useState(false);
  const live = phase === 'full' || phase === 'camera';

  useEffect(() => { navigator.xr?.isSessionSupported('immersive-ar').then(setAr).catch(() => {}); }, []);
  useEffect(() => () => game.current?.stop(), []);

  async function start() {
    setMsg('');
    let session = null, stream = null;
    try {
      if (window.DeviceOrientationEvent?.requestPermission) await window.DeviceOrientationEvent.requestPermission();
      if (ar) {
        session = await navigator.xr.requestSession('immersive-ar', {
          optionalFeatures: ['dom-overlay', 'local-floor', 'depth-sensing'], domOverlay: { root: root.current },
          depthSensing: { usagePreference: ['gpu-optimized'], dataFormatPreference: ['unsigned-short', 'float32', 'luminance-alpha'] },
        });
      } else {
        root.current.requestFullscreen?.().catch(() => {});
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
      }
      window.screen.orientation?.lock?.('landscape').catch(() => {});
      const THREE = await import('three');
      const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false });
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
      renderer.setSize(window.innerWidth, window.innerHeight);
      host.current.appendChild(renderer.domElement);
      const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, .05, 60);
      scene.add(new THREE.HemisphereLight(0xffffff, 0x443366, 2.5));
      const body = new THREE.SphereGeometry(.16, 18, 12), wing = new THREE.TorusGeometry(.24, .025, 8, 28), eye = new THREE.SphereGeometry(.05, 10, 8);
      const red = new THREE.MeshStandardMaterial({ color: 0xff3b6b, emissive: 0x661020, metalness: .5, roughness: .3 });
      const dark = new THREE.MeshStandardMaterial({ color: 0x2b2450, metalness: .7, roughness: .3 });
      const glow = new THREE.MeshBasicMaterial({ color: 0x7df9ff }), green = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
      const G = { s: { ...START }, drones: [], paused: false, cool: 0, audio: window.AudioContext ? new AudioContext() : null };
      const run = api.arStart('survival').then((r) => r.runId).catch(() => null);
      const here = new THREE.Vector3(), aim = new THREE.Vector3(), ray = new THREE.Raycaster();

      const spawn = (health) => {
        const g = new THREE.Group();
        g.add(new THREE.Mesh(body, health ? green : red));
        const ring = new THREE.Mesh(wing, dark); ring.rotation.x = Math.PI / 2; g.add(ring);
        const e = new THREE.Mesh(eye, glow); e.position.z = .15; g.add(e);
        // appears 2.5 to 4 m away, mostly in front of where you look
        camera.getWorldDirection(aim);
        const a = Math.atan2(aim.x, aim.z) + (Math.random() - .5) * 2.4, d = 2.5 + Math.random() * 1.5;
        g.position.set(here.x + Math.sin(a) * d, here.y + (Math.random() - .35), here.z + Math.cos(a) * d);
        g.userData = { health, phase: Math.random() * 6 };
        scene.add(g); G.drones.push(g);
      };
      const remove = (d) => { scene.remove(d); G.drones.splice(G.drones.indexOf(d), 1); };
      const sync = () => setHud({ ...G.s });

      let done = false;
      G.stop = () => {
        if (done) return; done = true;
        renderer.setAnimationLoop(null); clearTimeout(check); root.current?.removeEventListener('pointermove', drag);
        window.removeEventListener('deviceorientation', turn); window.removeEventListener('resize', resize); document.removeEventListener('visibilitychange', hide);
        stream?.getTracks().forEach((t) => t.stop()); session?.end().catch(() => {});
        [body, wing, eye, red, dark, glow, green].forEach((x) => x.dispose());
        renderer.dispose(); renderer.domElement.remove(); G.audio?.close();
        window.screen.orientation?.unlock?.(); if (document.fullscreenElement) document.exitFullscreen?.();
        run.then((id) => id && api.arFinish(id, { coin: G.s.kills })).catch(() => {});
        game.current = null;
      };
      G.fire = () => {
        if (G.paused || G.cool > 0 || G.s.reloading) return;
        if (!G.s.ammo) return G.reload();
        G.s.ammo -= 1; G.s.shot += 1; navigator.vibrate?.(25);
        G.cool = .25; beep(G.audio, 900, 120, .12);
        sync();
        if (!G.s.ammo) G.reload();
        camera.getWorldDirection(aim);
        ray.set(here, aim);
        // a small margin around each drone makes aiming fair on a phone
        const target = G.drones.map((d) => ({ d, miss: ray.ray.distanceToPoint(d.position), far: d.position.distanceTo(here) }))
          .filter((t) => t.miss < .28 && ray.ray.direction.dot(t.d.position.clone().sub(here)) > 0).sort((a, b) => a.far - b.far)[0];
        if (!target) return;
        beep(G.audio, 300, 1200, .18);
        G.s.hits += 1;
        if (target.d.userData.health) G.s.health = Math.min(100, G.s.health + 30);
        else { G.s.kills += 1; if (G.s.kills % 5 === 0) { G.s.wave += 1; G.s.shield = Math.min(100, G.s.shield + 20); spawn(true); } }
        remove(target.d); sync();
      };
      G.reload = () => {
        if (G.paused || G.s.reloading || G.s.ammo === 12) return;
        G.s.reloading = true; G.wait = 1.2; beep(G.audio, 200, 600, .3); sync();
      };
      // touch-drag aiming, for phones whose motion sensor gives nothing
      let sensed = false, yaw = 0, pitch = 0;
      const drag = (e) => {
        if (session || sensed || !e.buttons) return;
        yaw += e.movementX * .005; pitch = Math.max(-1.2, Math.min(1.2, pitch + e.movementY * .005));
        camera.rotation.set(pitch, yaw, 0, 'YXZ');
      };
      root.current.addEventListener('pointermove', drag);
      const check = setTimeout(() => { if (!session && !sensed) setMsg('No motion sensor found. Drag the screen to aim.'); }, 2500);
      G.heal = () => { if (!G.paused && G.s.medkits && G.s.health < 100) { G.s.medkits -= 1; G.s.health = Math.min(100, G.s.health + 40); sync(); } };
      G.pause = () => { G.paused = !G.paused; setPaused(G.paused); };

      const hide = () => { if (document.hidden && !G.paused) G.pause(); };
      document.addEventListener('visibilitychange', hide);
      const resize = () => { if (!renderer.xr.isPresenting) { renderer.setSize(window.innerWidth, window.innerHeight); camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); } };
      window.addEventListener('resize', resize);
      const euler = new THREE.Euler(), back = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), twist = new THREE.Quaternion(), z = new THREE.Vector3(0, 0, 1), rad = Math.PI / 180;
      const turn = (e) => {
        if (session || e.alpha == null) return;
        if (!sensed) { sensed = true; setMsg(''); }
        euler.set(e.beta * rad, e.alpha * rad, -e.gamma * rad, 'YXZ');
        camera.quaternion.setFromEuler(euler).multiply(back).multiply(twist.setFromAxisAngle(z, -(window.screen.orientation?.angle || 0) * rad));
      };
      window.addEventListener('deviceorientation', turn);

      if (session) {
        renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local');
        renderer.xr.setFramebufferScaleFactor(.8);
        await renderer.xr.setSession(session);
        session.addEventListener('end', () => { if (!done) { G.stop(); setPhase('over'); } });
      }
      game.current = G;
      setPaused(false); sync(); setPhase(session ? 'full' : 'camera');
      if (stream) { video.current.srcObject = stream; video.current.play().catch(() => {}); }

      let last = performance.now(), next = 1;
      renderer.setAnimationLoop((now) => {
        const dt = Math.min(.05, (now - last) / 1000); last = now;
        (session ? renderer.xr.getCamera() : camera).getWorldPosition(here);
        if (session) renderer.xr.getCamera().getWorldQuaternion(camera.quaternion);
        if (!G.paused) {
          G.cool -= dt; next -= dt;
          if (G.s.reloading && (G.wait -= dt) <= 0) { G.s.reloading = false; G.s.ammo = 12; sync(); }
          if (next <= 0 && G.drones.length < 2 + G.s.wave) { spawn(false); next = Math.max(.8, 2.5 - G.s.wave * .2); }
          for (const d of [...G.drones]) {
            const dist = d.position.distanceTo(here);
            if (!d.userData.health) d.position.addScaledVector(aim.copy(here).sub(d.position).normalize(), dt * (.18 + G.s.wave * .05));
            d.position.y += Math.sin(now / 300 + d.userData.phase) * dt * .12;
            d.lookAt(here);
            if (dist < .6 && !d.userData.health) { G.s = hit(G.s, 15); G.s.hurt += 1; navigator.vibrate?.(120); remove(d); beep(G.audio, 160, 50, .3); sync(); }
          }
          if (G.s.health <= 0) { setHud({ ...G.s }); G.stop(); setPhase('over'); return; }
        }
        renderer.render(scene, camera);
      });
    } catch {
      stream?.getTracks().forEach((t) => t.stop()); session?.end().catch(() => {});
      setMsg('The game could not start. Allow camera access and try again.');
    }
  }

  const g = () => game.current;
  return createPortal(
    <div ref={root} className={`ar-root shoot${phase === 'full' ? ' live' : ''}`} data-noswipe>
      <video ref={video} className="geo-video" style={{ display: phase === 'camera' ? 'block' : 'none' }} playsInline muted />
      <div ref={host} className="shoot-view" />
      {!live && (
        <div className="ar-card glass-card">
          <h2>{phase === 'over' ? 'Mission over' : 'Drone Strike'}</h2>
          {phase === 'over' && <p>{hud.kills} drones destroyed, wave {hud.wave}.</p>}
          <p>Hold your phone sideways. Aim the crosshair at a red drone and press Fire. Shoot a green drone to recover health.</p>
          <p>{ar ? 'Full AR: drones stay in place as you move.' : 'Camera mode: turn your phone to aim. This device has no full AR.'}</p>
          <p>Stand in a clear space. Stay where you are, turn carefully and keep away from stairs and roads. Nothing is recorded.</p>
          {msg && <p role="alert">{msg}</p>}
          <button type="button" className="btn-primary" onClick={start}>{phase === 'over' ? 'Play again' : 'Allow camera and start'}</button>
          <button type="button" className="btn-ghost" onClick={onClose}>Back to games</button>
        </div>
      )}
      {live && (
        <div className="shoot-hud">
          <div className="shoot-top">
            <span>● Camera live</span><span>Health {hud.health}<progress max="100" value={hud.health} /></span>
            <span>Shield {hud.shield}<progress max="100" value={hud.shield} /></span><span>Kills {hud.kills}</span><span>Wave {hud.wave}</span>
          </div>
          <div className="shoot-cross" aria-hidden="true">{paused ? 'Paused' : '⊕'}</div>
          <Blaster shot={hud.shot} hits={hud.hits} reloading={hud.reloading} />
          {hud.hurt > 0 && <i key={hud.hurt} className="pov-hurt" aria-hidden="true" />}
          {msg && <div className="tag-info" role="status">{msg}</div>}
          <div className="shoot-left">
            <button type="button" disabled={hud.reloading || hud.ammo === 12} onClick={() => g()?.reload()}>{hud.reloading ? 'Reloading' : `Reload ${hud.ammo}/12`}</button>
            <button type="button" onClick={() => g()?.pause()}>{paused ? 'Resume' : 'Pause'}</button>
            <button type="button" onClick={() => { g()?.stop(); setPhase('over'); }}>Exit</button>
            <button type="button" disabled={!hud.medkits || hud.health >= 100} onClick={() => g()?.heal()}>Medkit {hud.medkits}</button>
          </div>
          <button type="button" className="shoot-fire" onPointerDown={() => g()?.fire()}>Fire</button>
          <div className="shoot-turn">Turn your phone sideways</div>
        </div>
      )}
    </div>,
    document.body,
  );
}
