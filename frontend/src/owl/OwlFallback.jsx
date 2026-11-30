import { memo } from 'react';
import { palette } from './owlCatalog.js';

// Lightweight 2D stand-in used ONLY when WebGL is unavailable / the GL context is lost. Pure SVG (≈25 nodes), animated by CSS from the
// dock's data-state, so it costs almost nothing. It uses the same palette as the 3D owl, so the character stays recognisable.
function OwlFallback({ owlId }) {
  const p = palette(owlId);
  return (
    <svg className="ofb" viewBox="0 0 120 130" role="img" aria-hidden="true" focusable="false">
      <g className="ofb-all">
        <ellipse cx="60" cy="124" rx="26" ry="4" fill="rgba(0,0,0,.22)" />
        <g className="ofb-wing l"><ellipse cx="25" cy="84" rx="11" ry="27" fill={p.wing} /></g>
        <g className="ofb-wing r"><ellipse cx="95" cy="84" rx="11" ry="27" fill={p.wing} /></g>
        <ellipse cx="60" cy="86" rx="33" ry="36" fill={p.base} />
        <ellipse cx="60" cy="92" rx="23" ry="27" fill={p.belly} />
        <path d="M47 84q4 4 8 0M59 84q4 4 8 0M53 96q4 4 8 0M65 96q4 4 8 0M47 108q4 4 8 0M59 108q4 4 8 0" stroke={p.accent} strokeWidth="1.6" fill="none" opacity=".55" strokeLinecap="round" />
        <g className="ofb-head">
          <path d="M26 40l8-20 12 12zM94 40l-8-20-12 12z" fill={p.tuft} />
          <ellipse cx="60" cy="48" rx="38" ry="31" fill={p.base} />
          <circle cx="43" cy="49" r="19" fill={p.face} /><circle cx="77" cy="49" r="19" fill={p.face} />
          <g className="ofb-eye l"><circle cx="43" cy="49" r="12.5" fill={p.white} /><circle cx="43" cy="50" r="8.5" fill={p.iris} /><circle cx="43" cy="50" r="4.4" fill="#111" /><circle cx="40" cy="46" r="2.3" fill="#fff" /></g>
          <g className="ofb-eye r"><circle cx="77" cy="49" r="12.5" fill={p.white} /><circle cx="77" cy="50" r="8.5" fill={p.iris} /><circle cx="77" cy="50" r="4.4" fill="#111" /><circle cx="74" cy="46" r="2.3" fill="#fff" /></g>
          <path className="ofb-beak" d="M54 58h12l-6 11z" fill={p.beak} />
        </g>
        <path d="M44 121l-3 5M48 121l-1 5M52 121l1 5M68 121l-1 5M72 121l1 5M76 121l3 5" stroke={p.feet} strokeWidth="3" strokeLinecap="round" />
      </g>
    </svg>
  );
}
export default memo(OwlFallback);
