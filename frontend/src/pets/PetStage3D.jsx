import { memo, useEffect, useRef, useState } from 'react';
import { resolveTier, readEnv } from '../owl/owlQuality.js';

// The big live 3D companion on the CHEX Pets home. It drives the REAL OwlEngine (same GLB models, outfits, textures, faces and clips as the app's companion)
// through its own private instance, so the in-app companion is never touched (it rests while this page is open) and the GPU is released the moment
// the page closes. Until the model has streamed in, the pre-rendered thumbnail of the same model is shown, so the stage is never empty.
// If 3D is unavailable (no WebGL, lost context, Data Saver) the thumbnail simply stays.
const snapPx = (px) => Math.max(240, Math.min(560, Math.round(px / 40) * 40));

function PetStage3D({ id, look, state = 'idle', quality = 'auto', thumb, alt = '', className = '' }) {
  const wrap = useRef(null), S = useRef({ eng: null, canvas: null, boot: false, want: null });
  const [ready, setReady] = useState(false);     // true once the model is drawn on the canvas
  const [failed, setFailed] = useState(false);
  const lookKey = JSON.stringify(look || null);
  S.current.want = { id, look, state };           // always the latest, for the boot below

  // boot: lazy import of three.js + the engine, then a private renderer sized to the stage. Each run has its own `dead` flag, so a quick unmount/remount can never leak an engine.
  useEffect(() => {
    let dead = false, ro, io, off; const st = S.current; const env = readEnv();
    if (quality === 'auto' && (env.saver || (env.deviceMemory && env.deviceMemory <= 1))) { setFailed(true); return undefined; }   // Data Saver: keep the picture, skip the 3D download
    const canvas = document.createElement('canvas'); canvas.className = 'pets-stage3d-cv'; canvas.setAttribute('aria-hidden', 'true');
    wrap.current.appendChild(canvas); st.canvas = canvas;
    (async () => {
      try {
        const mod = await import('../owl/OwlEngine.js'); if (dead) return;
        if (!mod.webglSupported()) throw new Error('no webgl');
        const eng = mod.createOwlEngine(); st.eng = eng;
        const base = resolveTier(quality, null, env);
        const fit = () => { const px = snapPx(wrap.current?.clientHeight || 420); return { ...base, size: px, dpr: Math.max(1, Math.min(base.dpr, env.dpr || 1, 1000 / px)) }; };
        if (!eng.init(canvas, fit())) throw new Error('init');
        off = eng.on((type) => { if (type === 'lost' && !dead) { setReady(false); setFailed(true); } });
        eng.setReduced(env.reduced);
        let last = fit().size;
        ro = new ResizeObserver(() => { const t = fit(); if (t.size !== last) { last = t.size; eng.setTier(t); } });   // only when the stage really changed size
        ro.observe(wrap.current);
        io = new IntersectionObserver(([en]) => eng.setVisible(!!en?.isIntersecting), { threshold: 0.01 });          // scrolled out of view = no GPU
        io.observe(wrap.current);
        st.boot = true;
        const w = st.want; const ok = await eng.setOwl(w.id, w.look); if (dead) return;
        if (ok) { eng.play(st.want.state, { fade: 0 }); setReady(true); } else setFailed(true);
      } catch { if (!dead) setFailed(true); }
    })();
    return () => {
      dead = true; ro?.disconnect(); io?.disconnect(); off?.(); st.boot = false;
      try { st.eng?.dispose(); } catch { /* already gone */ }          // frees every GPU object and the WebGL context
      st.eng = null; canvas.remove(); st.canvas = null;
    };
  }, [quality]);

  // switching pet: the engine swaps the model (cached) and keeps its pose machine
  useEffect(() => {
    const st = S.current, eng = st.eng; if (!eng || !st.boot) return undefined;
    let live = true; setReady(false);
    eng.setOwl(id, look).then((ok) => { if (!live || !ok) return; eng.play(st.want.state, { fade: 0 }); setReady(true); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  // outfit / accessories / colours change: rebuilds only the wardrobe, never the model
  useEffect(() => { const st = S.current; if (st.eng && st.boot && ready && look) st.eng.setLook(look); }, [lookKey, ready]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const st = S.current; if (st.eng && st.boot && ready) st.eng.play(state, { fade: 0.25 }); }, [state, ready]);
  useEffect(() => { S.current.canvas?.classList.toggle('on', ready && !failed); }, [ready, failed]);

  // the eyes follow the pointer (rAF-throttled, no React state)
  useEffect(() => {
    const el = wrap.current; if (!el || failed) return undefined; let raf = 0, px = 0, py = 0;
    const flush = () => { raf = 0; const r = el.getBoundingClientRect(); const c = (v) => Math.max(-1, Math.min(1, v)); S.current.eng?.setLook(c((px - (r.left + r.width / 2)) / (r.width * 0.9)), c(-(py - (r.top + r.height * 0.4)) / (r.height * 0.9))); };
    const mv = (e) => { px = e.clientX; py = e.clientY; if (!raf) raf = requestAnimationFrame(flush); };
    window.addEventListener('pointermove', mv, { passive: true });
    return () => { window.removeEventListener('pointermove', mv); cancelAnimationFrame(raf); };
  }, [failed]);

  return (
    <div ref={wrap} className={`pets-stage3d ${className}`}>
      {thumb && <img className={`pets-stage3d-img${ready && !failed ? ' hide' : ''}`} src={thumb} alt={alt} decoding="async" draggable="false" />}
    </div>
  );
}
export default memo(PetStage3D);
