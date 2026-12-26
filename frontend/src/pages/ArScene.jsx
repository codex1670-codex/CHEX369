// 3D layer over the live camera. Phone orientation turns the view; GPS distance and direction place things.
// North is -z, east is +x. Positions and rotation are eased so GPS and sensor jitter do not show.
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { pickTarget, screenRect } from './hitTest.js';
import { QUALITY } from './arenaSettings.js';
import { matchedFov, measureLight } from './cameraMatch.js';

function label(text, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const x = c.getContext('2d');
  x.font = 'bold 30px sans-serif'; x.textAlign = 'center'; x.fillStyle = color; x.shadowColor = '#000'; x.shadowBlur = 6;
  x.fillText(text, 128, 42);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
  s.scale.set(1.6, .4, 1);
  return s;
}
const drop = (s) => { s.material.map.dispose(); s.material.dispose(); };

function makeKit() {
  const geo = {}, mat = {};
  const g = (k, f) => (geo[k] ||= f()), m = (c, o = {}) => (mat[c + JSON.stringify(o)] ||= new THREE.MeshStandardMaterial({ color: c, metalness: .6, roughness: .3, emissive: c, emissiveIntensity: .2, ...o }));
  const mesh = (p, gk, gf, color, x = 0, y = 0, z = 0, o) => { const q = new THREE.Mesh(g(gk, gf), m(color, o)); q.position.set(x, y, z); p.add(q); return q; };
  const box = (p, w, h, d, c, x, y, z) => mesh(p, `b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d), c, x, y, z);
  const build = (type) => {
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    if (type === 'medkit') { box(body, .6, .42, .3, 0xf4f4f8); box(body, .3, .1, .32, 0xff2d55); box(body, .1, .3, .32, 0xff2d55); }
    else if (type === 'coin') mesh(body, 'coin', () => new THREE.CylinderGeometry(.26, .26, .05, 28).rotateX(Math.PI / 2), 0xffc933);
    else if (type === 'storm' || type === 'lance') {
      const len = type === 'lance' ? 1 : .65, c = type === 'lance' ? 0x2ec4b6 : 0x7c4dff;
      box(body, len, .14, .1, c); box(body, len * .5, .05, .05, 0x222233, len * .6); box(body, .12, .28, .09, 0x222233, -len * .2, -.18); box(body, .2, .08, .11, 0x7df9ff, .05, .11);
    } else { // player hologram
      const color = type === 'mate' ? 0x4ade80 : 0xff3b6b, o = { transparent: true, opacity: .65 };
      body.scale.setScalar(1.5);
      mesh(body, 'torso', () => new THREE.CapsuleGeometry(.24, .55, 4, 12), color, 0, 0, 0, o);
      mesh(body, 'head', () => new THREE.SphereGeometry(.18, 16, 12), color, 0, .7, 0, o);
    }
    const ring = mesh(root, 'ring', () => new THREE.TorusGeometry(.45, .02, 8, 40).rotateX(Math.PI / 2), type === 'foe' ? 0xff3b6b : 0x7df9ff);
    ring.position.y = type === 'foe' || type === 'mate' ? -.65 : -.4;
    root.userData = { body };
    return root;
  };
  return { build, dispose: () => [...Object.values(geo), ...Object.values(mat)].forEach((r) => r.dispose()) };
}

export default function ArScene({ items, others, shot, hits, orient, aimApi, quality = 'medium', video, stats }) {
  const host = useRef(null), data = useRef({});
  data.current = { items, others, shot, hits };

  useEffect(() => {
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ alpha: true, antialias: QUALITY[quality].antialias, powerPreference: 'high-performance' }); } catch { return undefined; }
    renderer.setPixelRatio(Math.min(devicePixelRatio, QUALITY[quality].ratio));
    const level = QUALITY[quality];
    const shadowGeo = new THREE.PlaneGeometry(1.2, 1.2).rotateX(-Math.PI / 2), soft = document.createElement('canvas');
    soft.width = soft.height = 64;
    { const x = soft.getContext('2d'), g = x.createRadialGradient(32, 32, 4, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }
    const shadowTex = new THREE.CanvasTexture(soft), shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
    host.current.appendChild(renderer.domElement);
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(52, 1, .1, 100), kit = makeKit();
    const sky = new THREE.HemisphereLight(0xffffff, 0x444444, 2), sun = new THREE.DirectionalLight(0xffffff, 1.2);
    sun.position.set(1, 3, 1); scene.add(sky, sun, camera);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // light and reflections are measured from the live camera picture
    const probe = document.createElement('canvas'); probe.width = 32; probe.height = 16;
    const pen = probe.getContext('2d', { willReadFrequently: true }), probeTex = new THREE.CanvasTexture(probe);
    probeTex.mapping = THREE.EquirectangularReflectionMapping; probeTex.colorSpace = THREE.SRGBColorSpace;
    const pmrem = level.shadows ? new THREE.PMREMGenerator(renderer) : null;
    let env = null, lit = -1e9, frames = 0, counted = performance.now(), slow = 0;
    const relight = () => {
      const v = video?.current;
      if (!v?.videoWidth) return;
      pen.drawImage(v, 0, 0, 32, 16);
      const m = measureLight(pen.getImageData(0, 0, 32, 16).data);
      const tint = (c) => .6 + .4 * Math.min(1.4, c / Math.max(m.level, .05));
      sky.color.setRGB(tint(m.r), tint(m.g), tint(m.b)); sky.intensity = .5 + m.level * 2.6; sun.intensity = .2 + m.level * 1.6;
      renderer.toneMappingExposure = .7 + m.level * .7;
      if (pmrem) { probeTex.needsUpdate = true; const next = pmrem.fromEquirectangular(probeTex); env?.dispose(); env = next; scene.environment = env.texture; scene.environmentIntensity = .5; }
      stats.current.light = m.level;
    };
    // size from the element itself, so rotation, fullscreen and the address bar cannot skew the aim
    const view = { width: 1, height: 1 };
    const resize = () => {
      view.width = host.current.clientWidth || 1; view.height = host.current.clientHeight || 1;
      renderer.setSize(view.width, view.height); camera.aspect = view.width / view.height; camera.updateProjectionMatrix();
    };
    const sizes = new ResizeObserver(resize); sizes.observe(host.current); resize();
    const boltGeo = new THREE.SphereGeometry(.05, 10, 8), boltMat = new THREE.MeshBasicMaterial({ color: 0x9ffcff });
    const sparkGeo = new THREE.OctahedronGeometry(.06), sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
    const things = new Map(), fx = [];
    // only opponents drawn right now can be hit; the hitbox is the visible figure, not its label or ring
    const foes = () => [...things].filter(([, t]) => t.type === 'foe').map(([key, t]) => ({ id: key.slice(1), object: t.obj.userData.body }));
    aimApi.current = {
      view: () => ({ ...view, rect: host.current.getBoundingClientRect() }),
      pick: (point, tolerance) => pickTarget(point, foes(), camera, view, tolerance),
      boxes: () => foes().map((f) => ({ id: f.id, rect: screenRect(f.object, camera, view) })).filter((f) => f.rect),
    };
    const target = new THREE.Quaternion(), euler = new THREE.Euler(), back = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), twist = new THREE.Quaternion();
    const zAxis = new THREE.Vector3(0, 0, 1), aim = new THREE.Vector3(), rad = Math.PI / 180;
    let shots = data.current.shot, hitCount = data.current.hits, last = performance.now(), raf = 0, first = true;

    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(.05, (now - last) / 1000); last = now;
      const o = orient.current, D = data.current, v = video?.current;
      if (v?.videoWidth) {
        const fov = matchedFov(v.videoWidth, v.videoHeight, view.width, view.height, stats.current.longFov);
        if (Math.abs(fov - camera.fov) > .05) { camera.fov = fov; camera.updateProjectionMatrix(); }
      }
      if (now - lit > 700) { lit = now; relight(); }
      frames += 1;
      if (now - counted >= 1000) {
        stats.current.fps = Math.round((frames * 1000) / (now - counted)); stats.current.calls = renderer.info.render.calls;
        frames = 0; counted = now;
        // a struggling or hot phone gets a lighter picture instead of a stuttering one
        slow = stats.current.fps < 24 ? slow + 1 : 0;
        if (slow === 4 && renderer.getPixelRatio() > 1) { renderer.setPixelRatio(1); resize(); }
      }
      if (o) {
        euler.set(o.beta * rad, o.alpha * rad, -o.gamma * rad, 'YXZ');
        target.setFromEuler(euler).multiply(back).multiply(twist.setFromAxisAngle(zAxis, -(window.screen.orientation?.angle || 0) * rad));
        // steady when nearly still, quick when the phone really turns
        camera.quaternion.slerp(target, first ? 1 : 1 - Math.exp(-dt * (7 + camera.quaternion.angleTo(target) * 120))); first = false;
      }
      const wanted = [
        ...D.items.map((i) => ({ key: `i${i.id}`, type: i.type, bearing: i.bearing, distance: i.distance, y: -.95, text: `${i.distance} m`, color: '#fff' })),
        ...D.others.filter((p) => p.bearing !== null && !p.down).map((p) => ({ key: `p${p.id}`, type: p.mate ? 'mate' : 'foe', bearing: p.bearing, distance: p.distance, y: -.35, text: `${p.name} ♥${p.health}`, color: p.mate ? '#4ade80' : '#ff8fa5' })),
      ];
      for (const w of wanted) {
        // true distance is squeezed into 2 to 14 scene metres so far things stay visible
        const d = 2 + Math.min(w.distance, 60) * .2, x = Math.sin(w.bearing * rad) * d, z = -Math.cos(w.bearing * rad) * d;
        let t = things.get(w.key);
        if (!t || t.type !== w.type) {
          if (t) { scene.remove(t.obj); drop(t.tag); }
          t = { type: w.type, obj: kit.build(w.type), text: '', tag: null, born: now };
          t.obj.position.set(x, w.y, z); scene.add(t.obj); things.set(w.key, t);
          if (level.shadows) { const sh = new THREE.Mesh(shadowGeo, shadowMat); sh.position.y = -1.4 - w.y; t.obj.add(sh); }
        }
        if (t.text !== w.text) {
          if (t.tag) { t.obj.remove(t.tag); drop(t.tag); }
          t.tag = label(w.text, w.color); t.tag.position.y = w.type === 'mate' || w.type === 'foe' ? 1.15 : .55; t.obj.add(t.tag); t.text = w.text;
        }
        const k = 1 - Math.exp(-dt * 4);
        t.obj.position.x += (x - t.obj.position.x) * k; t.obj.position.z += (z - t.obj.position.z) * k;
        t.obj.scale.setScalar(Math.min(1, (now - t.born) / 350));
        const body = t.obj.userData.body;
        if (w.type === 'mate' || w.type === 'foe') body.lookAt(0, t.obj.position.y, 0);
        else { body.rotation.y += dt * 1.8; body.position.y = Math.sin(now / 400 + d) * .09; }
      }
      for (const [key, t] of things) if (!wanted.some((w) => w.key === key)) { scene.remove(t.obj); drop(t.tag); things.delete(key); }
      camera.getWorldDirection(aim);
      if (D.shot !== shots) {
        shots = D.shot;
        const b = new THREE.Mesh(boltGeo, boltMat);
        b.scale.set(1, 1, 5); b.position.set(.35, -.3, -.8).applyQuaternion(camera.quaternion); b.lookAt(aim.clone().multiplyScalar(12));
        scene.add(b); fx.push({ m: b, v: aim.clone().multiplyScalar(12).sub(b.position).multiplyScalar(4), life: .25 });
      }
      if (D.hits !== hitCount) {
        hitCount = D.hits;
        for (let i = 0; i < level.sparks; i++) {
          const s = new THREE.Mesh(sparkGeo, sparkMat);
          s.position.copy(aim).multiplyScalar(5); scene.add(s);
          fx.push({ m: s, v: new THREE.Vector3(Math.random() - .5, Math.random() - .3, Math.random() - .5).multiplyScalar(6), life: .45 });
        }
      }
      for (let i = fx.length - 1; i >= 0; i--) {
        const f = fx[i]; f.life -= dt; f.m.position.addScaledVector(f.v, dt);
        if (f.life <= 0) { scene.remove(f.m); fx.splice(i, 1); }
      }
      things.forEach((t) => { t.obj.visible = !!o; }); // no tracking yet: show nothing rather than guess
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf); sizes.disconnect(); aimApi.current = null;
      things.forEach((t) => drop(t.tag)); kit.dispose(); boltGeo.dispose(); boltMat.dispose(); sparkGeo.dispose(); sparkMat.dispose(); shadowGeo.dispose(); shadowMat.dispose(); shadowTex.dispose(); probeTex.dispose(); env?.dispose(); pmrem?.dispose();
      renderer.dispose(); renderer.domElement.remove();
    };
  }, [orient, quality]);

  return <div ref={host} className="shoot-view" />;
}
