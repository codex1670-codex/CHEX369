import { useEffect, useRef } from 'react';

// Covers the 2D track with the 3D view. If WebGL is not available the 2D track stays visible.
export default function Circuit3D({ stateRef, track, follow }) {
  const host = useRef(null);
  useEffect(() => {
    if (!window.WebGLRenderingContext) return undefined;
    let stop = null, gone = false;
    import('./circuit3d.js')
      .then((m) => { if (gone) return; stop = m.startCircuit3D(host.current, stateRef, track, follow); host.current.classList.add('on'); })
      .catch((e) => console.warn('3D race view unavailable', e));
    return () => { gone = true; host.current?.classList.remove('on'); stop?.(); };
  }, [stateRef, track, follow]);
  return <div ref={host} className="gx-race3d" aria-hidden="true" />;
}
