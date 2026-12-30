import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { startRace, LAPS, type Hud, type Input } from './engine';
import './racing.css';

export default function Racing3D({ onClose }: { onClose: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const input = useRef<Input>({ left: false, right: false, boost: false });
  const [hud, setHud] = useState<Hud | null>(null);
  const [error, setError] = useState('');
  const [round, setRound] = useState(0);

  useEffect(() => {
    let stop: (() => void) | undefined, gone = false;
    setHud(null);
    startRace(host.current!, input.current, setHud)
      .then((s) => (gone ? s() : (stop = s)))
      .catch((e) => { console.error(e); setError('3D racing could not start on this device.'); });
    const keys: Record<string, keyof Input> = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'boost', ArrowUp: 'boost' };
    const key = (e: KeyboardEvent) => { const k = keys[e.code]; if (k) { e.preventDefault(); input.current[k] = e.type === 'keydown'; } };
    window.addEventListener('keydown', key); window.addEventListener('keyup', key);
    return () => { gone = true; stop?.(); window.removeEventListener('keydown', key); window.removeEventListener('keyup', key); };
  }, [round]);

  const hold = (k: keyof Input, label: string, name: string) => {
    const set = (v: boolean) => () => { input.current[k] = v; };
    return <button type="button" className={`rc-btn rc-${k}`} aria-label={name} onPointerDown={set(true)} onPointerUp={set(false)} onPointerLeave={set(false)} onPointerCancel={set(false)} onContextMenu={(e) => e.preventDefault()}>{label}</button>;
  };

  return createPortal(
    <div className="rc">
      <div ref={host} className="rc-view" />
      {hud && (
        <>
          <div className="rc-top"><div>POS <b>{hud.pos}</b>/8</div><div>LAP <b>{hud.lap}</b>/{LAPS}</div>
            <ol>{hud.order.map((n) => <li key={n} className={n === 'Player' ? 'me' : ''}>{n}</li>)}</ol></div>
          <div className="rc-time">{hud.time.toFixed(2)}s<small>{hud.api}</small></div>
          <div className="rc-speed" style={{ ['--p' as string]: Math.min(1, hud.speed / 320) }}><div><small>KM/H</small><b>{hud.speed}</b></div></div>
        </>
      )}
      {!hud && !error && <div className="rc-mid">Loading race…</div>}
      {hud && hud.count > 0 && <div className="rc-mid">{hud.count}</div>}
      {error && <div className="rc-mid">{error}</div>}
      {hud?.done && <div className="rc-mid">Finished {hud.pos}/8<button type="button" onClick={() => setRound((r) => r + 1)}>Race again</button></div>}
      {hold('left', '‹', 'Steer left')}{hold('right', '›', 'Steer right')}{hold('boost', '⚡', 'Boost')}
      {hud && <i className="rc-nitro" style={{ width: `${hud.boost * 72}px` }} />}
      <button type="button" className="rc-exit" onClick={onClose}>Exit</button>
    </div>,
    document.body,
  );
}
