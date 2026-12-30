// Lays the 3D voxel view exactly over a 2D game canvas. Input still goes to the canvas underneath.
export function attachCanvasFx(source) {
  const parent = source?.parentElement;
  if (!parent || !window.WebGLRenderingContext) return () => {};
  if (document.documentElement.getAttribute('data-3d') === 'off') return () => {};
  if (parent.querySelector('.gx-race3d')) return () => {}; // Circuit Race has its own 3D view
  if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
  const out = document.createElement('div');
  out.className = 'gx-canvasfx';
  out.setAttribute('aria-hidden', 'true');
  source.insertAdjacentElement('afterend', out);
  const place = () => Object.assign(out.style, {
    left: `${source.offsetLeft + source.clientLeft}px`, top: `${source.offsetTop + source.clientTop}px`,
    width: `${source.clientWidth}px`, height: `${source.clientHeight}px`,
  });
  const ro = new ResizeObserver(place); ro.observe(source); ro.observe(parent); place();
  let stop = null, gone = false;
  import('./voxel3d.js')
    .then((m) => { if (!gone) stop = m.startVoxel3D(out, source); })
    .catch((e) => { console.warn('3D view unavailable', e); out.remove(); });
  return () => { gone = true; ro.disconnect(); stop?.(); out.remove(); };
}
