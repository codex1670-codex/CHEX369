// Circuit Race drawn in real 3D. It only reads the game state, so rules and controls are unchanged.
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { pbrTextures, pbrMaterial, addEnvironment, instancedRing, lightShafts, createPipeline, disposeScene } from './kit.js';
import { fxLevel } from './quality.js';
import { createFrameGate } from '../../perf/perfProfile.js';

const S = 1 / 16; // game pixels -> world units

export function startCircuit3D(host, stateRef, CR, follow) {
  const level = fxLevel();
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0a2a);
  scene.fog = new THREE.Fog(0x0b0a2a, 25, 70);
  const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 120);
  const env = addEnvironment(renderer, scene, 0.25);
  const maps = pbrTextures();
  Object.values(maps).forEach((t) => t.repeat.set(1, 1));
  scene.add(new THREE.HemisphereLight(0xcfd6ff, 0x203018, 0.8));
  const sun = new THREE.DirectionalLight(0xffe2b0, 1.1); sun.position.set(8, 14, 4); scene.add(sun);

  const add = (geo, mat, y = 0) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; scene.add(m); return m; };
  const ground = add(new THREE.PlaneGeometry(120, 120), pbrMaterial(maps, 0x1f6b3a, { metalness: 0, roughness: 1 }), -0.02);
  ground.rotation.x = -Math.PI / 2;

  // track: a flat ring between the inner and outer ellipses
  const oval = (r, path) => { path.absellipse(0, 0, r[0] * S, r[1] * S, 0, Math.PI * 2); return path; };
  const shape = oval(CR.outer, new THREE.Shape());
  shape.holes.push(oval(CR.inner, new THREE.Path()));
  const road = add(new THREE.ShapeGeometry(shape, 96), pbrMaterial(maps, 0x35324a, { metalness: 0.2 }), 0.01);
  road.rotation.x = Math.PI / 2; road.material.side = THREE.DoubleSide;
  if (level !== 'off') { // rain-slick road: a mirror just under a see-through asphalt layer
    const mirror = new Reflector(new THREE.ShapeGeometry(shape, 96), { textureWidth: 512, textureHeight: 512, color: 0x777799 });
    mirror.rotation.x = -Math.PI / 2; mirror.position.y = 0.004; scene.add(mirror);
    Object.assign(road.material, { transparent: true, opacity: 0.7 });
  }

  // instanced kerbs and glowing posts along both edges
  const o = new THREE.Object3D(), c = new THREE.Color();
  const edge = (radius, geo, mat, count, y, colors) => {
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    for (let i = 0; i < count; i++) {
      const t = (i / count) * Math.PI * 2, x = radius[0] * S * Math.cos(t), z = radius[1] * S * Math.sin(t);
      o.position.set(x, y, z);
      o.rotation.set(0, -Math.atan2(radius[1] * Math.cos(t), -radius[0] * Math.sin(t)), 0);
      o.updateMatrix(); mesh.setMatrixAt(i, o.matrix);
      if (colors) mesh.setColorAt(i, c.set(colors[i % colors.length]));
    }
    scene.add(mesh);
  };
  const kerb = new THREE.BoxGeometry(0.55, 0.14, 0.24), paint = new THREE.MeshStandardMaterial({ roughness: 0.4 });
  edge(CR.outer, kerb, paint, 120, 0.07, ['#ff3d5e', '#ffffff']);
  edge(CR.inner, kerb, paint.clone(), 64, 0.07, ['#ff3d5e', '#ffffff']);
  edge(CR.outer.map((v) => v + 14), new THREE.SphereGeometry(0.16, 12, 8),
    new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x38d9ff, emissiveIntensity: 1.8 }), 40, 0.9);

  scene.add(instancedRing(new THREE.BoxGeometry(1, 1, 1), pbrMaterial(maps, 0x6a5acd),
    { count: 130, inner: 24, outer: 42, minH: 2, maxH: 9, width: 1.4 }));
  const time = { value: 0 };
  if (level !== 'off') scene.add(lightShafts(0x8a5cff, [[-14, -16, -0.15], [0, -19, 0], [14, -16, 0.15]], time));

  const line = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.5 });
  for (let y = -CR.outer[1] + 6; y < -CR.inner[1]; y += 10) add(new THREE.BoxGeometry(0.3, 0.02, 0.3), line, 0.04).position.z = y * S;

  const cars = stateRef.current.cars.map((car) => {
    const g = new THREE.Group();
    const part = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); g.add(m); };
    const body = new THREE.MeshStandardMaterial({ color: car.color, metalness: 0.7, roughness: 0.25 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x101018, roughness: 0.5 });
    const light = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff2244, emissiveIntensity: 1.6 });
    part(1.3, 0.28, 0.7, body, 0, 0.3, 0); part(0.6, 0.25, 0.55, dark, -0.1, 0.55, 0); part(0.15, 0.08, 0.8, body, -0.65, 0.58, 0);
    for (const x of [-0.42, 0.42]) for (const z of [-0.4, 0.4]) part(0.34, 0.34, 0.18, dark, x, 0.17, z);
    for (const z of [-0.22, 0.22]) part(0.04, 0.09, 0.18, light, -0.67, 0.32, z);
    scene.add(g);
    return g;
  });

  const pipe = level === 'off' ? null : createPipeline(renderer, scene, camera, { strength: 0.45, threshold: 0.95 });
  const resize = () => {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight), ratio = Math.min(window.devicePixelRatio || 1, 1.25);
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); pipe?.setSize(w, h, ratio);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize); ro.observe(host); resize();

  const gate = createFrameGate(), want = new THREE.Vector3();
  let raf = 0, first = true;
  const loop = (t) => {
    raf = requestAnimationFrame(loop);
    const dt = gate(t);
    if (!dt || document.hidden) return;
    time.value += dt;
    const list = stateRef.current.cars;
    list.forEach((car, i) => { cars[i].position.set((car.x - CR.cx) * S, 0, (car.y - CR.cy) * S); cars[i].rotation.y = -car.h; });
    if (follow >= 0) { // chase camera behind your car
      const car = list[follow], p = cars[follow].position;
      want.set(p.x - Math.cos(car.h) * 4.5, 2.8, p.z - Math.sin(car.h) * 4.5);
      if (first) camera.position.copy(want); else camera.position.lerp(want, Math.min(1, dt * 6));
      camera.lookAt(p.x + Math.cos(car.h) * 2.5, 0.4, p.z + Math.sin(car.h) * 2.5);
    } else { // two players on one screen: see the whole track
      const far = Math.max(1, 1.35 / camera.aspect);
      camera.position.set(0, 17 * far, 15 * far); camera.lookAt(0, 0, 1);
    }
    first = false;
    if (pipe) pipe.render(); else renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(raf); ro.disconnect(); pipe?.dispose(); disposeScene(scene);
    Object.values(maps).forEach((m) => m.dispose());
    env.dispose(); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
  };
}
