import { memo } from 'react';
import './sprite.css';

// The six CHEX companions, drawn as light SVG (no WebGL, no downloads). Every part that moves has a class that sprite.css animates from the
// dock's data-state:  .cmp-all (body)  .cmp-head  .cmp-eye  .cmp-mouth  .cmp-wing l|r (owls)  .cmp-arm l|r  .cmp-leg l|r  .cmp-tail (cats, foxes)
// Owls fly. Cats and foxes RUN (legs, bounce, streaming tail).

const Shadow = () => <ellipse className="cmp-shadow" cx="60" cy="125" rx="28" ry="4" fill="rgba(0,0,0,.22)" />;
const Eye = ({ cx, cy, r, iris, rim, pupil = '#1b1226' }) => (
  <g className="cmp-eye">
    <circle cx={cx} cy={cy} r={r} fill="#fff" />
    <circle cx={cx} cy={cy + r * 0.08} r={r * 0.74} fill={iris} stroke={rim} strokeWidth="1" />
    <circle cx={cx} cy={cy + r * 0.1} r={r * 0.4} fill={pupil} />
    <circle cx={cx - r * 0.3} cy={cy - r * 0.28} r={r * 0.24} fill="#fff" />
    <circle cx={cx + r * 0.28} cy={cy + r * 0.3} r={r * 0.1} fill="#fff" opacity=".85" />
  </g>
);
const Glasses = ({ x1, x2, y, r }) => (
  <g fill="none" stroke="#c8922f" strokeWidth="2.4" strokeLinecap="round">
    <circle cx={x1} cy={y} r={r} /><circle cx={x2} cy={y} r={r} /><path d={`M${x1 + r} ${y}q${(x2 - x1 - 2 * r) / 2} -3 ${x2 - x1 - 2 * r} 0`} />
  </g>
);
const Whiskers = ({ y = 62 }) => (
  <g stroke="#fff" strokeWidth="1.1" strokeLinecap="round" opacity=".85">
    <path d={`M30 ${y}l-14 -3M30 ${y + 4}l-14 2M90 ${y}l14 -3M90 ${y + 4}l14 2`} />
  </g>
);
const Legs = ({ fur, dark }) => (
  <g>
    <g className="cmp-leg l"><ellipse cx="46" cy="121" rx="9" ry="6" fill={fur} /><path d="M42 123v2M46 123v2M50 123v2" stroke={dark} strokeWidth="1.3" strokeLinecap="round" /></g>
    <g className="cmp-leg r"><ellipse cx="74" cy="121" rx="9" ry="6" fill={fur} /><path d="M70 123v2M74 123v2M78 123v2" stroke={dark} strokeWidth="1.3" strokeLinecap="round" /></g>
  </g>
);

/* ------------------------------------------------------------------ OWLS (they fly) */
function Ollie() {
  const base = '#8a5a3a', dark = '#5a3822', belly = '#f0dcc0', face = '#f7e8d2';
  return (
    <g className="cmp-all">
      <Shadow />
      <g className="cmp-wing l"><path d="M28 70c-16 20-8 46 2 54 8-8 14-26 14-46z" fill="#6f4529" /></g>
      <g className="cmp-wing r"><path d="M92 70c16 20 8 46 -2 54 -8-8 -14-26 -14-46z" fill="#6f4529" /></g>
      <ellipse cx="60" cy="90" rx="32" ry="34" fill={base} />
      <ellipse cx="60" cy="96" rx="21" ry="26" fill={belly} />
      <path d="M47 92q4 4 8 0M59 92q4 4 8 0M53 104q4 4 8 0M65 104q4 4 8 0M47 114q4 4 8 0M59 114q4 4 8 0" stroke="#c9a47a" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <g className="cmp-head">
        <path d="M24 44L28 14L48 32zM96 44L92 14L72 32z" fill={dark} />
        <ellipse cx="60" cy="50" rx="39" ry="32" fill={base} />
        <circle cx="42" cy="51" r="20" fill={face} /><circle cx="78" cy="51" r="20" fill={face} />
        <Eye cx={42} cy={51} r={13} iris="#2f9d8a" rim="#1f6e60" /><Eye cx={78} cy={51} r={13} iris="#2f9d8a" rim="#1f6e60" />
        <Glasses x1={42} x2={78} y={51} r={16.5} />
        <path className="cmp-mouth" d="M53 62h14l-7 12z" fill="#f2a93b" />
      </g>
      <path d="M28 78q32 18 64 0l3 13q-35 18 -70 0z" fill="#5b82c8" />
      <path d="M36 84v8M46 88v8M56 90v8M66 90v8M76 88v8M86 84v8" stroke="#3f62a8" strokeWidth="1.4" opacity=".6" />
      <path d="M74 90l14 2l-4 20l-14 -3z" fill="#5b82c8" /><path d="M76 108l10 2M75 112l10 2" stroke="#8fb0ea" strokeWidth="1.5" />
      <circle cx="60" cy="101" r="7" fill="#e0b043" stroke="#a97a1c" strokeWidth="1.2" />
      <text x="60" y="104.4" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#7a4a10" fontFamily="system-ui,sans-serif">C</text>
      <path d="M46 123l-3 5M50 123l-1 5M54 123l1 5M66 123l-1 5M70 123l1 5M74 123l3 5" stroke="#e59a2f" strokeWidth="3" strokeLinecap="round" />
    </g>
  );
}
function BabyOllie() {
  const base = '#b98a64', belly = '#f9ebd8', face = '#fdf1e3';
  return (
    <g className="cmp-all">
      <Shadow />
      <g className="cmp-wing l"><path d="M34 84c-18 -4 -26 -22 -30 -34 12 -2 28 6 38 22z" fill="#9c6e4b" /></g>
      <g className="cmp-wing r"><path d="M86 84c18 -4 26 -22 30 -34 -12 -2 -28 6 -38 22z" fill="#9c6e4b" /></g>
      <ellipse cx="60" cy="98" rx="26" ry="26" fill={base} />
      <ellipse cx="60" cy="102" rx="17" ry="20" fill={belly} />
      <g className="cmp-head">
        <path d="M22 40L24 12L46 28zM98 40L96 12L74 28z" fill="#8b5f3e" />
        <ellipse cx="60" cy="52" rx="43" ry="37" fill={base} />
        <ellipse cx="60" cy="58" rx="36" ry="28" fill={face} />
        <Eye cx={42} cy={52} r={15} iris="#7a4220" rim="#4b2610" /><Eye cx={78} cy={52} r={15} iris="#7a4220" rim="#4b2610" />
        <ellipse cx="29" cy="68" rx="6" ry="4" fill="#ff9fb4" opacity=".6" /><ellipse cx="91" cy="68" rx="6" ry="4" fill="#ff9fb4" opacity=".6" />
        <path d="M54 63h12l-6 8z" fill="#f2a93b" />
        <path className="cmp-mouth" d="M55 71q5 6 10 0z" fill="#e0563c" />
      </g>
      <path d="M40 86q20 10 40 0l1 7q-21 10 -42 0z" fill="#6a4fb8" />
      <circle cx="60" cy="97" r="4.6" fill="#f0c04a" stroke="#b3811c" strokeWidth="1" />
      <path d="M48 121l-2 5M52 121l0 5M56 121l1 5M64 121l-1 5M68 121l0 5M72 121l2 5" stroke="#f08f8f" strokeWidth="3" strokeLinecap="round" />
    </g>
  );
}

/* ------------------------------------------------------------------ CATS (they run) */
function Mimi() {
  const fur = '#f9d9bd', pink = '#f3b9c6';
  return (
    <g className="cmp-all">
      <Shadow />
      <g className="cmp-tail"><path d="M84 112c22 2 30 -16 18 -30 -4 -4 -9 0 -6 5 6 8 -2 18 -14 14z" fill={fur} stroke="#e8b995" strokeWidth="1" /></g>
      <Legs fur={fur} dark="#d9a883" />
      <ellipse cx="60" cy="96" rx="30" ry="29" fill={pink} />
      <path d="M40 88v26M48 86v30M56 85v32M64 85v32M72 86v30M80 88v26" stroke="#e79bb0" strokeWidth="1.6" opacity=".55" />
      <path d="M38 80q22 14 44 0l2 8q-24 14 -48 0z" fill="#f7cdd7" />
      <path d="M60 104c-7 -6 -9 -10 -5 -13 3 -2 5 0 5 2 0 -2 2 -4 5 -2 4 3 2 7 -5 13z" fill="#5aa7f5" stroke="#2f6fc0" strokeWidth="1" />
      <g className="cmp-head">
        <path d="M26 40L28 10L48 26zM94 40L92 10L72 26z" fill={fur} /><path d="M31 33L32 18L42 26zM89 33L88 18L78 26z" fill="#f59fb4" />
        <ellipse cx="60" cy="50" rx="37" ry="31" fill={fur} />
        <ellipse cx="60" cy="62" rx="16" ry="11" fill="#fff0e0" />
        <Eye cx={43} cy={50} r={12} iris="#5ec28f" rim="#2f8f62" /><Eye cx={77} cy={50} r={12} iris="#5ec28f" rim="#2f8f62" />
        <Glasses x1={43} x2={77} y={50} r={15} />
        <path d="M57 58h6l-3 4z" fill="#f08aa2" />
        <path className="cmp-mouth" d="M60 62q-4 6 -9 3M60 62q4 6 9 3" stroke="#b86a6a" strokeWidth="1.4" fill="none" strokeLinecap="round" />
        <Whiskers y={60} />
      </g>
    </g>
  );
}
function Kitty() {
  const fur = '#bfc2d2', stripe = '#6f7388';
  return (
    <g className="cmp-all">
      <Shadow />
      <g className="cmp-tail"><path d="M84 112c22 2 30 -16 18 -30 -4 -4 -9 0 -6 5 6 8 -2 18 -14 14z" fill={fur} stroke={stripe} strokeWidth="1" /><path d="M99 90l-6 3M101 98l-7 1" stroke={stripe} strokeWidth="2" /></g>
      <Legs fur="#f1f1f8" dark={stripe} />
      <ellipse cx="60" cy="98" rx="25" ry="26" fill={fur} />
      <ellipse cx="60" cy="102" rx="15" ry="19" fill="#f4f4fb" />
      <path d="M36 92l7 3M35 102l8 1M84 92l-7 3M85 102l-8 1" stroke={stripe} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M38 84q22 11 44 0l1 7q-23 11 -46 0z" fill="#d63a8c" />
      <circle cx="60" cy="96" r="5" fill="#f4c542" stroke="#b58b1c" strokeWidth="1" /><path d="M58 98h4" stroke="#8a6410" strokeWidth="1" />
      <g className="cmp-head">
        <path d="M26 40L26 8L48 24zM94 40L94 8L72 24z" fill={fur} /><path d="M31 31L31 16L41 24zM89 31L89 16L79 24z" fill="#f59fb4" />
        <ellipse cx="60" cy="50" rx="38" ry="32" fill={fur} />
        <path d="M60 20v12M50 22l3 10M70 22l-3 10M24 46l9 2M96 46l-9 2M25 58l9 -1M95 58l-9 -1" stroke={stripe} strokeWidth="2.6" strokeLinecap="round" />
        <ellipse cx="60" cy="63" rx="17" ry="12" fill="#f4f4fb" />
        <Eye cx={42} cy={50} r={13} iris="#3aa0e8" rim="#1f6bb0" /><Eye cx={78} cy={50} r={13} iris="#3aa0e8" rim="#1f6bb0" />
        <path d="M57 58h6l-3 4z" fill="#f06a8a" />
        <path className="cmp-mouth" d="M52 64q8 12 16 0z" fill="#e8476b" stroke="#b02a4c" strokeWidth="1" />
        <Whiskers y={60} />
        <g transform="translate(86 16) rotate(18)"><path d="M0 0l-13 -8v16zM0 0l13 -8v16z" fill="#ff6fa8" stroke="#d6407f" strokeWidth="1" /><circle r="4.6" fill="#ff8cbb" stroke="#d6407f" strokeWidth="1" /></g>
      </g>
    </g>
  );
}

/* ------------------------------------------------------------------ FOXES (they run) */
function Foxy() {
  const fur = '#f0852a', dark = '#7a3a12', hood = '#1d1f2b', neon = '#3be8ff';
  return (
    <g className="cmp-all">
      <Shadow />
      <g className="cmp-tail"><path d="M82 112c26 4 36 -22 22 -40 -6 -6 -12 0 -8 8 6 12 -4 26 -18 22z" fill={fur} /><path d="M104 72c-6 -6 -12 0 -8 8 2 4 3 8 3 12 6 -6 8 -14 5 -20z" fill="#fff6e8" /></g>
      <Legs fur={hood} dark={neon} />
      <ellipse cx="60" cy="96" rx="31" ry="30" fill={hood} />
      <path d="M44 74v34M76 74v34" stroke={neon} strokeWidth="2.2" strokeLinecap="round" opacity=".9" />
      <path d="M32 100h14M74 100h14" stroke={neon} strokeWidth="2" strokeLinecap="round" opacity=".7" />
      <rect x="49" y="94" width="22" height="14" rx="5" fill="#2b2e3f" stroke={neon} strokeWidth="1" opacity=".9" />
      <g className="cmp-head">
        <path d="M22 44L26 6L50 26zM98 44L94 6L70 26z" fill={fur} /><path d="M28 34L30 16L42 26zM92 34L90 16L78 26z" fill="#2a1a14" />
        <path d="M30 66q-10 8 -8 16q10 -2 18 -10zM90 66q10 8 8 16q-10 -2 -18 -10z" fill="#fff6e8" />
        <ellipse cx="60" cy="52" rx="38" ry="30" fill={fur} />
        <path d="M24 56q12 22 36 22t36 -22q-12 6 -36 6t-36 -6z" fill="#fff6e8" />
        <g className="cmp-eye"><ellipse cx="43" cy="50" rx="11" ry="9" fill="#fff" /><circle cx="43" cy="52" r="6.2" fill="#52c46a" /><circle cx="43" cy="52.5" r="3" fill="#10241a" /><circle cx="41" cy="50" r="1.6" fill="#fff" /><path d="M31 49q12 -9 24 -1v-6h-24z" fill={fur} /><path d="M31 49q12 -7 24 -1" stroke={dark} strokeWidth="1.6" fill="none" /></g>
        <g className="cmp-eye"><ellipse cx="77" cy="50" rx="11" ry="9" fill="#fff" /><circle cx="77" cy="52" r="6.2" fill="#52c46a" /><circle cx="77" cy="52.5" r="3" fill="#10241a" /><circle cx="75" cy="50" r="1.6" fill="#fff" /><path d="M65 48q12 -8 24 1v-7h-24z" fill={fur} /><path d="M65 48q12 -6 24 1" stroke={dark} strokeWidth="1.6" fill="none" /></g>
        <path d="M56 62h8l-4 5z" fill="#231a1a" />
        <path className="cmp-mouth" d="M52 70q8 4 17 -2" stroke="#7a3a12" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      </g>
    </g>
  );
}
function BabyFoxy() {
  const fur = '#f58a2c', cream = '#fff3df';
  return (
    <g className="cmp-all">
      <Shadow />
      <g className="cmp-tail"><path d="M80 112c24 2 32 -20 20 -34 -5 -5 -10 0 -7 6 5 10 -3 22 -16 18z" fill={fur} /><path d="M100 78c-5 -5 -10 0 -7 6 1 3 2 6 1 9 5 -4 8 -9 6 -15z" fill={cream} /></g>
      <Legs fur={fur} dark="#8a3d10" />
      <ellipse cx="60" cy="98" rx="25" ry="26" fill={fur} />
      <ellipse cx="60" cy="102" rx="15" ry="19" fill={cream} />
      <g className="cmp-head">
        <path d="M22 42L24 8L48 26zM98 42L96 8L72 26z" fill={fur} /><path d="M27 34L28 17L40 26zM93 34L92 17L80 26z" fill="#3a2018" />
        <path d="M18 60q-4 12 6 18q4 -10 10 -14zM102 60q4 12 -6 18q-4 -10 -10 -14z" fill={cream} />
        <ellipse cx="60" cy="52" rx="42" ry="35" fill={fur} />
        <path d="M22 60q10 26 38 26t38 -26q-10 8 -38 8t-38 -8z" fill={cream} />
        <path className="cmp-eye" d="M33 50q9 -11 18 0M69 50q9 -11 18 0" stroke="#3a1e12" strokeWidth="3.4" fill="none" strokeLinecap="round" />
        <ellipse cx="28" cy="62" rx="6" ry="4" fill="#ff8aa0" opacity=".6" /><ellipse cx="92" cy="62" rx="6" ry="4" fill="#ff8aa0" opacity=".6" />
        <ellipse cx="60" cy="62" rx="4" ry="3" fill="#2a1818" />
        <path className="cmp-mouth" d="M50 67q10 14 20 0z" fill="#e8476b" /><path d="M56 74q4 4 8 0" fill="#ff8fa0" />
      </g>
      <path d="M38 90q22 10 44 0l1 8q-23 10 -46 0z" fill="#d83a3a" />
      <g className="cmp-arm l"><ellipse cx="20" cy="92" rx="8" ry="14" transform="rotate(-22 20 92)" fill={fur} /><circle cx="12" cy="78" r="7" fill="#f58a2c" /><circle cx="12" cy="80" r="3" fill="#ff8fa0" /><circle cx="8" cy="75" r="1.6" fill="#ff8fa0" /><circle cx="12" cy="73" r="1.6" fill="#ff8fa0" /><circle cx="16" cy="75" r="1.6" fill="#ff8fa0" /></g>
      <g className="cmp-arm r"><ellipse cx="100" cy="92" rx="8" ry="14" transform="rotate(22 100 92)" fill={fur} /><circle cx="108" cy="78" r="7" fill="#f58a2c" /><circle cx="108" cy="80" r="3" fill="#ff8fa0" /><circle cx="104" cy="75" r="1.6" fill="#ff8fa0" /><circle cx="108" cy="73" r="1.6" fill="#ff8fa0" /><circle cx="112" cy="75" r="1.6" fill="#ff8fa0" /></g><path d="M70 96l10 4l-6 12l-9 -4z" fill="#d83a3a" />
    </g>
  );
}


/* ------------------------------------------------------------------ TEENS (in-between size, casual style) */
function TeenOllie() {
  const base = '#a8744a', belly = '#f3e2c8', face = '#faeedd';
  return (
    <g className="cmp-all">
      <Shadow />
      <g className="cmp-wing l"><path d="M31 72c-15 18 -8 44 2 52 8-8 13-24 13-44z" fill="#85583a" /></g>
      <g className="cmp-wing r"><path d="M89 72c15 18 8 44 -2 52 -8-8 -13-24 -13-44z" fill="#85583a" /></g>
      <ellipse cx="60" cy="93" rx="29" ry="31" fill={base} />
      <ellipse cx="60" cy="98" rx="19" ry="24" fill={belly} />
      <path d="M48 96q4 4 8 0M60 96q4 4 8 0M54 108q4 4 8 0M66 108q4 4 8 0" stroke="#cfae86" strokeWidth="1.5" fill="none" strokeLinecap="round" />
      <path d="M36 80L52 122M84 80L68 122" stroke="#f2b134" strokeWidth="4" strokeLinecap="round" opacity=".9" />
      <g className="cmp-head">
        <path d="M24 44L27 14L47 31zM96 44L93 14L73 31z" fill="#6f4529" />
        <ellipse cx="60" cy="50" rx="40" ry="33" fill={base} />
        <circle cx="42" cy="51" r="19" fill={face} /><circle cx="78" cy="51" r="19" fill={face} />
        <Eye cx={42} cy={51} r={13.5} iris="#3fa86a" rim="#237a47" /><Eye cx={78} cy={51} r={13.5} iris="#3fa86a" rim="#237a47" />
        <path className="cmp-mouth" d="M53 62h14l-7 12z" fill="#f2a93b" />
        <path d="M21 58q-2 -44 39 -44t39 44" stroke="#2b2b3a" strokeWidth="5" fill="none" strokeLinecap="round" />
        <rect x="14" y="46" width="12" height="22" rx="6" fill="#ff5c8a" stroke="#2b2b3a" strokeWidth="2" />
        <rect x="94" y="46" width="12" height="22" rx="6" fill="#ff5c8a" stroke="#2b2b3a" strokeWidth="2" />
      </g>
      <path d="M46 123l-3 5M50 123l-1 5M54 123l1 5M66 123l-1 5M70 123l1 5M74 123l3 5" stroke="#e59a2f" strokeWidth="3" strokeLinecap="round" />
    </g>
  );
}
function TeenMimi() {
  const fur = '#fbeadb', hood = '#b9a4e8';
  return (
    <g className="cmp-all">
      <Shadow />
      <g className="cmp-tail"><path d="M84 112c22 2 30 -16 18 -30 -4 -4 -9 0 -6 5 6 8 -2 18 -14 14z" fill={fur} stroke="#e8c9ad" strokeWidth="1" /></g>
      <Legs fur={fur} dark="#d9b595" />
      <ellipse cx="60" cy="96" rx="29" ry="29" fill={hood} />
      <rect x="49" y="100" width="22" height="13" rx="5" fill="#a38ee0" />
      <path d="M38 80q22 14 44 0l2 8q-24 14 -48 0z" fill="#cdbdf2" />
      <path d="M54 90v14M66 90v14" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" /><circle cx="54" cy="106" r="2" fill="#fff" /><circle cx="66" cy="106" r="2" fill="#fff" />
      <g className="cmp-head">
        <path d="M26 40L28 10L48 26zM94 40L92 10L72 26z" fill={fur} /><path d="M31 33L32 18L42 26zM89 33L88 18L78 26z" fill="#f59fb4" />
        <ellipse cx="60" cy="50" rx="37" ry="31" fill={fur} />
        <ellipse cx="60" cy="62" rx="16" ry="11" fill="#fff6ee" />
        <Eye cx={43} cy={50} r={12.5} iris="#f0b13a" rim="#b97a10" /><Eye cx={77} cy={50} r={12.5} iris="#f0b13a" rim="#b97a10" />
        <path d="M57 58h6l-3 4z" fill="#f08aa2" />
        <path className="cmp-mouth" d="M52 65q8 9 16 0z" fill="#e8476b" />
        <Whiskers y={60} />
        <path d="M82 18l3 7 7 1 -5 5 1 7 -6 -4 -6 4 1 -7 -5 -5 7 -1z" fill="#ffd23a" stroke="#d99a00" strokeWidth="1" />
      </g>
    </g>
  );
}
function TeenFoxy() {
  const fur = '#f28a2e', cream = '#fff3df', jacket = '#d93a3a';
  return (
    <g className="cmp-all">
      <Shadow />
      <g className="cmp-tail"><path d="M82 112c26 4 36 -22 22 -40 -6 -6 -12 0 -8 8 6 12 -4 26 -18 22z" fill={fur} /><path d="M104 72c-6 -6 -12 0 -8 8 2 4 3 8 3 12 6 -6 8 -14 5 -20z" fill={cream} /></g>
      <Legs fur="#2b2e3f" dark="#fff" />
      <ellipse cx="60" cy="96" rx="30" ry="29" fill={jacket} />
      <path d="M60 78v42" stroke="#7d1c1c" strokeWidth="2" />
      <path d="M32 92q4 -2 8 0M80 92q4 -2 8 0" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <path d="M34 80q26 12 52 0l1 6q-27 12 -54 0z" fill="#fff" /><path d="M34 84q26 12 52 0" stroke="#2f6fd6" strokeWidth="2" fill="none" />
      <g className="cmp-head">
        <path d="M22 44L26 6L50 26zM98 44L94 6L70 26z" fill={fur} /><path d="M28 34L30 16L42 26zM92 34L90 16L78 26z" fill="#2a1a14" />
        <path d="M30 66q-10 8 -8 16q10 -2 18 -10zM90 66q10 8 8 16q-10 -2 -18 -10z" fill={cream} />
        <ellipse cx="60" cy="52" rx="38" ry="30" fill={fur} />
        <path d="M24 56q12 22 36 22t36 -22q-12 6 -36 6t-36 -6z" fill={cream} />
        <Eye cx={43} cy={50} r={10.5} iris="#52c46a" rim="#2d8a43" /><Eye cx={77} cy={50} r={10.5} iris="#52c46a" rim="#2d8a43" />
        <path d="M56 62h8l-4 5z" fill="#231a1a" />
        <path className="cmp-mouth" d="M50 69q10 12 20 0z" fill="#e8476b" /><path d="M57 69v4h6v-4z" fill="#fff" />
        <path d="M22 34q38 -14 76 0v7q-38 -14 -76 0z" fill="#fff" /><path d="M22 37q38 -14 76 0" stroke="#2f6fd6" strokeWidth="2" fill="none" />
      </g>
    </g>
  );
}

const ART = { ollie: Ollie, teenollie: TeenOllie, babyollie: BabyOllie, mimi: Mimi, teenmimi: TeenMimi, kitty: Kitty, foxy: Foxy, teenfoxy: TeenFoxy, babyfoxy: BabyFoxy };
const KIND = { ollie: 'owl', teenollie: 'owl', babyollie: 'owl', mimi: 'cat', teenmimi: 'cat', kitty: 'cat', foxy: 'fox', teenfoxy: 'fox', babyfoxy: 'fox' };

function CompanionSprite({ id = 'ollie', title }) {
  const Art = ART[id] || Ollie;
  return (
    <svg className={`cmp cmp-${KIND[id] || 'owl'}`} viewBox="0 0 120 130" role="img" aria-hidden={title ? undefined : 'true'} aria-label={title} focusable="false">
      <Art />
    </svg>
  );
}
export default memo(CompanionSprite);
