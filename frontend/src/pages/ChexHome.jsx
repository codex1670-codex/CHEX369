import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { api } from '../api.js';

const mat = (color, roughness = 0.8, extra) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
function build(d) {
  const g = new THREE.Group();
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const box = (w, h, l, m, x, y, z) => add(new THREE.BoxGeometry(w, h, l), m, x, y, z);
  const main = mat(d.color), dark = mat('#2b211b', 0.45);
  if (d.type === 'sofa') {
    box(1.8, 0.3, 0.85, main, 0, 0.25, 0); box(1.8, 0.5, 0.2, main, 0, 0.62, -0.33);
    for (const x of [-0.82, 0.82]) box(0.18, 0.3, 0.85, main, x, 0.53, 0);
    for (const x of [-0.36, 0.36]) box(0.7, 0.14, 0.62, main, x, 0.47, 0.08);
    for (const x of [-0.8, 0.8]) for (const z of [-0.32, 0.32]) box(0.06, 0.1, 0.06, dark, x, 0.05, z);
  } else if (d.type === 'table') {
    box(1.1, 0.05, 0.6, mat(d.color, 0.35), 0, 0.45, 0);
    for (const x of [-0.5, 0.5]) for (const z of [-0.25, 0.25]) box(0.05, 0.43, 0.05, dark, x, 0.215, z);
  } else if (d.type === 'plant') {
    add(new THREE.CylinderGeometry(0.17, 0.12, 0.3, 32), main, 0, 0.15, 0);
    for (let i = 0; i < 60; i++) {
      const a = i * 2.4, r = 0.05 + (i % 7) * 0.025;
      const leaf = add(new THREE.SphereGeometry(0.07, 12, 8), mat('#2f6b34', 0.6), Math.cos(a) * r, 0.4 + (i % 11) * 0.045, Math.sin(a) * r);
      leaf.scale.set(1, 0.15, 0.55); leaf.rotation.set(0.5, -a, 0.4);
    }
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
const free = (o) => o.traverse((c) => { c.geometry?.dispose(); c.material?.dispose(); c.shadow?.dispose(); });

export default function ChexHome({ onBack }) {
  const overlay = useRef(null), xr = useRef(null), items = useRef([]);
  const [rooms, setRooms] = useState([]), [room, setRoom] = useState(null), [live, setLive] = useState(false);
  const [points, setPoints] = useState(0), [sel, setSel] = useState(null), [note, setNote] = useState('');

  useEffect(() => { api.home('/rooms').then((r) => setRooms(r.rooms)).catch((e) => setNote(e.message)); }, []);
  useEffect(() => () => { xr.current?.session.end().catch(() => {}); }, []);

  const draw = () => {
    const x = xr.current; if (!x) return;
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
      const session = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test', 'dom-overlay'], optionalFeatures: ['light-estimation'], domOverlay: { root: overlay.current } });
      const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
      renderer.xr.enabled = true; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      await renderer.xr.setSession(session);
      const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environmentIntensity = 0.7;
      const sun = new THREE.DirectionalLight('#ffffff', 1); sun.position.set(1, 4, 2); sun.castShadow = true; scene.add(sun);
      const world = new THREE.Group(); world.visible = false; scene.add(world);
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.35 }));
      floor.receiveShadow = true; floor.visible = false; scene.add(floor);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.07, 0.09, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial());
      ring.matrixAutoUpdate = false; ring.visible = false; scene.add(ring);
      const source = await session.requestHitTestSource({ space: await session.requestReferenceSpace('viewer') });
      const state = xr.current = { session, world, ring, marks: [] };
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
  const addItem = (type) => { const p = spot(); if (p) save({ id: crypto.randomUUID(), version: 0, type, ...p, ry: 0, s: 1, color: type === 'lamp' ? '#ffd29a' : '#8a7f72', on: true, power: 6 }); };
  const change = (patch) => { const d = items.current.find((i) => i.id === sel); if (d) save({ ...d, ...patch(d) }); };
  const remove = async () => { await api.home(`/rooms/${room.id}/items/${sel}`, 'DELETE').catch((e) => setNote(e.message)); setSel(null); load(); };
  const realign = () => { const x = xr.current; x.marks = []; x.world.visible = false; setPoints(0); };

  const current = items.current.find((i) => i.id === sel);
  const btn = { padding: '10px 14px', margin: 4, borderRadius: 12, border: 0, background: '#fff', color: '#111' };
  const B = (label, fn) => <button key={label} style={btn} onClick={fn}>{label}</button>;

  return (
    <div style={{ padding: 16 }}>
      {!live && <>
        {B('← Back', onBack)}
        <h2>CHEX Home</h2>
        {B('New home', () => open('/rooms', { name: `Home ${rooms.length + 1}` }))}
        {B('Join with code', () => { const code = window.prompt('Home code'); if (code) open('/join', { code }); })}
        <div>{rooms.map((r) => B(`${room?.id === r.id ? '✓ ' : ''}${r.name}`, () => setRoom(r)))}</div>
        {room && <><p>Share code: <b>{room.code}</b>. Anyone with it can edit this home.</p>{B('Open camera', start)}</>}
        <p>{note}</p>
      </>}
      <div ref={overlay} style={live ? { position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' } : { display: 'none' }}>
        <div style={{ padding: 12, color: '#fff', textShadow: '0 1px 3px #000' }}>
          {points < 2 ? `Tap floor point ${points + 1} of 2. Use the same two fixed spots every visit (e.g. both sides of a doorway, left first).` : 'Aim at the floor, then add or move.'}
          <div>{note}</div>
        </div>
        <div style={{ padding: 8 }} ref={(el) => { if (el) el.onbeforexrselect = (e) => e.preventDefault(); }}>
          {points === 2 && <>
            <div>{['sofa', 'table', 'lamp', 'plant'].map((t) => B(`+ ${t}`, () => addItem(t)))}</div>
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
              {B('Delete', remove)}
            </div>}
            {B('Re-align', realign)}
          </>}
          {B('Exit', () => xr.current?.session.end())}
        </div>
      </div>
    </div>
  );
}
