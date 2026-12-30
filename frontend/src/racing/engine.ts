// CHEX Racing: Babylon.js (WebGPU, else WebGL 2) + Havok physics.
import {
  AbstractEngine, Color3, Color4, DefaultRenderingPipeline, DirectionalLight, Engine, GlowLayer, HavokPlugin,
  HemisphericLight, Matrix, Mesh, MeshBuilder, MirrorTexture, PBRMaterial, PhysicsAggregate, PhysicsShapeType,
  Plane, Quaternion, Scene, SceneLoader, TransformNode, Vector3, WebGPUEngine, FreeCamera,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF';
import HavokPhysics from '@babylonjs/havok';
import havokUrl from '@babylonjs/havok/lib/esm/HavokPhysics.wasm?url';

export const LAPS = 2;
export type Hud = { speed: number; lap: number; pos: number; time: number; boost: number; order: string[]; count: number; done: boolean; api: string };
export type Input = { left: boolean; right: boolean; boost: boolean };

const NAMES = ['Player', 'Alex', 'Nova', 'RacerX', 'Shadow', 'DriftKing', 'Blaze', 'Storm'];
const PAINT = ['#d9101f', '#1746d1', '#31b81c', '#f2b705', '#111118', '#19a7e0', '#ff7a00', '#8a2be2'];
const HALF = 9, N = 600;

async function makeEngine(host: HTMLElement) {
  const canvas = () => { const c = document.createElement('canvas'); c.style.cssText = 'width:100%;height:100%;display:block;touch-action:none'; host.replaceChildren(c); return c; };
  try {
    if (await WebGPUEngine.IsSupportedAsync) {
      const gpu = new WebGPUEngine(canvas(), { antialias: true });
      await gpu.initAsync();
      return { engine: gpu as AbstractEngine, api: 'WebGPU' };
    }
  } catch (e) { console.warn('WebGPU failed, using WebGL 2', e); }
  return { engine: new Engine(canvas(), true) as AbstractEngine, api: 'WebGL 2' };
}

export async function startRace(host: HTMLElement, input: Input, onHud: (h: Hud) => void) {
  const havok = await HavokPhysics({ locateFile: () => havokUrl });
  const { engine, api } = await makeEngine(host);
  const low = ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4;
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.93, 0.5, 0.36, 1);
  scene.fogMode = Scene.FOGMODE_EXP2; scene.fogDensity = 0.0022; scene.fogColor = new Color3(0.82, 0.48, 0.45);
  scene.enablePhysics(Vector3.Zero(), new HavokPlugin(true, havok));
  new HemisphericLight('sky', new Vector3(0, 1, 0), scene).intensity = 0.9;
  const sun = new DirectionalLight('sun', new Vector3(-0.4, -0.5, -1), scene); sun.diffuse = new Color3(1, 0.65, 0.35); sun.intensity = 2.5;
  const camera = new FreeCamera('chase', new Vector3(0, 6, -12), scene); camera.fov = 1; camera.maxZ = 900;

  const mat = (hex: string, metallic = 0.3, roughness = 0.5, glow = 0) => {
    const m = new PBRMaterial(hex, scene);
    m.albedoColor = Color3.FromHexString(hex).toLinearSpace(); m.metallic = metallic; m.roughness = roughness;
    if (glow) m.emissiveColor = Color3.FromHexString(hex).scale(glow);
    return m;
  };

  // closed track: a wavy loop sampled into N points
  const path = Array.from({ length: N }, (_, i) => {
    const a = (i / N) * Math.PI * 2, r = 170 + 35 * Math.sin(a * 3) + 18 * Math.cos(a * 5);
    return new Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
  });
  const dir = (i: number) => path[(i + 1) % N]!.subtract(path[i % N]!).normalize();
  const side = (i: number, off: number, y = 0) => { const d = dir(i); return path[i % N]!.add(new Vector3(-d.z * off, y, d.x * off)); };
  const ribbon = (a: number, b: number, y: number) => MeshBuilder.CreateRibbon('r', { pathArray: [a, b].map((o) => [...path.keys(), 0].map((i) => side(i, o, y))), sideOrientation: Mesh.DOUBLESIDE }, scene);

  const sea = MeshBuilder.CreateGround('sea', { width: 1400, height: 1400 }, scene);
  sea.material = mat('#2b4a63', 0.7, 0.25); sea.position.y = -0.3;
  const road = ribbon(-HALF, HALF, 0);
  const wet = mat('#2a2830', 0.55, 0.22); road.material = wet;
  for (const o of [-HALF + 0.6, HALF - 0.6]) ribbon(o - 0.15, o + 0.15, 0.03).material = mat('#ffc21a', 0, 0.5, 0.5);

  // instanced scenery: barriers, dashes, city towers, mountains
  const many = (mesh: Mesh, list: Matrix[]) => { mesh.thinInstanceSetBuffer('matrix', new Float32Array(list.flatMap((m) => [...m.toArray()])), 16); mesh.alwaysSelectAsActiveMesh = true; };
  const place = (p: Vector3, yaw = 0, s = new Vector3(1, 1, 1)) => Matrix.Compose(s, Quaternion.RotationAxis(Vector3.Up(), yaw), p);
  const yawAt = (i: number) => Math.atan2(dir(i).x, dir(i).z);
  ['#e0182d', '#f4f4f4'].forEach((c, k) => {
    const box = MeshBuilder.CreateBox('wall', { width: 0.5, height: 1, depth: 3.4 }, scene); box.material = mat(c, 0.1, 0.4);
    many(box, [...path.keys()].filter((i) => i % 4 === k * 2).flatMap((i) => [-HALF - 0.4, HALF + 0.4].map((o) => place(side(i, o, 0.5), yawAt(i)))));
  });
  const dash = MeshBuilder.CreateBox('dash', { width: 0.2, height: 0.02, depth: 2.5 }, scene); dash.material = mat('#ffffff', 0, 0.5, 0.4);
  many(dash, [...path.keys()].filter((i) => i % 5 === 0).flatMap((i) => [-3, 3].map((o) => place(side(i, o, 0.03), yawAt(i)))));
  const rnd = (i: number) => Math.abs(Math.sin(i * 127.1) * 43758.5) % 1;
  const ring = (mesh: Mesh, n: number, radius: number, h: number, w: number) => many(mesh, Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2, r = radius + rnd(i) * 40, y = h * (0.4 + rnd(i + 9));
    return place(new Vector3(Math.cos(a) * r, y / 2 - 1, Math.sin(a) * r), a, new Vector3(w, y, w));
  }));
  const tower = MeshBuilder.CreateBox('tower', { size: 1 }, scene); tower.material = mat('#4a5f8f', 0.8, 0.3, 0.12); ring(tower, 140, 260, 45, 9);
  const hill = MeshBuilder.CreateCylinder('hill', { diameterTop: 0, diameterBottom: 1, height: 1, tessellation: 7 }, scene); hill.material = mat('#594a6b', 0, 1); ring(hill, 40, 400, 110, 130);
  const lamp = MeshBuilder.CreateBox('lamp', { width: 0.3, height: 0.3, depth: 3 }, scene); lamp.material = mat('#19c8ff', 0, 0.3, 1);
  many(lamp, [...path.keys()].filter((i) => i % 8 === 0).map((i) => place(side(i, -HALF - 0.9, 1.4), yawAt(i))));

  // checkpoint arches
  const neon = mat('#3b4cff', 0.4, 0.3, 0.9);
  for (const i of [40, 200, 400]) {
    const arch = new TransformNode('arch', scene); arch.position = path[i]!; arch.rotation.y = yawAt(i);
    for (const [x, y, w, h] of [[-HALF - 1.5, 4, 1, 8], [HALF + 1.5, 4, 1, 8], [0, 8.5, HALF * 2 + 4, 1.6]] as const) {
      const b = MeshBuilder.CreateBox('a', { width: w, height: h, depth: 1 }, scene); b.position.set(x, y, 0); b.parent = arch; b.material = neon;
    }
  }

  // cars: a Havok body each, on a flat track (no gravity needed). public/models/car.glb replaces the built-in shape if present.
  const glb = await SceneLoader.ImportMeshAsync('', '/models/', 'car.glb', scene).then((r) => r.meshes[0]!).catch(() => null);
  glb?.setEnabled(false);
  const cars = NAMES.map((name, n) => {
    const start = (N - 6 * Math.floor(n / 2) - (n === 0 ? 24 : 2)) % N, lane = n % 2 ? 4 : -4;
    const body = MeshBuilder.CreateBox(name, { width: 2.2, height: 1, depth: 4.4 }, scene);
    body.position = side(start, n === 0 ? 0 : lane, 0.55); body.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), yawAt(start)); body.isVisible = false;
    const skin = new TransformNode('skin', scene); skin.parent = body;
    const part = (w: number, h: number, d: number, m: PBRMaterial, x: number, y: number, z: number) => { const b = MeshBuilder.CreateBox('p', { width: w, height: h, depth: d }, scene); b.position.set(x, y, z); b.parent = skin; b.material = m; };
    const copy = glb?.clone('glb' + n, skin);
    if (copy) { copy.setEnabled(true); copy.position.y = -0.5; }
    else {
      const paint = mat(PAINT[n]!, 0.75, 0.2), dark = mat('#14141c', 0.5, 0.25);
      part(2.2, 0.55, 4.4, paint, 0, -0.05, 0); part(1.7, 0.5, 1.9, dark, 0, 0.45, -0.3); part(2.4, 0.1, 0.5, dark, 0, 0.6, -2.05);
      for (const x of [-1.05, 1.05]) for (const z of [-1.4, 1.4]) { const w = MeshBuilder.CreateCylinder('w', { diameter: 0.85, height: 0.4, tessellation: 20 }, scene); w.rotation.z = Math.PI / 2; w.position.set(x, -0.15, z); w.parent = skin; w.material = dark; }
      for (const x of [-0.65, 0.65]) part(0.75, 0.14, 0.06, mat('#ff1430', 0, 0.3, 1), x, 0.05, -2.22);
    }
    const agg = new PhysicsAggregate(body, PhysicsShapeType.BOX, { mass: 1000, friction: 0, restitution: 0.3 }, scene);
    agg.body.setMassProperties({ inertia: new Vector3(0, 2000, 0) }); // yaw only, so cars never roll over
    return { name, body, phys: agg.body, at: start, total: start > N / 2 ? start - N : start, speed: 0, lane, finish: 0 };
  });
  const me = cars[0]!;
  const flames = [-0.55, 0.55].map((x) => { const f = MeshBuilder.CreateCylinder('f', { diameterTop: 0.35, diameterBottom: 0.02, height: 2 }, scene); f.rotation.x = -Math.PI / 2; f.position.set(x, -0.15, -3.1); f.parent = me.body; f.material = mat('#2f8bff', 0, 0.3, 1); return f; });

  // adaptive graphics
  if (!low) {
    const mirror = new MirrorTexture('mirror', 512, scene, true);
    mirror.mirrorPlane = new Plane(0, -1, 0, 0); mirror.adaptiveBlurKernel = 16; mirror.level = 0.45;
    mirror.renderList = scene.meshes.filter((m) => m !== road && m !== sea && m.position.y >= 0);
    wet.reflectionTexture = mirror;
    new GlowLayer('glow', scene).intensity = 0.6;
  }
  const post = new DefaultRenderingPipeline('post', true, scene, [camera]);
  post.fxaaEnabled = true; post.bloomEnabled = !low; post.bloomThreshold = 0.8; post.bloomWeight = 0.25;
  post.imageProcessing.contrast = 1.25; post.imageProcessing.exposure = 1.05; post.imageProcessing.vignetteEnabled = true;

  let clock = -3, boost = 1, hudIn = 0, scale = low ? 1.4 : 1;
  engine.setHardwareScalingLevel(scale);

  scene.onBeforePhysicsObservable.add(() => {
    const dt = Math.min(0.05, engine.getDeltaTime() / 1000);
    clock += dt;
    const boosting = input.boost && boost > 0.02 && clock > 0;
    boost = Math.max(0, Math.min(1, boost + dt * (boosting ? -0.35 : 0.07)));
    cars.forEach((c, n) => {
      const p = c.body.position;
      let best = c.at, dist = Infinity;
      for (let k = -8; k <= 20; k++) { const i = (c.at + k + N) % N, d = Vector3.DistanceSquared(p, path[i]!); if (d < dist) { dist = d; best = i; } }
      let step = best - c.at; if (step > N / 2) step -= N; if (step < -N / 2) step += N;
      c.at = best; c.total += step;
      const f = c.body.forward, d = dir(best), right = new Vector3(-d.z, 0, d.x);
      const off = Vector3.Dot(p.subtract(path[best]!), right);
      let steer: number;
      if (n === 0) steer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      else { const aim = side(best + 14, c.lane).subtract(p).normalize(); steer = Math.max(-1, Math.min(1, (f.z * aim.x - f.x * aim.z) * 3)); }
      const top = n === 0 ? (boosting ? 62 : 48) : 41 + n;
      c.speed += ((clock > 0 ? top : 0) - c.speed) * dt * 0.8;
      const v = f.scale(c.speed);
      if (Math.abs(off) > HALF - 1.4) { // barrier: cancel movement into it, push back and turn the nose along the track
        const out = Math.sign(off), into = Vector3.Dot(v, right) * out;
        v.addInPlace(right.scale(-out * (Math.max(0, into) + 5)));
        if (into > 0 || Vector3.Dot(f, d) < 0.5) steer = Math.max(-1, Math.min(1, (f.z * d.x - f.x * d.z) * 3 + (Vector3.Dot(f, d) < -0.9 ? 1 : 0)));
        c.speed *= 1 - dt * 0.3;
      }
      c.phys.setLinearVelocity(new Vector3(v.x, 0, v.z));
      c.phys.setAngularVelocity(new Vector3(0, steer * 1.5 * Math.min(1, c.speed / 12), 0));
      if (!c.finish && c.total >= N * LAPS) c.finish = clock;
    });
    flames.forEach((fl) => fl.setEnabled(boosting));
    const back = me.body.forward;
    const want = me.body.position.subtract(back.scale(10)).add(new Vector3(0, 4.2, 0));
    camera.position = Vector3.Lerp(camera.position, want, Math.min(1, dt * 7));
    camera.setTarget(me.body.position.add(back.scale(8)).add(new Vector3(0, 1.2, 0)));
    camera.fov += ((boosting ? 1.15 : 0.95) - camera.fov) * dt * 4;

    if ((hudIn -= dt) <= 0) {
      hudIn = 0.1;
      const order = [...cars].sort((a, b) => (a.finish || 1e9) - (b.finish || 1e9) || b.total - a.total);
      // lower the resolution if the frame rate drops, raise it again when there is headroom
      const fps = engine.getFps(), next = Math.max(low ? 1.2 : 1, Math.min(2, scale + (fps < 45 ? 0.05 : fps > 57 ? -0.02 : 0)));
      if (clock > 2 && next !== scale) engine.setHardwareScalingLevel((scale = next));
      onHud({ speed: Math.round(c2k(me.speed)), lap: Math.min(LAPS, Math.floor(Math.max(0, me.total) / N) + 1), pos: order.indexOf(me) + 1,
        time: me.finish || Math.max(0, clock), boost, order: order.map((c) => c.name), count: Math.ceil(Math.max(0, -clock)), done: !!me.finish, api });
    }
  });

  engine.runRenderLoop(() => scene.render());
  const onResize = () => engine.resize();
  window.addEventListener('resize', onResize);
  return () => { window.removeEventListener('resize', onResize); scene.dispose(); engine.dispose(); host.replaceChildren(); };
}
const c2k = (v: number) => v * 5; // game units to the km/h shown on the dial
