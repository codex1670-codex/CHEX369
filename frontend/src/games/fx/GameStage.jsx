import { useEffect, useRef, useState } from 'react';
import { fxLevel, watchFxLevel } from './quality.js';
import './fx.css';

// Drop inside .gx-fullscreen. three.js is only downloaded when effects are actually on.
export default function GameStage({ category }) {
  const host = useRef(null);
  const [level, setLevel] = useState(fxLevel);
  useEffect(() => watchFxLevel(setLevel), []);
  useEffect(() => {
    if (level === 'off' || !window.WebGLRenderingContext) return undefined;
    let stop = null, gone = false;
    import('./stageScene.js')
      .then((m) => { if (!gone) { stop = m.startStage(host.current, category, level); host.current.parentElement?.classList.add('gx-fx-on'); } })
      .catch((e) => console.warn('3D stage unavailable', e));
    return () => { gone = true; host.current?.parentElement?.classList.remove('gx-fx-on'); stop?.(); };
  }, [category, level]);
  return <div ref={host} className="gx-stage3d" aria-hidden="true" />;
}
