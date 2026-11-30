// Runtime wardrobe for the 3D pets: outfits (scarf / hoodie / sweater / bomber jacket) and accessories (glasses, headphones, bow,
// beanie, party hat, crown, bow tie). Everything is generated from the pet's own measurements (petAnchors.json), so it fits a kid owl
// and an adult fox alike. All pieces for one bone are MERGED into one vertex-coloured mesh: a full outfit costs 2 extra draw calls,
// ~1.5k triangles, no textures. dispose() frees every geometry / material it made (called on every change and when the pet is freed).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import ANCHORS from './petAnchors.json';

const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
export const hasAnchors = (id) => !!ANCHORS[id];

class Bucket {
  constructor() { this.geos = []; }
  /** geo in WORLD (rest-pose) coordinates; colour is a THREE.Color or fn(x,y,z)->Color for knit bands etc. */
  add(geo, color, m) {
    if (m) geo.applyMatrix4(m);
    geo.deleteAttribute('uv');
    const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) { tmp.copy(typeof color === 'function' ? color(pos.getX(i), pos.getY(i), pos.getZ(i)) : color); col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); this.geos.push(geo);
  }
  build(origin) {
    if (!this.geos.length) return null;
    const g = mergeGeometries(this.geos, false); this.geos.forEach((x) => x.dispose()); this.geos = [];
    if (!g) return null;
    g.translate(-origin[0], -origin[1], -origin[2]);
    const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    mesh.frustumCulled = false; mesh.name = 'wardrobe'; return mesh;
  }
}
const mat = (pos, scale, rot) => new THREE.Matrix4().compose(v3(pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(rot?.[0] || 0, rot?.[1] || 0, rot?.[2] || 0)), v3(scale || [1, 1, 1]));
const shade = (c, k) => c.clone().multiplyScalar(k);
const lighten = (c, t) => c.clone().lerp(new THREE.Color(1, 1, 1), t);

export function buildWardrobe(id, look, bones) {
  const A = ANCHORS[id]; if (!A || !bones?.body || !bones?.head) return { dispose() {} };
  const [bx, by, bz] = A.bodyC, Rb = A.bodyR, [hx, hy, hz] = A.headC, hr = A.headR, neckY = A.neckY, [ex, ey, ez] = A.eye, er = A.eyeR;
  const body = new Bucket(), head = new Bucket();
  const oc = new THREE.Color(look.color), ac = new THREE.Color(look.acColor);
  const dark = new THREE.Color('#2b2f3a');

  // ---------- outfits (attached to the body bone) ----------
  // ring(): a horizontal torus with a circular cross-section (world radius `t`) around an elliptical path (rx, rz)
  const ring = (bucket, c, [x, y, z], rx, rz, t, a = Math.PI * 2, rot = 0) => { const avg = (rx + rz) / 2; bucket.add(new THREE.TorusGeometry(1, t / avg, 8, 28, a), c, mat([x, y, z], [rx, rz, avg], [Math.PI / 2, 0, rot])); };
  const shell = (k = 1.1, { band = false, hem = false } = {}) => {
    // a slightly larger shell over the torso; the top cap is left open at the neck
    const cy = by - 0.04;
    body.add(new THREE.SphereGeometry(1, 22, 14, 0, Math.PI * 2, 0.3, Math.PI - 0.3), band ? (x, y) => shade(oc, Math.floor((y - by) * 70) % 2 === 0 ? 1 : 0.84) : oc, mat([bx, cy, bz], [Rb[0] * k, Rb[1] * 0.97, Rb[2] * k]));
    if (hem) ring(body, shade(oc, 0.72), [bx, cy - Rb[1] * 0.97 * 0.8, bz], Rb[0] * k * 0.6, Rb[2] * k * 0.6, 0.022);
  };
  const neckRx = Rb[0] * 0.8, neckRz = Rb[2] * 0.85;
  switch (look.outfit) {
    case 'scarf': {
      ring(body, oc, [bx, neckY - 0.02, bz], neckRx * 1.05, neckRz * 1.05, 0.05 * (Rb[0] / 0.27));
      ring(body, lighten(oc, 0.35), [bx, neckY - 0.02, bz], neckRx * 1.05, neckRz * 1.05, 0.02);
      const w = 0.04 * (Rb[0] / 0.27);
      body.add(new THREE.CapsuleGeometry(w, Rb[1] * 0.5, 4, 8), oc, mat([bx + Rb[0] * 0.4, neckY - Rb[1] * 0.42, bz + Rb[2] * 0.78], [1, 0.9, 0.5], [0.12, 0, -0.1]));
      body.add(new THREE.CapsuleGeometry(w * 0.9, Rb[1] * 0.34, 4, 8), shade(oc, 0.9), mat([bx + Rb[0] * 0.2, neckY - Rb[1] * 0.3, bz + Rb[2] * 0.84], [1, 0.9, 0.5], [0.18, 0, 0.08]));
      break;
    }
    case 'hoodie': {
      shell(1.1, { hem: true });
      ring(body, shade(oc, 0.92), [bx, neckY + 0.01, bz - Rb[2] * 0.25], neckRx * 1.15, neckRz * 1.1, 0.045, Math.PI * 1.3, Math.PI * 0.85);   // hood folded behind the neck
      body.add(new THREE.SphereGeometry(1, 12, 8), shade(oc, 0.82), mat([bx, by - Rb[1] * 0.38, bz + Rb[2] * 1.04], [Rb[0] * 0.5, Rb[1] * 0.2, 0.03]));   // kangaroo pocket
      for (const sd of [1, -1]) body.add(new THREE.CapsuleGeometry(0.008, Rb[1] * 0.35, 3, 5), lighten(oc, 0.6), mat([bx + sd * Rb[0] * 0.12, neckY - Rb[1] * 0.32, bz + Rb[2] * 0.86], [1, 1, 1], [0.12, 0, 0]));   // drawstrings
      break;
    }
    case 'sweater': {
      shell(1.1, { band: true, hem: true });
      ring(body, shade(oc, 0.78), [bx, neckY - 0.005, bz], neckRx, neckRz, 0.04);   // knit collar
      body.add(new THREE.SphereGeometry(0.03, 8, 6), lighten(oc, 0.55), mat([bx, by + 0.01, bz + Rb[2] * 1.07], [1, 1, 0.5]));   // button
      break;
    }
    case 'jacket': {
      shell(1.11, { hem: true });
      body.add(new THREE.BoxGeometry(0.014, Rb[1] * 1.25, 0.012), lighten(oc, 0.7), mat([bx, by - 0.03, bz + Rb[2] * 1.1], [1, 1, 1], [0.05, 0, 0]));   // zip
      ring(body, lighten(oc, 0.7), [bx, neckY, bz], neckRx, neckRz, 0.03);   // collar band
      for (const sd of [1, -1]) body.add(new THREE.SphereGeometry(1, 10, 6), shade(oc, 0.8), mat([bx + sd * Rb[0] * 0.3, neckY - 0.012, bz + Rb[2] * 0.62], [Rb[0] * 0.3, 0.03, Rb[2] * 0.3], [0.3, 0, -sd * 0.5]));   // collar flaps
      break;
    }
    case 'blazer': {   // tailored, mature: structured shell, lapels, pocket square, buttons
      shell(1.12, { hem: true });
      for (const sd of [1, -1]) body.add(new THREE.SphereGeometry(1, 10, 6), shade(oc, 0.78), mat([bx + sd * Rb[0] * 0.2, neckY - Rb[1] * 0.32, bz + Rb[2] * 0.93], [Rb[0] * 0.2, Rb[1] * 0.42, 0.022], [0, 0, sd * 0.38]));   // lapels
      body.add(new THREE.BoxGeometry(0.05 * (Rb[0] / 0.27), 0.03, 0.01), new THREE.Color(0xfff4e8), mat([bx + Rb[0] * 0.5, by + Rb[1] * 0.22, bz + Rb[2] * 0.93], [1, 1, 1], [0.1, 0, 0.15]));   // pocket square
      for (const yy of [0.02, -0.14]) body.add(new THREE.SphereGeometry(0.014, 8, 6), new THREE.Color(0xe8c26a), mat([bx, by + yy, bz + Rb[2] * 1.08]));
      break;
    }
    case 'cardigan': {   // soft knit with a front opening and buttons
      shell(1.1, { band: true, hem: true });
      body.add(new THREE.BoxGeometry(0.02, Rb[1] * 1.3, 0.01), shade(oc, 0.6), mat([bx, by - 0.03, bz + Rb[2] * 1.09], [1, 1, 1], [0.05, 0, 0]));
      for (const yy of [0.1, -0.02, -0.14]) body.add(new THREE.SphereGeometry(0.016, 8, 6), lighten(oc, 0.6), mat([bx + 0.03, by + yy, bz + Rb[2] * 1.095]));
      ring(body, shade(oc, 0.8), [bx, neckY - 0.005, bz], neckRx, neckRz, 0.035);
      break;
    }
    case 'vest': {   // adventurer's vest with a belt and a pouch
      shell(1.11, { hem: false });
      ring(body, shade(oc, 0.55), [bx, by - Rb[1] * 0.3, bz], Rb[0] * 1.12 * 0.92, Rb[2] * 1.12 * 0.92, 0.022);
      body.add(new THREE.BoxGeometry(0.07 * (Rb[0] / 0.27), 0.055, 0.03), shade(oc, 0.7), mat([bx - Rb[0] * 0.45, by - Rb[1] * 0.2, bz + Rb[2] * 0.98], [1, 1, 1], [0.15, 0.2, 0]));
      break;
    }
    default: break;
  }

  // ---------- accessories (head bone unless noted) ----------
  const topY = A.topY, earX = A.earBase[0];
  for (const a of look.acc || []) {
    switch (a) {
      case 'glasses': {
        const rr = er * 1.42, z = ez + er * 0.98, c = new THREE.Color(0x20232c);
        for (const sd of [1, -1]) {
          head.add(new THREE.TorusGeometry(rr, er * 0.11, 8, 22), c, mat([sd * ex, ey, z]));
          head.add(new THREE.CylinderGeometry(er * 0.06, er * 0.06, 0.3, 5), c, mat([sd * (ex + rr), ey + er * 0.1, z - 0.15], [1, 1, 1], [Math.PI / 2, 0, 0]));   // temple arm back towards the ear
        }
        head.add(new THREE.CylinderGeometry(er * 0.07, er * 0.07, Math.max(0.02, (ex - rr) * 2), 5), c, mat([0, ey + er * 0.2, z], [1, 1, 1], [0, 0, Math.PI / 2]));   // bridge
        break;
      }
      case 'headphones': {
        const r = hr[0] * 1.05;
        head.add(new THREE.TorusGeometry(r, hr[1] * 0.075, 8, 28, Math.PI), ac, mat([hx, hy + hr[1] * 0.02, hz - 0.01], [1, (hr[1] * 1.12) / r, 0.9]));
        for (const sd of [1, -1]) {
          head.add(new THREE.CylinderGeometry(hr[1] * 0.34, hr[1] * 0.34, hr[1] * 0.2, 16), shade(ac, 0.8), mat([sd * (hr[0] * 1.03), hy - hr[1] * 0.06, hz - 0.01], [1, 1, 1], [0, 0, Math.PI / 2]));
          head.add(new THREE.CylinderGeometry(hr[1] * 0.26, hr[1] * 0.26, hr[1] * 0.26, 14), dark, mat([sd * (hr[0] * 1.08), hy - hr[1] * 0.06, hz - 0.01], [1, 1, 1], [0, 0, Math.PI / 2]));
        }
        break;
      }
      case 'bow': {
        const px = earX * 1.12, py = A.earBase[1] - 0.045, pz = hz + hr[2] * 0.12;
        for (const sd of [1, -1]) head.add(new THREE.ConeGeometry(0.075, 0.12, 12), ac, mat([px + sd * 0.07, py, pz], [1, 1, 0.55], [0, 0, -sd * Math.PI / 2]));
        head.add(new THREE.SphereGeometry(0.035, 10, 8), shade(ac, 0.8), mat([px, py, pz + 0.004]));
        break;
      }
      case 'beanie': {
        const k = 1.05, cap = new THREE.SphereGeometry(1, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.42);
        head.add(cap, ac, mat([hx, hy + hr[1] * 0.06, hz - 0.01], [hr[0] * k, hr[1] * k * 1.06, hr[2] * k]));
        ring(head, shade(ac, 0.8), [hx, hy + hr[1] * 0.06 + hr[1] * k * 1.06 * Math.cos(Math.PI * 0.42), hz - 0.01], hr[0] * k * Math.sin(Math.PI * 0.42), hr[2] * k * Math.sin(Math.PI * 0.42), 0.03);
        head.add(new THREE.SphereGeometry(0.05, 10, 8), lighten(ac, 0.55), mat([hx, hy + hr[1] * 1.12, hz - 0.01]));
        break;
      }
      case 'partyhat': {
        head.add(new THREE.ConeGeometry(0.1, 0.26, 16, 1, true), (x, y) => (Math.floor((y - topY) * 38) % 2 === 0 ? ac : lighten(ac, 0.55)), mat([hx, topY + 0.1, hz - 0.015], [1, 1, 1], [-0.12, 0, 0.1]));
        head.add(new THREE.SphereGeometry(0.03, 8, 6), new THREE.Color(0xffffff), mat([hx + 0.013, topY + 0.235, hz - 0.045]));
        break;
      }
      case 'crown': {
        const gold = new THREE.Color(0xf5c542), r = Math.max(0.1, earX * 0.62), y = topY - 0.005;
        head.add(new THREE.CylinderGeometry(r, r * 1.04, 0.07, 18, 1, true), gold, mat([hx, y + 0.03, hz - 0.015]));
        for (let i = 0; i < 5; i++) { const t = (i / 5) * Math.PI * 2; head.add(new THREE.ConeGeometry(0.03, 0.075, 6), gold, mat([hx + Math.sin(t) * r, y + 0.1, hz - 0.015 + Math.cos(t) * r])); head.add(new THREE.SphereGeometry(0.014, 6, 5), new THREE.Color(0xff4d6d), mat([hx + Math.sin(t) * r, y + 0.142, hz - 0.015 + Math.cos(t) * r])); }
        break;
      }
      case 'bowtie': {
        const y = neckY - 0.045, z = bz + Rb[2] * 0.8;
        for (const sd of [1, -1]) body.add(new THREE.ConeGeometry(0.06, 0.1, 10), ac, mat([bx + sd * 0.055, y, z], [1, 1, 0.55], [0, 0, -sd * Math.PI / 2]));
        body.add(new THREE.SphereGeometry(0.026, 8, 6), shade(ac, 0.75), mat([bx, y, z + 0.004]));
        break;
      }
      case 'collar': {
        ring(body, ac, [bx, neckY - 0.012, bz], neckRx * 1.02, neckRz * 1.02, 0.018);
        body.add(new THREE.CylinderGeometry(0.03, 0.03, 0.008, 14), new THREE.Color(0xf5c542), mat([bx, neckY - 0.06, bz + neckRz * 1.04], [1, 1, 1], [Math.PI / 2 - 0.1, 0, 0]));   // tag
        break;
      }
      case 'bandana': {
        ring(body, ac, [bx, neckY - 0.015, bz], neckRx * 1.04, neckRz * 1.04, 0.024);
        body.add(new THREE.ConeGeometry(0.1 * (Rb[0] / 0.27), 0.14, 3), lighten(ac, 0.08), mat([bx, neckY - 0.1, bz + neckRz * 1.0], [1, 1, 0.25], [Math.PI, 0, 0]));
        break;
      }
      case 'pearls': {
        const pc = new THREE.Color(0xfff6ee);
        for (let i = 0; i < 15; i++) { const t = Math.PI * (0.12 + 0.76 * (i / 14)); body.add(new THREE.SphereGeometry(0.018, 8, 6), pc, mat([bx + Math.cos(t) * neckRx * 1.04, neckY - 0.03 - Math.sin(t) * 0.0, bz + Math.sin(t) * neckRz * 1.04])); }
        body.add(new THREE.SphereGeometry(0.026, 8, 6), pc, mat([bx, neckY - 0.06, bz + neckRz * 1.06]));
        break;
      }
      default: break;
    }
  }

  const made = [];
  const mb = body.build([bx, by, bz]); if (mb) { bones.body.add(mb); made.push([bones.body, mb]); }
  const mh = head.build([0, neckY, 0]); if (mh) { bones.head.add(mh); made.push([bones.head, mh]); }
  return { dispose() { for (const [p, m] of made) { p.remove(m); m.geometry.dispose(); m.material.dispose(); } made.length = 0; } };
}
