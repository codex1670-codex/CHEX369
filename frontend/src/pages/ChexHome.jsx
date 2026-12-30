import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { XREstimatedLight } from 'three/examples/jsm/webxr/XREstimatedLight.js';
import { api } from '../api.js';

const mat = (color, roughness = 0.8, extra) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
// Scanned-quality glTF models: [file, real height in metres]
const MODELS = { sofa: ['GlamVelvetSofa', 0.85], chair: ['SheenChair', 0.95], plant: ['DiffuseTransmissionPlant', 0.8] };
const cache = {};
function addModel(g, d) {
  const [file, height] = MODELS[d.type];
  cache[file] ||= new GLTFLoader().loadAsync(`/chexverse/${file}.glb`);
  cache[file].then(({ scene }) => {
    if (!g.parent) return; // redrawn while loading
    const m = scene.clone(true), box = new THREE.Box3().setFromObject(m), k = height / (box.max.y - box.min.y), c = box.getCenter(new THREE.Vector3());
    m.scale.multiplyScalar(k); m.position.sub(c).multiplyScalar(k); m.position.y = (m.position.y + (c.y - box.min.y) * k);
    m.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true; o.userData.shared = true;
      if (d.color !== '#ffffff') { o.material = o.material.clone(); o.material.color.set(d.color); o.userData.tinted = true; }
    });
    g.add(m);
  }).catch(() => { delete cache[file]; });
}
function build(d) {
  const g = new THREE.Group();
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const box = (w, h, l, m, x, y, z) => add(new THREE.BoxGeometry(w, h, l), m, x, y, z);
  const main = mat(d.color), dark = mat('#2b211b', 0.45);
  if (MODELS[d.type]) addModel(g, d);
  else if (d.type === 'table') {
    box(1.1, 0.05, 0.6, mat(d.color, 0.35), 0, 0.45, 0);
    for (const x of [-0.5, 0.5]) for (const z of [-0.25, 0.25]) box(0.05, 0.43, 0.05, dark, x, 0.215, z);
  } else if (d.type === 'tv') {
    box(1.2, 0.69, 0.04, mat('#050506', 0.12, { metalness: 0.6 }), 0, 0.79, 0);
    box(0.08, 0.42, 0.04, dark, 0, 0.23, -0.02); box(0.5, 0.025, 0.25, dark, 0, 0.012, 0);
  } else {
    const metal = mat('#777777', 0.25, { metalness: 1 });
    add(new THREE.CylinderGeometry(0.16, 0.18, 0.03, 32), metal, 0, 0.015, 0);
    add(new THREE.CylinderGeometry(0.015, 0.015, 1.4, 12), metal, 0, 0.72, 0);
    const shade = add(new THREE.CylinderGeometry(0.14, 0.22, 0.28, 32, 1, true), mat('#f1e6d0', 0.9, { side: THREE.DoubleSide, emissive: d.color, emissiveIntensity: d.on ? 0.8 : 0 }), 0, 1.45, 0);
    shade.castShadow = false;
    if (d.on) { const light = new THREE.PointLight(d.color, d.power, 6, 2); light.position.y = 1.43; light.castShadow = true; g.add(light); }
  }
  g.position.set(d.x, d.y, d.z); g.rotation.y = d.ry; g.scale.setScalar(d.s); g.userData.id = d.id;
  return g;
}
const free = (o) => o.traverse((c) => {
  if (!c.userData.shared) { c.geometry?.dispose(); c.material?.dispose(); } else if (c.userData.tinted) c.material.dispose();
  c.shadow?.dispose();
});
const Logo = () => (
  <svg width="56" height="56" viewBox="0 0 64 64" aria-hidden="true">
    <defs><linearGradient id="cv" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#22d3c5" /><stop offset="1" stopColor="#7c3aed" /></linearGradient></defs>
    <rect width="64" height="64" rx="16" fill="url(#cv)" />
    <path d="M32 14 47 23v18L32 50 17 41V23zM17 23l15 9 15-9M32 32v18" fill="none" stroke="#fff" strokeWidth="3" strokeLinejoin="round" />
    <ellipse cx="32" cy="34" rx="27" ry="9" fill="none" stroke="#fff" strokeWidth="2" opacity=".6" transform="rotate(-18 32 34)" />
  </svg>
);

export default function ChexHome({ onBack }) {
  const overlay = useRef(null), xr = useRef(null), items = useRef([]);
  const [rooms, setRooms] = useState([]), [room, setRoom] = useState(null), [live, setLive] = useState(false);
  const [points, setPoints] = useState(0), [sel, setSel] = useState(null), [note, setNote] = useState('');

  useEffect(() => { api.home('/rooms').then((r) => setRooms(r.rooms)).catch((e) => setNote(e.message)); }, []);
  useEffect(() => () => { xr.current?.session.end().catch(() => {}); }, []);

  const draw = () => {
    const x = xr.current; if (!x) return;
    const sig = JSON.stringify(items.current);
    if (sig === x.sig) return;
    x.sig = sig;
    x.world.children.forEach(free); x.world.clear();
    items.current.forEach((d) => x.world.add(build(d)));
  };
  const load = async () => { items.current = (await api.home(`/rooms/${room.id}/items`)).items; draw(); };
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => load().catch((e) => setNote(e.message)), 3000);
    return () => clearInterval(t);
  }, [live, room]);

  const open = async (path, body) => {
    try { const { room: r } = await api.home(path, 'POST', body); setRoom(r); setRooms((l) => [...l.filter((x) => x.id !== r.id), r]); setNote(''); }
    catch (e) { setNote(e.message); }
  };

  const start = async () => {
    if (!(await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false))) return setNote('This device cannot run live AR. Use Chrome on an ARCore-supported Android phone, over HTTPS.');
    try {
      const session = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test', 'dom-overlay'], optionalFeatures: ['light-estimation', 'depth-sensing'], depthSensing: { usagePreference: ['gpu-optimized'], dataFormatPreference: ['unsigned-short', 'float32', 'luminance-alpha'] }, domOverlay: { root: overlay.current } });
      const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
      renderer.xr.enabled = true; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      const estimate = new XREstimatedLight(renderer);
      await renderer.xr.setSession(session);
      const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environmentIntensity = 0.7;
      const sun = new THREE.DirectionalLight('#ffffff', 1); sun.position.set(1, 4, 2); sun.castShadow = true; scene.add(sun);
      const room_env = scene.environment;
      estimate.addEventListener('estimationstart', () => { if (estimate.environment) scene.environment = estimate.environment; });
      estimate.addEventListener('estimationend', () => { scene.environment = room_env; });
      const world = new THREE.Group(); world.visible = false; scene.add(world);
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.35 }));
      floor.receiveShadow = true; floor.visible = false; scene.add(floor);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.07, 0.09, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial());
      ring.matrixAutoUpdate = false; ring.visible = false; scene.add(ring);
      const source = await session.requestHitTestSource({ space: await session.requestReferenceSpace('viewer') });
      const state = xr.current = { session, world, ring, scene, sun, marks: [] };
      session.addEventListener('select', () => {
        if (!ring.visible || state.marks.length > 1) return;
        const p = new THREE.Vector3().setFromMatrixPosition(ring.matrix);
        if (state.marks[0] && state.marks[0].distanceTo(p) < 0.5) return setNote('Pick a second point at least half a metre away.');
        state.marks.push(p); setPoints(state.marks.length); setNote('');
        if (state.marks.length === 2) {
          const [a, b] = state.marks;
          world.position.copy(a); world.rotation.y = Math.atan2(b.x - a.x, b.z - a.z); world.visible = true;
          floor.position.copy(a); floor.visible = true; draw();
        }
      });
      session.addEventListener('end', () => {
        world.children.forEach(free); renderer.setAnimationLoop(null); pmrem.dispose(); renderer.dispose();
        xr.current = null; setLive(false); setPoints(0); setSel(null);
      });
      renderer.setAnimationLoop((_, frame) => {
        const hit = frame?.getHitTestResults(source)[0];
        const pose = hit?.getPose(renderer.xr.getReferenceSpace());
        ring.visible = !!pose; if (pose) ring.matrix.fromArray(pose.transform.matrix);
        renderer.render(scene, camera);
      });
      setLive(true);
    } catch (e) { xr.current?.session.end(); setNote(`Could not start AR: ${e.message}`); }
  };

  const spot = () => {
    const { ring, world } = xr.current;
    if (!ring.visible) { setNote('Point the camera at the floor.'); return null; }
    const p = world.worldToLocal(new THREE.Vector3().setFromMatrixPosition(ring.matrix));
    return { x: p.x, y: p.y, z: p.z };
  };
  const save = async (d) => {
    try {
      const { id, version, ...data } = d;
      await api.home(`/rooms/${room.id}/items/${id}`, 'PUT', { ...data, version });
      setSel(id); setNote('Saved');
    } catch (e) { setNote(e.message); }
    await load().catch(() => {});
  };
  const addItem = (type) => { const p = spot(); if (p) save({ id: crypto.randomUUID(), version: 0, type, ...p, ry: 0, s: 1, color: type === 'lamp' ? '#ffd29a' : type === 'table' ? '#8a6a4a' : '#ffffff', on: true, power: 6 }); };
  const change = (patch) => { const d = items.current.find((i) => i.id === sel); if (d) save({ ...d, ...patch(d) }); };
  const remove = async () => { await api.home(`/rooms/${room.id}/items/${sel}`, 'DELETE').catch((e) => setNote(e.message)); setSel(null); load(); };
  const realign = () => { const x = xr.current; x.marks = []; x.world.visible = false; setPoints(0); };

  const rename = async () => {
    const name = window.prompt('New name', room.name);
    if (!name?.trim()) return;
    try {
      const r = await api.home(`/rooms/${room.id}`, 'PATCH', { name });
      setRooms((l) => l.map((x) => (x.id === room.id ? { ...x, name: r.name } : x))); setRoom({ ...room, name: r.name });
    } catch (e) { setNote(e.message); }
  };
  const destroy = async () => {
    if (!window.confirm(room.mine ? `Delete "${room.name}" and all its furniture for everyone?` : `Leave "${room.name}"?`)) return;
    try { await api.home(`/rooms/${room.id}`, 'DELETE'); setRooms((l) => l.filter((x) => x.id !== room.id)); setRoom(null); }
    catch (e) { setNote(e.message); }
  };
  const night = (on) => { const { scene, sun } = xr.current; sun.intensity = on ? 0.15 : 1; scene.environmentIntensity = on ? 0.2 : 0.7; };
  const current = items.current.find((i) => i.id === sel);
  const btn = { padding: '10px 14px', margin: 4, borderRadius: 12, border: 0, background: '#fff', color: '#111' };
  const B = (label, fn) => <button key={label} style={btn} onClick={fn}>{label}</button>;

  return (
    <div style={{ padding: 16 }}>
      {!live && <>
        {B('← Back', onBack)}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}><Logo /><h2>CHEXVERSE</h2></div>
        {B('New home', () => open('/rooms', { name: `Home ${rooms.length + 1}` }))}
        {B('Join with code', () => { const code = window.prompt('Home code'); if (code) open('/join', { code }); })}
        <div>{rooms.map((r) => B(`${room?.id === r.id ? '✓ ' : ''}${r.name}`, () => setRoom(r)))}</div>
        {room && <><p>Share code: <b>{room.code}</b>. Anyone with it can edit this home.</p>{B('Open camera', start)}
          {B('Copy code', () => navigator.clipboard.writeText(room.code).then(() => setNote('Code copied')))}
          {!!room.mine && B('Rename', rename)}
          {B(room.mine ? 'Delete home' : 'Leave home', destroy)}</>}
        <p style={{ fontSize: 12, opacity: 0.7 }}>Models: Sofa © 2021 Wayfair (CC BY 4.0), Plant © 2024 Darmstadt Graphics Group (CC BY 4.0), Chair by Wayfair (CC0). Resized in app; colours can be changed.</p>
        <p>{note}</p>
      </>}
      <div ref={overlay} style={live ? { position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' } : { display: 'none' }}>
        <div style={{ padding: 12, color: '#fff', textShadow: '0 1px 3px #000' }}>
          {points < 2 ? `Tap floor point ${points + 1} of 2. Use the same two fixed spots every visit (e.g. both sides of a doorway, left first).` : 'Aim at the floor, then add or move.'}
          <div>{note}</div>
        </div>
        <div style={{ padding: 8 }} ref={(el) => { if (el) el.onbeforexrselect = (e) => e.preventDefault(); }}>
          {points === 2 && <>
            <div>{['sofa', 'chair', 'table', 'lamp', 'plant', 'tv'].map((t) => B(`+ ${t}`, () => addItem(t)))}</div>
            <div>{items.current.map((i, n) => B(`${i.id === sel ? '✓ ' : ''}${i.type} ${n + 1}`, () => setSel(i.id)))}</div>
            {current && <div>
              {B('Move here', () => { const p = spot(); if (p) change(() => p); })}
              {B('Rotate', () => change((d) => ({ ry: d.ry + Math.PI / 8 })))}
              {B('Bigger', () => change((d) => ({ s: d.s * 1.1 })))}
              {B('Smaller', () => change((d) => ({ s: d.s / 1.1 })))}
              <input type="color" value={current.color} onChange={(e) => change(() => ({ color: e.target.value }))} />
              {current.type === 'lamp' && <>
                {B(current.on ? 'Light off' : 'Light on', () => change((d) => ({ on: !d.on })))}
                {B('Brighter', () => change((d) => ({ power: d.power + 2 })))}
                {B('Dimmer', () => change((d) => ({ power: d.power - 2 })))}
              </>}
              {B('Duplicate', () => save({ ...current, id: crypto.randomUUID(), version: 0, x: current.x + 0.5 }))}
              {current.type === 'lamp' && [['Warm', '#ffb46b'], ['Cool', '#dbeaff']].map(([l, color]) => B(l, () => change(() => ({ color }))))}
              {B('Delete', remove)}
            </div>}
            {B('Day', () => night(false))}{B('Night', () => night(true))}
            {B('Re-align', realign)}
          </>}
          {B('Exit', () => xr.current?.session.end())}
        </div>
      </div>
    </div>
  );
}
