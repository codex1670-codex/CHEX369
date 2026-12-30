// Turns any 2D game canvas into a live 3D board: one instanced PBR block per sampled pixel.
// The most common colour is the floor; everything else stands up and glows. Game logic is untouched.
import * as THREE from 'three';
import { pbrTextures, pbrMaterial, addEnvironment, reflectiveFloor, lightShafts, createPipeline, disposeScene } from './kit.js';
import { fxLevel } from './quality.js';
import { createFrameGate } from '../../perf/perfProfile.js';

export function startVoxel3D(host, source) {
  const ultra = fxLevel() === 'ultra', fancy = fxLevel() !== 'off';
  const cols = ultra ? 160 : 128, rows = Math.round(cols * source.height / source.width), n = cols * rows;
  const sample = document.createElement('canvas');
  sample.width = cols; sample.height = rows;
  const ctx = sample.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no 2d context');

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x080620);
  const camera = new THREE.PerspectiveCamera(30, source.width / source.height, 1, 2000);
  const env = addEnvironment(renderer, scene, 0.3);
  const maps = pbrTextures(64);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x302060, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(-40, 50, 80); scene.add(sun);

  const geo = new THREE.BoxGeometry(0.98, 0.98, 1); geo.translate(0, 0, 0.5);
  const mat = pbrMaterial(maps, 0xffffff, { metalness: 0.25, roughness: 0.8 });
  const blocks = new THREE.InstancedMesh(geo, mat, n);
  blocks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(blocks);
  // wet-metal floor: pieces are mirrored in it
  const floorPlane = reflectiveFloor(maps, { size: 16, resolution: fancy ? (ultra ? 768 : 512) : 0, opacity: 0.6 });
  floorPlane.rotation.x = Math.PI / 2; floorPlane.scale.setScalar(Math.max(cols, rows) / 12);
  scene.add(floorPlane);
  const floorSkin = floorPlane.children[floorPlane.children.length - 1].material;
  const time = { value: 0 };
  if (fancy) {
    const shafts = lightShafts(0x9a7bff, [[-6, 0, -0.5], [6, 0, 0.5]], time);
    shafts.scale.setScalar(cols / 26); shafts.position.set(0, -rows * 0.3, 22);
    scene.add(shafts);
  }

  // a gentle tilt shows depth while touches on the 2D canvas underneath still line up closely
  const dist = (rows / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  camera.position.set(0, -(dist + 4) * 0.34, (dist + 4) * 0.97); camera.lookAt(0, 0, 0); // about 19 degrees of tilt, enough to show the sides

  const pipe = fancy ? createPipeline(renderer, scene, camera, { strength: 0.45, threshold: 0.9 }) : null;
  const resize = () => {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight), ratio = Math.min(window.devicePixelRatio || 1, 1.25);
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); pipe?.setSize(w, h, ratio);
  };
  const ro = new ResizeObserver(resize); ro.observe(host); resize();

  const o = new THREE.Object3D(), color = new THREE.Color();
  const heights = new Float32Array(n), counts = new Uint16Array(4096);
  const gate = createFrameGate();
  let raf = 0;
  const loop = (t) => {
    raf = requestAnimationFrame(loop);
    const dt = gate(t);
    if (!dt || document.hidden) return;
    time.value += dt;
    ctx.drawImage(source, 0, 0, cols, rows);
    const px = ctx.getImageData(0, 0, cols, rows).data;
    counts.fill(0);
    let floor = 0;
    for (let i = 0; i < n; i++) {
      const k = ((px[i * 4] >> 4) << 8) | ((px[i * 4 + 1] >> 4) << 4) | (px[i * 4 + 2] >> 4);
      if (++counts[k] > counts[floor]) floor = k;
    }
    const fr = (floor >> 8) * 16 + 8, fg = ((floor >> 4) & 15) * 16 + 8, fb = (floor & 15) * 16 + 8;
    floorSkin.color.setRGB(fr / 255, fg / 255, fb / 255, THREE.SRGBColorSpace);
    for (let i = 0; i < n; i++) {
      const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
      const diff = Math.min(1, (Math.abs(r - fr) + Math.abs(g - fg) + Math.abs(b - fb)) / 260);
      const target = diff < 0.12 ? 0 : 1.5 + diff * 11;
      heights[i] += (target - heights[i]) * Math.min(1, dt * 18); // smooth rise and fall
      o.position.set((i % cols) - cols / 2 + 0.5, rows / 2 - Math.floor(i / cols) - 0.5, 0);
      const show = heights[i] > 0.2 ? 1 : 0; // floor cells are hidden so the mirror shows
      o.scale.set(show, show, heights[i] + 0.01); o.updateMatrix();
      blocks.setMatrixAt(i, o.matrix);
      color.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
      if (diff < 0.12) color.multiplyScalar(0.45); // darker floor
      else if (diff > 0.6) color.multiplyScalar(1.5); // bright pieces cross the bloom threshold
      blocks.setColorAt(i, color);
    }
    blocks.instanceMatrix.needsUpdate = true;
    blocks.instanceColor.needsUpdate = true;
    if (pipe) pipe.render(); else renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(raf); ro.disconnect(); pipe?.dispose(); disposeScene(scene);
    Object.values(maps).forEach((m) => m.dispose());
    env.dispose(); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
  };
}
