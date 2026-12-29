// Shared three.js building blocks: PBR textures, instancing, planar reflection, light shafts, bloom + grading.
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

// Small repeatable random, so the scenery looks the same every time.
const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

// ---- procedural PBR textures: albedo, normal and roughness/metalness from one tiling height map ----
export function pbrTextures(size = 128, seed = 7) {
  const r = seeded(seed), N = 16;
  const grid = Array.from({ length: N * N }, () => r());
  const at = (x, y) => grid[((y + N) % N) * N + ((x + N) % N)];
  const noise = (u, v, f) => {
    const x = u * f, y = v * f, xi = Math.floor(x), yi = Math.floor(y);
    const sx = (x - xi) ** 2 * (3 - 2 * (x - xi)), sy = (y - yi) ** 2 * (3 - 2 * (y - yi));
    const a = at(xi % f, yi % f), b = at((xi + 1) % f, yi % f), c = at(xi % f, (yi + 1) % f), d = at((xi + 1) % f, (yi + 1) % f);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    height[y * size + x] = noise(u, v, 4) * 0.6 + noise(u, v, 8) * 0.28 + noise(u, v, 16) * 0.12;
  }
  const h = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  const albedo = new Uint8Array(size * size * 4), normal = new Uint8Array(size * size * 4), orm = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4, k = h(x, y);
    const dx = (h(x - 1, y) - h(x + 1, y)) * 5, dy = (h(x, y - 1) - h(x, y + 1)) * 5, len = Math.hypot(dx, dy, 1);
    albedo.set([150 + k * 105, 150 + k * 105, 160 + k * 95, 255], i);
    normal.set([(dx / len * 0.5 + 0.5) * 255, (dy / len * 0.5 + 0.5) * 255, (1 / len * 0.5 + 0.5) * 255, 255], i);
    orm.set([255, 60 + (1 - k) * 150, 210, 255], i); // G = roughness, B = metalness
  }
  const tex = (data, srgb) => {
    const t = new THREE.DataTexture(data, size, size);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { albedo: tex(albedo, true), normal: tex(normal), orm: tex(orm) };
}

export function pbrMaterial(maps, color, extra = {}) {
  return new THREE.MeshStandardMaterial({
    color, map: maps.albedo, normalMap: maps.normal, roughnessMap: maps.orm, metalnessMap: maps.orm,
    roughness: 0.9, metalness: 0.8, ...extra,
  });
}

// Soft studio lighting so metal has something to reflect.
export function addEnvironment(renderer, scene, intensity = 0.45) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04);
  scene.environment = env.texture;
  scene.environmentIntensity = intensity;
  room.dispose(); pmrem.dispose();
  return env;
}

// Hundreds of pillars or crystals in one draw call.
export function instancedRing(geometry, material, { count, inner, outer, minH = 1, maxH = 4, width = 0.6, seed = 11, colors }) {
  const r = seeded(seed), mesh = new THREE.InstancedMesh(geometry, material, count), o = new THREE.Object3D(), c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const a = r() * Math.PI * 2, d = inner + r() * (outer - inner), h = minH + r() * (maxH - minH), w = width * (0.5 + r());
    o.position.set(Math.cos(a) * d, h / 2, Math.sin(a) * d);
    o.scale.set(w, h, w); o.rotation.set(0, r() * Math.PI, 0); o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    if (colors) mesh.setColorAt(i, c.set(colors[i % colors.length]));
  }
  return mesh;
}

// Mirror floor with a textured, see-through PBR layer on top (wet-metal look).
export function reflectiveFloor(maps, { size = 60, resolution = 512, color = 0x1a1440, opacity = 0.72 } = {}) {
  const group = new THREE.Group(), geo = new THREE.PlaneGeometry(size, size);
  if (resolution) {
    const mirror = new Reflector(geo, { textureWidth: resolution, textureHeight: resolution, color: 0x8888aa, clipBias: 0.003 });
    mirror.rotation.x = -Math.PI / 2; mirror.position.y = 0.002;
    group.add(mirror);
    group.userData.mirror = mirror;
  }
  const skin = pbrMaterial(maps, color, { transparent: !!resolution, opacity: resolution ? opacity : 1 });
  const top = new THREE.Mesh(geo.clone(), skin);
  top.rotation.x = -Math.PI / 2; top.position.y = 0.006;
  group.add(top);
  return group;
}

// Volumetric-style light shafts: soft additive cones with drifting dust bands.
export function lightShafts(color, positions, time) {
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: time },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ vUv=uv; vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalize(normalMatrix*normal); vV=-mv.xyz;
      gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uTime; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ float edge=pow(abs(dot(normalize(vN),normalize(vV))),2.0);
      float fade=smoothstep(0.0,0.35,vUv.y)*(1.0-0.4*vUv.y);
      float dust=0.85+0.15*sin(vUv.y*18.0-uTime*1.4+vUv.x*31.4);
      gl_FragColor=vec4(uColor, edge*fade*dust*0.16); }`,
  });
  const geo = new THREE.CylinderGeometry(0.25, 2.2, 11, 24, 1, true);
  const group = new THREE.Group();
  for (const [x, z, tilt] of positions) {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, 5, z); m.rotation.z = tilt;
    group.add(m);
  }
  return group;
}

const Grade = {
  uniforms: { tDiffuse: { value: null }, uSat: { value: 1.14 }, uContrast: { value: 1.07 }, uVignette: { value: 0.32 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uSat, uContrast, uVignette; varying vec2 vUv;
    void main(){ vec3 c=texture2D(tDiffuse,vUv).rgb; float l=dot(c,vec3(0.2126,0.7152,0.0722));
    c=mix(vec3(l),c,uSat); c=(c-0.5)*uContrast+0.5;
    c+=mix(vec3(-0.015,0.0,0.03),vec3(0.025,0.01,-0.015),l);
    c*=1.0-uVignette*smoothstep(0.35,0.8,distance(vUv,vec2(0.5)));
    gl_FragColor=vec4(clamp(c,0.0,1.0),1.0); }`,
};

// Scene -> emissive bloom -> tone mapping -> colour grade.
export function createPipeline(renderer, scene, camera, { strength = 0.65, radius = 0.45, threshold = 0.85 } = {}) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const composer = new EffectComposer(renderer);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), strength, radius, threshold);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  composer.addPass(new ShaderPass(Grade));
  return {
    render: () => composer.render(),
    setSize(w, h, ratio) { composer.setPixelRatio(ratio); composer.setSize(w, h); },
    dispose() { composer.passes.forEach((p) => p.dispose?.()); composer.dispose(); },
  };
}

export function disposeScene(scene) {
  scene.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [].concat(o.material || [])) m.dispose();
    if (o.isInstancedMesh) o.dispose();
    if (o.isReflector) o.dispose();
  });
}
