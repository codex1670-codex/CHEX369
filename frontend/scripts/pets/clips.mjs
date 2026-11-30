// Baked skeletal clips for every pet. Same state names the OwlEngine already understands (idle, listen, think, speak, explain, happy,
// excited, surprised, confused, calm, sleep, fly, land, takeoff, wave, welcome, celebrate, point, pointL). Each frame is a map of
// bone -> { r: [x,y,z] euler delta, p: [x,y,z] position delta } from the rest pose. Owls flap wings and fly; cats and foxes bound
// along on their paws (a run-in-place cycle while the dock slides across the screen). Face bones are left to the expression layer.
const TAU = Math.PI * 2, S = Math.sin;
const ease = (x) => (x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x));
const seg = (t, a, b) => ease((t - a) / (b - a));
const pulse = (t, a, b) => seg(t, a, (a + b) / 2) * (1 - seg(t, (a + b) / 2, b));

export function buildClips(species) {
  const owl = species === 'owl'; const L = owl ? 'wing' : 'arm';
  // one limb: phi = raise away from the body (0 folded/hanging, ~1.57 straight out), fwd = swing forward (negative = forward)
  const limb = (o, side, phi, { fwd = 0, e = 0, tip = 0, twist = 0 } = {}) => {
    const n = side > 0 ? 'L' : 'R'; const roll = owl ? -1.15 * Math.min(1, Math.max(0, (phi - 0.35) / 0.9)) : 0;
    o[`${L}${n}1`] = { r: [fwd + roll, twist * side, side * phi] }; o[`${L}${n}2`] = { r: [0, 0, side * e] }; o[`${L}${n}3`] = { r: [0, 0, side * tip] };
  };
  const limbs = (o, a, b = a) => { limb(o, 1, ...[].concat(a)); limb(o, -1, ...[].concat(b)); };
  const l = (phi, opt) => [phi, opt];
  const tail = (o, k, amp, lean = 0, lag = 0.7) => {
    if (owl) { o.tail = { r: [lean + amp * 0.4 * S(k), amp * S(k), 0] }; return; }
    o.tail = { r: [lean, 0, amp * S(k)] }; o.tail2 = { r: [0, 0, amp * 0.9 * S(k - lag)] }; o.tail3 = { r: [0, 0, amp * 0.9 * S(k - lag * 2)] };
  };
  const D = [];
  const FAST = new Set(['fly', 'excited', 'speak', 'happy', 'surprised', 'takeoff', 'land', 'celebrate']);
  const add = (name, duration, loop, fn) => D.push({ name, duration, loop, fps: FAST.has(name) ? 20 : 12, frames: (t, T) => fn(t, T) });

  add('idle', 3.2, true, (t, T) => { const k = TAU * t / T, o = {}; o.body = { r: [0.02 * S(k), 0, 0.012 * S(k + 1)], p: [0, 0.008 * S(k), 0] }; o.head = { r: [0.02 * S(k + 0.6), 0.1 * S(k * 0.5 + 0.4), 0.03 * S(k * 0.5)] }; tail(o, k, owl ? 0.04 : 0.16, 0, 0.8); limbs(o, l(0.03 + 0.02 * S(k)), l(0.03 + 0.02 * S(k + 0.3))); return o; });
  add('calm', 4.0, true, (t, T) => { const k = TAU * t / T, o = {}; o.body = { r: [0.015 * S(k), 0, 0], p: [0, 0.012 * S(k), 0] }; o.head = { r: [0.04 + 0.01 * S(k), 0.05 * S(k * 0.5), 0.02 * S(k)] }; tail(o, k, owl ? 0.02 : 0.07, 0, 1.0); limbs(o, l(0.02)); return o; });
  add('listen', 2.4, true, (t, T) => { const k = TAU * t / T, o = {}; o.body = { r: [0.07, 0, 0], p: [0, 0.006 * S(k), 0.01] }; o.head = { r: [-0.06 + 0.02 * S(k), 0.05 * S(k * 0.5), 0.24 + 0.025 * S(k)] }; tail(o, k * 2, owl ? 0.03 : 0.1, -0.04); limbs(o, l(0.1 + 0.08 * Math.max(0, S(k * 2 + 1)) ** 3, { fwd: -0.12 }), l(0.1, { fwd: -0.1 })); return o; });
  add('think', 3.0, true, (t, T) => {
    const k = TAU * t / T, o = {}; o.body = { r: [0.03, 0, -0.05 * S(k)], p: [0, 0.004 * S(k), 0] }; o.head = { r: [-0.1, 0.22 * S(k), -0.26 + 0.05 * S(k * 2)] };
    if (owl) limb(o, 1, 0.42 + 0.04 * S(k * 2), { fwd: -1.0, e: 0.9, tip: 0.2 }); else limb(o, 1, 0.5 + 0.03 * S(k * 2), { fwd: -1.15, e: -1.5, tip: -0.3 });   // paw up to the chin
    limb(o, -1, 0.05, {}); tail(o, k, owl ? 0.05 : 0.2, 0, 0.9); return o;
  });
  add('speak', 1.6, true, (t, T) => { const k = TAU * t / T, o = {}; o.body = { r: [0.03 * S(k * 2), 0, 0], p: [0, 0.01 * Math.abs(S(k * 2)), 0] }; o.head = { r: [-0.03 + 0.05 * S(k * 2 + 0.5), 0.1 * S(k), 0.05 * S(k + 1)] }; tail(o, k * 2, owl ? 0.05 : 0.2, 0, 0.7); limbs(o, l(0.12 + 0.1 * Math.max(0, S(k * 2)), { fwd: -0.15 }), l(0.1 + 0.08 * Math.max(0, S(k * 2 + 2)), { fwd: -0.1 })); return o; });
  add('explain', 2.8, true, (t, T) => { const k = TAU * t / T, o = {}; o.body = { r: [0.04, 0.08 * S(k), 0], p: [0, 0.008 * S(k * 2), 0] }; o.head = { r: [-0.04 + 0.04 * S(k * 2), 0.14 * S(k), 0.06 * S(k + 1)] }; tail(o, k * 2, owl ? 0.05 : 0.18, 0, 0.7); limb(o, 1, 0.9 + 0.5 * S(k * 2) ** 2, { fwd: -0.35 + 0.15 * S(k * 2), e: 0.35, tip: 0.1 }); limb(o, -1, 0.6 + 0.5 * S(k * 2 + 2) ** 2, { fwd: -0.3, e: 0.3, tip: 0.1 }); return o; });
  add('happy', 1.6, true, (t, T) => { const k = TAU * t / T, o = {}; o.root = { p: [0, 0.035 * Math.abs(S(k)), 0] }; o.body = { r: [0.04 * S(k * 2), 0, 0.05 * S(k)] }; o.head = { r: [-0.08 * Math.abs(S(k)), 0.1 * S(k), 0.1 * S(k)] }; tail(o, k * 2, owl ? 0.1 : 0.55, 0, 0.6); limbs(o, l(0.35 + 0.3 * Math.abs(S(k)), { fwd: -0.2 }), l(0.35 + 0.3 * Math.abs(S(k + 1)), { fwd: -0.2 })); return o; });
  add('excited', 1.0, true, (t, T) => { const k = TAU * t / T, o = {}; o.root = { p: [0, 0.06 * Math.abs(S(k)), 0] }; o.body = { r: [0.05 * S(k * 2), 0, 0.07 * S(k)] }; o.head = { r: [-0.12 * Math.abs(S(k)), 0.12 * S(k), 0.12 * S(k)] }; tail(o, k * 2, owl ? 0.15 : 0.7, 0, 0.5); limbs(o, l(0.9 + 0.5 * Math.abs(S(k)), { fwd: -0.15 }), l(0.9 + 0.5 * Math.abs(S(k + 0.8)), { fwd: -0.15 })); return o; });
  add('surprised', 1.1, false, (t, T) => { const u = t / T, o = {}; const j = pulse(u, 0, 0.5); o.root = { p: [0, 0.07 * j, -0.03 * j] }; o.body = { r: [-0.18 * j, 0, 0] }; o.head = { r: [-0.2 * j, 0, 0] }; tail(o, u * 12, owl ? 0.12 * (1 - u) : 0.5 * (1 - u), 0.25 * j, 0.5); limbs(o, l(1.0 * j + 0.05, { fwd: -0.2 * j }), l(1.0 * j + 0.05, { fwd: -0.2 * j })); return o; });
  add('confused', 2.6, true, (t, T) => { const k = TAU * t / T, o = {}; o.body = { r: [0.02, 0.06 * S(k), -0.04 * S(k)] }; o.head = { r: [0.02, 0.24 * S(k), 0.22 * S(k + 0.5)] }; tail(o, k, owl ? 0.05 : 0.3, 0, 1.0); if (owl) limbs(o, l(0.08 + 0.04 * S(k)), l(0.08)); else { limb(o, 1, 0.5 + 0.1 * S(k * 3), { fwd: -1.0, e: -1.2, tip: -0.3 }); limb(o, -1, 0.05, {}); } return o; });
  add('sleep', 4.0, true, (t, T) => { const k = TAU * t / T, o = {}; o.body = { r: [0.1 + 0.015 * S(k), 0, 0], p: [0, -0.03 + 0.01 * S(k), 0] }; o.head = { r: [0.38 + 0.02 * S(k), 0.05, 0.12] }; tail(o, k, owl ? 0.01 : 0.04, 0.05, 1.2); limbs(o, l(0.02), l(0.02)); return o; });

  // sad: head and ears droop, slow shallow breathing, tail low, arms hang
  add('sad', 3.6, true, (t, T) => { const k = TAU * t / T, o = {}; o.body = { r: [0.09 + 0.012 * S(k), 0, 0.02 * S(k * 0.5)], p: [0, -0.02 + 0.006 * S(k), 0] }; o.head = { r: [0.3 + 0.02 * S(k), 0.06 * S(k * 0.5), -0.07] }; tail(o, k, owl ? 0.01 : 0.05, owl ? 0.2 : 0.35, 1.1); limbs(o, l(0.015), l(0.015)); return o; });
  // curious: leans in, head tilts side to side, one paw / wing lifts a little
  add('curious', 2.6, true, (t, T) => { const k = TAU * t / T, o = {}; o.body = { r: [0.1 + 0.02 * S(k), 0.06 * S(k * 0.5), 0], p: [0, 0.006 * S(k), 0.015] }; o.head = { r: [-0.1 + 0.03 * S(k * 2), 0.32 * S(k * 0.5), 0.26 * S(k * 0.5 + 0.6)] }; tail(o, k * 2, owl ? 0.05 : 0.28, 0, 0.8); limb(o, 1, 0.3 + 0.12 * Math.max(0, S(k * 2)), { fwd: -0.5, e: owl ? 0.2 : -0.5 }); limb(o, -1, 0.05, {}); return o; });

  if (owl) {
    add('fly', 0.55, true, (t, T) => { const k = TAU * t / T, o = {}; const fl = S(k); o.root = { p: [0, 0.03 * S(k + 1.2), 0] }; o.body = { r: [0.28 + 0.03 * S(k * 2), 0, 0] }; o.head = { r: [-0.22, 0, 0] }; o.tail = { r: [0.3 + 0.1 * S(k + 0.5), 0, 0] }; limbs(o, l(0.95 + 0.85 * fl, { fwd: -0.1 * fl, e: 0.18 * S(k - 0.7), tip: 0.3 * S(k - 1.2) }), l(0.95 + 0.85 * fl, { fwd: -0.1 * fl, e: 0.18 * S(k - 0.7), tip: 0.3 * S(k - 1.2) })); return o; });
    add('takeoff', 0.8, false, (t, T) => { const u = t / T, o = {}; const crouch = pulse(u, 0, 0.4), up = seg(u, 0.35, 0.9); o.root = { p: [0, -0.04 * crouch + 0.1 * up, 0] }; o.body = { r: [0.25 * crouch + 0.28 * up, 0, 0] }; o.head = { r: [-0.2 * up, 0, 0] }; const fl = S(u * TAU * 2.2); limbs(o, l(0.2 + 1.2 * up + 0.5 * Math.max(0, fl) * up, {})); return o; });
    add('land', 1.2, false, (t, T) => { const u = t / T, o = {}; const flap = (1 - seg(u, 0.1, 0.55)) * 1.1; const bounce = pulse(u, 0.45, 0.8); o.root = { p: [0, 0.07 * (1 - seg(u, 0, 0.45)) - 0.03 * bounce, 0] }; o.body = { r: [-0.18 * (1 - seg(u, 0, 0.4)) + 0.1 * bounce, 0, 0] }; o.head = { r: [0.1 * (1 - seg(u, 0, 0.5)), 0, 0] }; o.tail = { r: [-0.25 * (1 - seg(u, 0, 0.5)), 0, 0] }; const fl = S(u * TAU * 3) * (1 - seg(u, 0.1, 0.6)); limbs(o, l(0.05 + flap * (0.7 + 0.3 * fl), {}), l(0.05 + flap * (0.7 + 0.3 * fl), {})); return o; });
  } else {
    // run in place: bounding stride, paws swinging, tail streaming behind
    add('fly', 0.5, true, (t, T) => {
      const k = TAU * t / T, o = {}; o.root = { p: [0, 0.045 * Math.abs(S(k)), 0] }; o.body = { r: [0.2 + 0.05 * S(k * 2), 0, 0.03 * S(k)] }; o.head = { r: [-0.14 + 0.04 * S(k * 2 + 1), 0, 0] };
      limb(o, 1, 0.12, { fwd: -1.0 * S(k), e: -0.5 * Math.max(0, S(k)) }); limb(o, -1, 0.12, { fwd: 1.0 * S(k), e: -0.5 * Math.max(0, -S(k)) });
      o.legL = { r: [0.7 * S(k + Math.PI), 0, 0] }; o.legR = { r: [0.7 * S(k), 0, 0] }; tail(o, k * 2, 0.15, -0.85, 0.6); return o;
    });
    add('takeoff', 0.7, false, (t, T) => { const u = t / T, o = {}; const crouch = pulse(u, 0, 0.45), leap = seg(u, 0.4, 0.85); o.root = { p: [0, -0.05 * crouch + 0.08 * leap, 0] }; o.body = { r: [0.3 * crouch + 0.22 * leap, 0, 0] }; o.head = { r: [-0.1 * leap, 0, 0] }; limbs(o, l(0.15, { fwd: 0.5 * crouch - 1.3 * leap })); tail(o, u * 8, 0.1, -0.6 * leap + 0.2 * crouch, 0.5); return o; });
    add('land', 1.2, false, (t, T) => { const u = t / T, o = {}; const skid = 1 - seg(u, 0, 0.5), bounce = pulse(u, 0.45, 0.8); o.root = { p: [0, 0.05 * (1 - seg(u, 0, 0.3)) - 0.03 * bounce, 0] }; o.body = { r: [-0.22 * skid + 0.12 * bounce, 0, 0] }; o.head = { r: [0.1 * skid, 0, 0] }; limbs(o, l(0.2 * skid, { fwd: -0.9 * skid })); tail(o, u * 14, 0.35 * (1 - u), -0.4 * skid, 0.6); return o; });
  }
  add('wave', 1.6, false, (t, T) => { const u = t / T, k = TAU * u * 3, o = {}; const up = pulse(u, 0, 1); o.body = { r: [0.02, 0, -0.06 * up] }; o.head = { r: [0, 0.1 * up, 0.1 * up] }; tail(o, k, owl ? 0.06 : 0.45 * up, 0, 0.6); if (owl) limb(o, 1, 1.6 * up + 0.05, { fwd: -0.2 * up, e: 0.25 * S(k) * up, tip: 0.3 * S(k - 0.5) * up }); else limb(o, 1, 2.35 * up + 0.05, { fwd: -0.25 * up, e: 0.55 * S(k) * up, tip: 0.35 * S(k - 0.5) * up }); limb(o, -1, 0.04, {}); return o; });
  add('welcome', 1.8, false, (t, T) => { const u = t / T, o = {}; const up = pulse(u, 0, 1); o.body = { r: [-0.04 * up, 0, 0], p: [0, 0.01 * up, 0] }; o.head = { r: [-0.08 * up, 0, 0] }; tail(o, u * 12, owl ? 0.06 : 0.4 * up, 0, 0.6); limbs(o, l((owl ? 1.1 : 1.3) * up + 0.04, { fwd: -0.15 * up, e: 0.15 * up }), l((owl ? 1.1 : 1.3) * up + 0.04, { fwd: -0.15 * up, e: 0.15 * up })); return o; });
  add('celebrate', 1.8, false, (t, T) => { const u = t / T, k = TAU * u * 2, o = {}; const up = pulse(u, 0, 1); o.root = { p: [0, 0.09 * Math.abs(S(k)) * up, 0] }; o.body = { r: [-0.06 * up, 0, 0.06 * S(k * 2) * up] }; o.head = { r: [-0.14 * up, 0.12 * S(k * 2) * up, 0.1 * S(k * 2) * up] }; tail(o, k * 4, owl ? 0.15 : 0.7 * up, 0, 0.5); limbs(o, l((owl ? 1.5 : 2.6) * up + 0.04, { fwd: -0.15 * up, e: 0.2 * S(k * 4) * up }), l((owl ? 1.5 : 2.6) * up + 0.04, { fwd: -0.15 * up, e: 0.2 * S(k * 4 + 1) * up })); return o; });
  for (const [name, dir] of [['point', 1], ['pointL', -1]]) add(name, 2.0, true, (t, T) => {
    const k = TAU * t / T, o = {}; o.body = { r: [0.05, 0, -0.06 * dir], p: [0, 0.006 * S(k * 2), 0.01] }; o.head = { r: [0.03, 0.34 * dir, 0.1 * dir + 0.03 * S(k * 2)] }; tail(o, k * 2, owl ? 0.05 : 0.2, 0, 0.7);
    const jab = 0.5 + 0.5 * S(k * 2 - 1); limb(o, dir, (owl ? 1.3 : 1.45) + 0.1 * jab, { fwd: -0.15 - (owl ? 0 : 0.5), e: 0.04 * jab, tip: 0.02 }); limb(o, -dir, 0.05, {}); return o;
  });
  return D;
}
