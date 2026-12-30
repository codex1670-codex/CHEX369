// Smooth 3D view of the canvas games: each drawn shape becomes an instanced PBR object on a mirror floor.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { pbrTextures, pbrMaterial, addEnvironment, reflectiveFloor, lightShafts, createPipeline, disposeScene } from './kit.js';
import { recordShapes } from './record.js';
import { fxLevel } from './quality.js';
import { createFrameGate } from '../../perf/perfProfile.js';

const MAX = 160;

export function startShapes3D(host, source) {
  const fancy = fxLevel() !== 'off', W = source.width, H = source.height;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  host.appendChild(renderer.domElement);
  const record = recordShapes(source);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x080620);
  const camera = new THREE.PerspectiveCamera(30, W / H, 1, 6000);
  const env = addEnvironment(renderer, scene, 0.5);
  const maps = pbrTextures();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x302060, 1.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(-200, 250, 400); scene.add(sun);

  const floor = reflectiveFloor(maps, { size: 16, resolution: fancy ? 512 : 0, opacity: 0.8 });
  floor.rotation.x = Math.PI / 2; floor.scale.setScalar(Math.max(W, H) / 11); floor.position.z = -3; scene.add(floor);
  const floorSkin = floor.children[floor.children.length - 1].material;
  floorSkin.map = null; floorSkin.normalScale.set(0.08, 0.08); floorSkin.roughnessMap = null; floorSkin.metalnessMap = null; floorSkin.metalness = 0.3; // calm floor so pieces stand out
  const time = { value: 0 };
  if (fancy) {
    const shafts = lightShafts(0x9a7bff, [[-6, 0, -0.5], [6, 0, 0.5]], time);
    shafts.scale.setScalar(W / 18); shafts.position.set(0, -H * 0.2, 120); scene.add(shafts);
  }

  // one instanced mesh per kind of object
  const gloss = pbrMaterial(maps, 0xffffff, { metalness: 0.35, roughness: 0.55, normalScale: new THREE.Vector2(0.25, 0.25) });
  const glow = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pool = (geo, mat) => { const m = new THREE.InstancedMesh(geo, mat, MAX); m.frustumCulled = false; scene.add(m); return m; };
  const upright = (g) => g.rotateX(Math.PI / 2);
  const pools = {
    box: pool(new RoundedBoxGeometry(1, 1, 1, 4, 0.18), gloss),
    ball: pool(new THREE.SphereGeometry(0.5, 32, 20), gloss),
    pipe: pool(new THREE.CylinderGeometry(0.5, 0.5, 1, 32), gloss),
    cone: pool(new THREE.ConeGeometry(0.5, 1, 20).rotateZ(-Math.PI / 2), gloss),
    wheel: pool(upright(new THREE.CylinderGeometry(0.5, 0.5, 1, 18)).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x111118, roughness: 0.6 })),
    light: pool(new THREE.SphereGeometry(0.5, 16, 10), glow),
  };

  const dist = (H / 2) / Math.tan(THREE.MathUtils.degToRad(15)) * 1.04;
  camera.position.set(0, -dist * 0.34, dist * 0.95); camera.lookAt(0, 0, 0);
  const pipe = fancy ? createPipeline(renderer, scene, camera, { strength: 0.4, threshold: 0.92 }) : null;
  const resize = () => {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight), ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); pipe?.setSize(w, h, ratio);
  };
  const ro = new ResizeObserver(resize); ro.observe(host); resize();

  const o = new THREE.Object3D(), color = new THREE.Color();
  const put = (name, x, y, z, sx, sy, sz, css) => {
    const m = pools[name], i = m.count;
    if (i >= MAX) return;
    o.position.set(x - W / 2, H / 2 - y, z); o.scale.set(sx, sy, sz); o.updateMatrix();
    m.setMatrixAt(i, o.matrix); m.setColorAt(i, color.setStyle(css)); m.count = i + 1;
  };
  const labels = document.createElement('div');
  labels.className = 'gx-labels'; host.appendChild(labels);

  const draw = () => {
    Object.values(pools).forEach((m) => { m.count = 0; });
    const solids = [];
    floorSkin.color.setStyle(record.scene.floor);
    for (const s of record.scene.shapes) {
      const rgba = s.color.startsWith('rgba') ? s.color.match(/[\d.]+/g).map(Number) : null;
      const faint = rgba && rgba[3] < 0.3, shade = rgba && !faint && rgba[0] + rgba[1] + rgba[2] < 60;
      if (faint) continue; // checkerboard and other faint floor markings
      const css = rgba ? `rgb(${rgba[0]},${rgba[1]},${rgba[2]})` : s.color;
      const under = solids.findLast((b) => Math.abs(s.x - b.x) < b.w / 2 && Math.abs(s.y - b.y) < b.h / 2 && s.w < b.w);
      const base = under ? under.top - 1 : 0, d = Math.max(3, Math.min(s.w, s.h, 40) * 0.7);
      let top = base + d;
      if (shade) { top = base + 12; put('box', s.x, s.y, base + 6, s.w, s.h, 12, '#141428'); } // car cabin and windows
      else if (s.type === 'ball') { top = base + s.w; put('ball', s.x, s.y, base + s.w / 2, s.w, s.h, s.w, css); }
      else if (s.type === 'cone') put('cone', s.x, s.y, base + s.h, s.w * 1.6, s.h, s.h, css);
      else if (s.h > s.w * 2.2 && s.w > 30) put('pipe', s.x, s.y, s.w / 2, s.w, s.h, s.w, css);
      else if (css === '#ffffff' && s.w < 20 && under) put('light', s.x, s.y, base + 2, s.w, s.h, 6, css);
      else {
        put('box', s.x, s.y, base + d / 2 + (s.w > 30 && s.h > s.w * 1.3 ? 6 : 0), s.w, s.h, d, css);
        if (s.w > 30 && s.h > s.w * 1.3) { // a car: add wheels
          top += 6;
          for (const dx of [-0.5, 0.5]) for (const dy of [-0.3, 0.3]) put('wheel', s.x + dx * s.w, s.y + dy * s.h, 9, 9, 18, 18, '#222230');
        }
      }
      solids.push({ x: s.x, y: s.y, w: s.w, h: s.h, top });
    }
    Object.values(pools).forEach((m) => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
    const k = host.clientWidth / W;
    labels.replaceChildren(...record.scene.texts.map((t) => {
      const el = document.createElement('span');
      el.textContent = t.text;
      el.style.cssText = `left:${(t.x / W) * 100}%;top:${((t.y - t.size) / H) * 100}%;font-size:${t.size * k}px`;
      return el;
    }));
  };

  const gate = createFrameGate();
  let raf = 0;
  const loop = (t) => {
    raf = requestAnimationFrame(loop);
    const dt = gate(t);
    if (!dt || document.hidden) return;
    time.value += dt;
    draw();
    if (pipe) pipe.render(); else renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(raf); ro.disconnect(); record.stop(); pipe?.dispose(); disposeScene(scene);
    Object.values(maps).forEach((m) => m.dispose());
    env.dispose(); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove(); labels.remove();
  };
}
