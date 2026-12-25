// First-person view pieces: an original CHEX369 energy blaster, muzzle flash and hit marker.
// `shot` and `hits` are counters; changing the key restarts the animation.
export default function Blaster({ shot = 0, hits = 0, reloading = false }) {
  return (
    <>
      <div key={`g${shot}`} className={`pov-gun${shot ? ' kick' : ''}${reloading ? ' reload' : ''}`} aria-hidden="true">
        <svg viewBox="0 0 220 170" width="100%">
          <path d="M70 170 L96 92 L150 100 L190 170 Z" fill="#2b2450" />
          <path d="M22 30 L62 22 L168 84 L152 122 L94 108 L30 56 Z" fill="#4c3a8f" stroke="#c77dff" strokeWidth="3" />
          <path d="M22 30 L62 22 L74 30 L34 40 Z" fill="#7df9ff" />
          <path d="M70 48 L138 90" stroke="#7df9ff" strokeWidth="7" strokeLinecap="round" />
          <circle cx="132" cy="103" r="10" fill="#ff3b6b" />
        </svg>
        {shot > 0 && <i className="pov-flash" />}
      </div>
      {shot > 0 && <i key={`b${shot}`} className="pov-bolt" aria-hidden="true" />}
      {hits > 0 && <i key={`h${hits}`} className="pov-hit" aria-hidden="true">✕</i>}
    </>
  );
}
