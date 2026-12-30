// The animated 3D arena drawn behind every game.
import * as THREE from 'three';
import { pbrTextures, pbrMaterial, addEnvironment, instancedRing, reflectiveFloor, lightShafts, createPipeline, disposeScene } from './kit.js';
import { createFrameGate } from '../../perf/perfProfile.js';

const THEMES = {
  Card: ['#06261f', '#1fd1a0', '#ffc83d'],
  Racing: ['#1c0a12', '#ff3d6e', '#38d9ff'],
  Arcade: ['#100a30', '#8a5cff', '#2af5d0'],
  Puzzle: ['#071a33', '#2aa7ff', '#b58cff'],
  Party: ['#240b2e', '#ff5cc8', '#ffd23d'],
  Board: ['#14100c', '#d9a14a', '#6fb8ff'],
};

export function startStage(host, category, level) {
  const [bg, a, b] = THEMES[category] || THEMES.Arcade;
  const ultra = level === 'ultra';
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(bg);
  scene.fog = new THREE.Fog(bg, 12, 34);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 60);
  const env = addEnvironment(renderer, scene);
  const maps = pbrTextures();
  const time = { value: 0 };

  scene.add(new THREE.HemisphereLight(0xdfe4ff, 0x201030, 0.8));
  const lamp = (color, x) => { const l = new THREE.PointLight(color, 60, 30); l.position.set(x, 4, -2); scene.add(l); };
  lamp(a, -6); lamp(b, 6);

  scene.add(reflectiveFloor(maps, { resolution: ultra ? 512 : 256, color: new THREE.Color(bg).multiplyScalar(2) }));
  scene.add(instancedRing(new THREE.BoxGeometry(1, 1, 1), pbrMaterial(maps, 0x6a5acd),
    { count: ultra ? 220 : 110, inner: 8, outer: 24, minH: 0.5, maxH: 6, width: 0.7 }));
  const glow = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveIntensity: 1 });
  // instance colour tints the glow as well as the surface
  glow.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n totalEmissiveRadiance *= vColor.rgb * 2.2;\n#endif'); };
  const shards = instancedRing(new THREE.OctahedronGeometry(0.5), glow,
    { count: ultra ? 70 : 36, inner: 6, outer: 18, minH: 0.2, maxH: 1.6, width: 0.3, seed: 23, colors: [a, b] });
  scene.add(shards);
  scene.add(lightShafts(a, [[-7, -9, -0.18], [-2, -13, -0.06]], time));
  scene.add(lightShafts(b, [[3, -13, 0.07], [8, -9, 0.19]], time));

  const pipe = createPipeline(renderer, scene, camera, { strength: ultra ? 0.8 : 0.6 });
  const resize = () => {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    const ratio = Math.min(window.devicePixelRatio || 1, ultra ? 1.25 : 0.85); // background only, keep it cheap
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); pipe.setSize(w, h, ratio);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize); ro.observe(host); resize();

  // Capped at 30 FPS so the game in front keeps the frame budget.
  const gate = createFrameGate(() => 30);
  let raf = 0;
  const loop = (t) => {
    raf = requestAnimationFrame(loop);
    const dt = gate(t);
    if (!dt || document.hidden) return;
    if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) time.value += Math.min(dt, 0.1);
    camera.position.set(Math.sin(time.value * 0.08) * 2.5, 3.2, 10);
    camera.lookAt(0, 1.8, -3);
    shards.position.y = 0.3 + Math.sin(time.value * 0.7) * 0.25;
    shards.rotation.y = time.value * 0.03;
    pipe.render();
  };
  raf = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(raf); ro.disconnect(); pipe.dispose(); disposeScene(scene);
    Object.values(maps).forEach((m) => m.dispose());
    env.dispose(); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
  };
}
