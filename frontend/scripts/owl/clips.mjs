// Pre-created skeletal clips. Every key is a delta from the folded rest pose. Wing angle φ: 0 = folded, ~1.57 = straight out.
import * as THREE from 'three';

const TAU = Math.PI * 2;
const S = (x) => Math.sin(x);
const ease = (x) => (x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x));
const seg = (t, a, b) => ease((t - a) / (b - a));

// side: +1 left (x+), -1 right
function wing(out, side, phi, { fwd = 0, e = 0, tip = 0, twist = 0 } = {}) {
  const n = side > 0 ? 'L' : 'R';
  // as a wing opens it rolls about its own axis, so its broad surface faces the viewer instead of being seen edge-on
  const roll = -1.15 * Math.min(1, Math.max(0, (phi - 0.35) / 0.9));
  out[`wing${n}1`] = { r: [fwd + roll, twist * side, side * phi] };
  out[`wing${n}2`] = { r: [0, 0, side * e] };
  out[`wing${n}3`] = { r: [0, 0, side * tip] };
}
const wings = (out, a, b = a) => { wing(out, 1, ...[].concat(a)); wing(out, -1, ...[].concat(b)); };
const w = (phi, o) => [phi, o];


// One wing extended toward the selection (dir +1 = left wing / screen-right, -1 = right wing / screen-left), head turned to look at it.
function pointClip(t, T, dir) {
  const k = TAU * t / T, o = {};
  o.body = { r: [0.05, 0, -0.06 * dir], p: [0, 0.006 * S(k * 2), 0.01] };
  o.head = { r: [0.03, 0.34 * dir, 0.1 * dir + 0.03 * S(k * 2)] };
  o.tail = { r: [0.05 * S(k * 2), 0.12 * dir, 0] };
  const jab = 0.5 + 0.5 * S(k * 2 - 1);                    // small repeated "this one" jab
  wing(o, dir, 1.3 + 0.1 * jab, { fwd: -0.15, e: 0.04 * jab, tip: 0.02, twist: 0 });
  wing(o, -dir, 0.05, {});
  return o;
}

export const CLIP_DEFS = [
  // name, duration, loop, fn(t) -> { bone: { r:[x,y,z], p:[x,y,z] } }
  ['idle', 3.2, true, (t, T) => {
    const k = TAU * t / T, o = {};
    o.body = { r: [0.02 * S(k), 0, 0.012 * S(k + 1)], p: [0, 0.008 * S(k), 0] };
    o.head = { r: [0.02 * S(k + 0.6), 0.1 * S(k * 0.5 + 0.4), 0.03 * S(k * 0.5)] };
    o.tail = { r: [0.04 * S(k + 2), 0, 0] };
    wings(o, w(0.03 + 0.02 * S(k), { e: 0.01 * S(k) }), w(0.03 + 0.02 * S(k + 0.3), { e: 0.01 * S(k) }));
    return o;
  }],
  ['listen', 2.4, true, (t, T) => {
    const k = TAU * t / T, o = {};
    o.body = { r: [0.07, 0, 0], p: [0, 0.006 * S(k), 0.01] };
    o.head = { r: [-0.06 + 0.02 * S(k), 0.05 * S(k * 0.5), 0.24 + 0.025 * S(k)] };
    o.tail = { r: [-0.05, 0, 0] };
    const tw = 0.1 * Math.max(0, S(k * 2 + 1)) ** 3; // tiny wing twitch
    wings(o, w(0.1 + tw, { fwd: -0.12, e: 0.05 * S(k), twist: 0.08 }), w(0.1 + 0.02 * S(k), { fwd: -0.1, e: 0.03 }));
    return o;
  }],
  ['think', 3.0, true, (t, T) => {
    const k = TAU * t / T, o = {};
    o.body = { r: [0.03, 0, -0.05 * S(k)], p: [0, 0.004 * S(k), 0] };
    o.head = { r: [-0.1, 0.22 * S(k), -0.26 + 0.05 * S(k * 2)] };
    wing(o, 1, 0.42 + 0.04 * S(k * 2), { fwd: -1.0, e: 0.9, tip: 0.2 }); // wing tucked up to the beak
    wing(o, -1, 0.05, {});
    o.tail = { r: [0.05 * S(k), 0, 0] };
    return o;
  }],
  ['speak', 1.2, true, (t, T) => {
    const k = TAU * t / T, o = {};
    o.body = { r: [0.03 * S(k * 2), 0, 0.015 * S(k)], p: [0, 0.012 * Math.abs(S(k)), 0] };
    o.head = { r: [0.07 * S(k * 2 + 0.5) - 0.02, 0.1 * S(k), 0.05 * S(k + 1)] };
    o.tail = { r: [0.06 * S(k * 2), 0, 0] };
    wings(o, w(0.12 + 0.07 * S(k * 2), { e: 0.06 * S(k * 2 + 0.5), tip: 0.05 * S(k * 2 + 1) }), w(0.12 + 0.07 * S(k * 2 + 1.4), { e: 0.06 * S(k * 2 + 1.9), tip: 0.04 * S(k * 2) }));
    return o;
  }],
  ['explain', 2.4, true, (t, T) => {
    const k = TAU * t / T, o = {};
    o.body = { r: [0.06 + 0.03 * S(k), 0, 0.03 * S(k)], p: [0, 0.01 * Math.abs(S(k)), 0.012] };
    o.head = { r: [0.05 * S(k * 2), 0.15 * S(k), 0.1 * S(k + 1)] };
    o.tail = { r: [0.05 * S(k * 2), 0, 0] };
    // presenting gestures: wings sweep open one after the other
    const a = 0.5 + 0.5 * S(k - 0.4), b = 0.5 + 0.5 * S(k + Math.PI - 0.4);
    wing(o, 1, 0.2 + 0.85 * a, { fwd: -0.45 * a, e: 0.35 * a, tip: 0.3 * a });
    wing(o, -1, 0.2 + 0.85 * b, { fwd: -0.45 * b, e: 0.35 * b, tip: 0.3 * b });
    return o;
  }],
  ['happy', 1.0, true, (t, T) => {
    const k = TAU * t / T, o = {};
    o.body = { r: [0.04 * S(k * 2), 0, 0.05 * S(k)], p: [0, 0.035 * Math.abs(S(k)), 0] };
    o.head = { r: [-0.04, 0.08 * S(k), 0.14 * S(k)] };
    o.tail = { r: [0.12 * S(k * 2), 0.18 * S(k), 0] };
    wings(o, w(0.38 + 0.28 * S(k * 2), { e: 0.15 * S(k * 2 + 1), tip: 0.2 * S(k * 2 + 1.6) }), w(0.38 + 0.28 * S(k * 2), { e: 0.15 * S(k * 2 + 1), tip: 0.2 * S(k * 2 + 1.6) }));
    return o;
  }],
  ['excited', 0.6, true, (t, T) => {
    const k = TAU * t / T, o = {};
    o.body = { r: [0.05 * S(k * 2), 0, 0.05 * S(k)], p: [0, 0.055 * Math.abs(S(k)), 0] };
    o.head = { r: [-0.08 + 0.05 * S(k * 2), 0.08 * S(k), 0.1 * S(k)] };
    o.tail = { r: [0.15 * S(k * 2), 0, 0] };
    const ph = 0.9 + 0.5 * S(k * 2);
    wings(o, w(ph, { e: 0.3 * S(k * 2 - 0.8), tip: 0.4 * S(k * 2 - 1.6) }));
    o.legL = { r: [0.1 * S(k * 2), 0, 0] }; o.legR = { r: [0.1 * S(k * 2), 0, 0] };
    return o;
  }],
  ['surprised', 1.4, false, (t) => {
    const j = seg(t, 0, 0.14) - seg(t, 0.14, 0.5) * 0.7, o = {};
    o.body = { r: [-0.16 * j, 0, 0], p: [0, 0.08 * j, 0] };
    o.head = { r: [-0.18 * j, 0, 0.05 * S(t * 18) * (1 - seg(t, 0.3, 1.0))] };
    o.tail = { r: [0.3 * j, 0, 0] };
    const f = 0.95 * (seg(t, 0, 0.12) - seg(t, 0.12, 0.7) * 0.75);
    wings(o, w(0.05 + f, { e: 0.3 * f, tip: 0.3 * f }));
    return o;
  }],
  ['confused', 2.6, true, (t, T) => {
    const k = TAU * t / T, o = {};
    const tilt = 0.3 * Math.sign(S(k)) * Math.min(1, Math.abs(S(k)) * 3);
    o.body = { r: [0.02, 0, -0.03 * S(k)], p: [0, 0.003 * S(k * 2), 0] };
    o.head = { r: [0.04 * S(k * 2), 0.18 * S(k + 1.2), tilt] };
    o.tail = { r: [0.05 * S(k), 0.1 * S(k), 0] };
    wing(o, 1, 0.12 + 0.05 * S(k), { fwd: -0.1 }); wing(o, -1, 0.45 + 0.35 * Math.max(0, S(k + 2)), { fwd: -0.7, e: 0.6 * Math.max(0, S(k + 2)) }); // scratching its head
    return o;
  }],
  ['calm', 4.5, true, (t, T) => {
    const k = TAU * t / T, o = {};
    o.body = { r: [0.025 * S(k), 0, 0], p: [0, 0.012 * S(k), 0] };
    o.head = { r: [0.03 * S(k + 0.4), 0.12 * S(k * 0.5), 0.02 * S(k * 0.5 + 1)] };
    o.tail = { r: [0.03 * S(k), 0, 0] };
    wings(o, w(0.02 + 0.03 * S(k)));
    return o;
  }],
  ['sleep', 5.0, true, (t, T) => {
    const k = TAU * t / T, o = {};
    o.body = { r: [0.12 + 0.015 * S(k), 0, 0], p: [0, -0.03 + 0.008 * S(k), 0.01] };
    o.head = { r: [0.32 + 0.02 * S(k), 0, 0.05] };
    o.tail = { r: [0.05, 0, 0] };
    wings(o, w(0.0));
    return o;
  }],
  ['fly', 0.5, true, (t, T) => {
    const k = TAU * t / T, o = {};
    const ph = 1.05 + 0.72 * S(k);
    o.body = { r: [-0.14 + 0.05 * S(k + 1.6), 0, 0], p: [0, 0.05 * S(k + 1.2), 0] };
    o.head = { r: [0.12 - 0.04 * S(k + 1.6), 0, 0] };
    o.tail = { r: [0.28 - 0.1 * S(k + 1.2), 0, 0] };
    wings(o, w(ph, { e: 0.46 * S(k - 0.9), tip: 0.4 * S(k - 1.7), fwd: -0.05 }));
    o.legL = { r: [0.9, 0, 0] }; o.legR = { r: [0.9, 0, 0] };
    return o;
  }],
  ['land', 1.2, false, (t) => {
    const fl = 1.0 - seg(t, 0.55, 1.15), o = {};
    const flap = 1.5 + 0.12 * S(t * 26) * (1 - seg(t, 0.2, 0.55));
    o.body = { r: [-0.55 * (1 - seg(t, 0.5, 1.15)), 0, 0], p: [0, 0.08 * (1 - seg(t, 0.15, 0.7)), 0] };
    o.head = { r: [0.28 * (1 - seg(t, 0.3, 1)), 0, 0] };
    o.tail = { r: [0.6 * (1 - seg(t, 0.4, 1.1)), 0, 0] };
    const f = flap * fl; wings(o, w(f, { e: 0.3 * fl, tip: 0.25 * fl, fwd: -0.25 * fl }));
    const lg = (1 - seg(t, 0.1, 0.5)) * 0.9 - 0.6 * seg(t, 0.35, 0.6) * (1 - seg(t, 0.6, 1.0)); o.legL = { r: [lg, 0, 0] }; o.legR = { r: [lg, 0, 0] };
    return o;
  }],
  ['takeoff', 0.9, false, (t) => {
    const crouch = seg(t, 0, 0.22) - seg(t, 0.22, 0.34), o = {};
    const up = seg(t, 0.22, 0.5);
    o.body = { r: [0.28 * crouch - 0.18 * up, 0, 0], p: [0, -0.06 * crouch + 0.1 * up, 0] };
    o.head = { r: [0.15 * crouch, 0, 0] };
    o.tail = { r: [0.2 * up, 0, 0] };
    const f = (0.1 * crouch) + up * (1.05 + 0.72 * S((t - 0.3) * TAU * 2));
    wings(o, w(Math.max(0, f), { e: 0.4 * up * S((t - 0.3) * TAU * 2 - 0.9), tip: 0.3 * up }));
    o.legL = { r: [-0.5 * crouch + 0.9 * up, 0, 0] }; o.legR = { r: [-0.5 * crouch + 0.9 * up, 0, 0] };
    return o;
  }],
  // Explaining: the owl turns toward the selected content and points at it with one wing (left wing = toward screen-right).
  ['point', 1.8, true, (t, T) => pointClip(t, T, 1)],
  ['pointL', 1.8, true, (t, T) => pointClip(t, T, -1)],
  // Welcome: both wings lift and wave hello.
  ['welcome', 2.3, false, (t) => {
    const up = seg(t, 0, 0.3) - seg(t, 1.9, 2.3), o = {};
    const w = 1.25 * up + 0.22 * up * S(t * 17);
    o.body = { r: [-0.04 * up, 0, 0.05 * up * S(t * 8.5)], p: [0, 0.02 * up * Math.abs(S(t * 8.5)), 0] };
    o.head = { r: [-0.06 * up, 0.12 * up * S(t * 4.2), 0.16 * up * S(t * 8.5)] };
    o.tail = { r: [0.12 * up * S(t * 17), 0, 0] };
    wings(o, w ? [w, { e: 0.35 * up * S(t * 17 - 0.8), tip: 0.3 * up * S(t * 17 - 1.5) }] : [0, {}], [w, { e: 0.35 * up * S(t * 17 - 0.8), tip: 0.3 * up * S(t * 17 - 1.5) }]);
    return o;
  }],
  // Happy: a small celebratory jump (crouch, spring up with wings raised, land with a bounce).
  ['celebrate', 1.4, false, (t) => {
    const crouch = seg(t, 0, 0.2) - seg(t, 0.2, 0.3), air = seg(t, 0.22, 0.5) - seg(t, 0.5, 0.82), o = {};
    const rebound = 0.35 * Math.max(0, S((t - 0.82) * 11)) * (1 - seg(t, 0.82, 1.3));
    o.body = { r: [0.18 * crouch - 0.12 * air, 0, 0.04 * air * S(t * 20)], p: [0, -0.05 * crouch + 0.15 * air + 0.03 * rebound, 0] };
    o.head = { r: [0.1 * crouch - 0.08 * air, 0, 0.1 * air * S(t * 12)] };
    o.tail = { r: [0.25 * air, 0, 0] };
    const f = 1.55 * air + 0.5 * rebound + 0.15 * crouch + 0.2 * air * S(t * 24);
    wings(o, w(Math.max(0, f), { e: 0.3 * air * S(t * 24 - 0.8), tip: 0.3 * air }));
    o.legL = { r: [-0.4 * crouch + 0.7 * air, 0, 0] }; o.legR = { r: [-0.4 * crouch + 0.7 * air, 0, 0] };
    return o;
  }],
  ['wave', 1.7, false, (t) => {
    const up = seg(t, 0, 0.25) - seg(t, 1.35, 1.7), o = {};
    o.body = { r: [0, 0, -0.06 * up], p: [0, 0, 0] };
    o.head = { r: [0, 0.12 * up, 0.14 * up * S(t * 8)] };
    wing(o, 1, 1.75 * up, { e: 0.55 * S(t * 14) * up, tip: 0.45 * S(t * 14 - 0.8) * up });
    wing(o, -1, 0.04, {});
    o.tail = { r: [0.1 * up * S(t * 10), 0, 0] };
    return o;
  }],
];

// Sample a definition into THREE.AnimationClip. rest: name -> THREE.Vector3 local rest position.
export function buildClips(rest) {
  return CLIP_DEFS.map(([name, T, loop, fn]) => {
    const n = loop ? 16 : Math.max(8, Math.round(T * 24));
    const times = [], frames = [];
    for (let i = 0; i <= n; i++) { const t = (i / n) * T; times.push(t); frames.push(fn(t, T)); }
    if (loop) frames[n] = frames[0];
    const bones = new Set(); frames.forEach((f) => Object.keys(f).forEach((b) => bones.add(b)));
    const tracks = [];
    const q = new THREE.Quaternion(), e = new THREE.Euler();
    for (const b of bones) {
      const qs = []; let hasP = false; const ps = [];
      for (const f of frames) {
        const d = f[b] || { r: [0, 0, 0] };
        e.set(...(d.r || [0, 0, 0]), 'XYZ'); q.setFromEuler(e); qs.push(q.x, q.y, q.z, q.w);
        if (d.p) { hasP = true; }
        const r0 = rest[b]; const p = d.p || [0, 0, 0]; ps.push(r0.x + p[0], r0.y + p[1], r0.z + p[2]);
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(`${b}.quaternion`, times, qs));
      if (hasP) tracks.push(new THREE.VectorKeyframeTrack(`${b}.position`, times, ps));
    }
    return new THREE.AnimationClip(name, T, tracks);
  });
}
