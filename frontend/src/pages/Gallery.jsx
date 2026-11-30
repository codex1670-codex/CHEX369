import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GALLERY_CHANGED, listGallery, removeFromGallery } from '../gallery.js';

const toast = (text) => window.dispatchEvent(new CustomEvent('chex:toast', { detail: { text } }));
const when = (t) => new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// CHEX Gallery: every photo and video taken with the CHEX camera, newest first.
export default function Gallery({ onBack, onOpenCamera }) {
  const [items, setItems] = useState(null);
  const [urls, setUrls] = useState({});
  const [open, setOpen] = useState(null);
  const made = useRef({});

  const load = useCallback(async () => {
    const list = await listGallery();
    const next = {};
    for (const it of list) next[it.id] = made.current[it.id] || URL.createObjectURL(it.blob);
    for (const id of Object.keys(made.current)) if (!next[id]) URL.revokeObjectURL(made.current[id]);
    made.current = next; setUrls(next); setItems(list);
  }, []);
  useEffect(() => { load(); window.addEventListener(GALLERY_CHANGED, load); return () => window.removeEventListener(GALLERY_CHANGED, load); }, [load]);
  useEffect(() => () => { Object.values(made.current).forEach((u) => URL.revokeObjectURL(u)); made.current = {}; }, []);

  const current = open && items?.find((i) => i.id === open);
  useEffect(() => { if (open && items && !current) setOpen(null); }, [open, items, current]);

  const del = async (it) => { if (!window.confirm('Delete this from your CHEX Gallery?')) return; await removeFromGallery(it.id); toast('Deleted from Gallery'); setOpen(null); };
  const save = (it) => { const a = document.createElement('a'); a.href = urls[it.id]; a.download = it.name; document.body.appendChild(a); a.click(); a.remove(); toast('💾 Saved to your device'); };

  return (
    <div className="stickies-page gal-page" data-noswipe="">
      <div className="stickies-head">
        {onBack && <button className="btn-ghost" style={{ width: 'auto', padding: '7px 14px' }} onClick={onBack}>← Back</button>}
        <h2>🖼️ CHEX Gallery</h2>
      </div>
      <p className="stickies-sub">Photos and videos you take with the CHEX camera are saved here automatically.</p>
      {items === null && <p role="status" className="sim-help">Opening your gallery…</p>}
      {items && items.length === 0 && (
        <div className="gal-empty"><div aria-hidden="true">📷</div><p>No photos yet.</p>{onOpenCamera && <button type="button" className="btn-primary" style={{ width: 'auto', padding: '10px 18px' }} onClick={onOpenCamera}>Open the camera</button>}</div>
      )}
      {items && items.length > 0 && (
        <div className="gal-grid">
          {items.map((it) => (
            <button key={it.id} type="button" className="gal-cell" onClick={() => setOpen(it.id)} aria-label={`${it.kind === 'video' ? 'Video' : 'Photo'} from ${when(it.createdAt)}`}>
              {it.kind === 'video' ? <video src={urls[it.id]} muted playsInline preload="metadata" /> : <img src={urls[it.id]} alt="" loading="lazy" decoding="async" />}
              {it.kind === 'video' && <span className="gal-badge" aria-hidden="true">▶</span>}
            </button>
          ))}
        </div>
      )}
      {current && createPortal(
        <div className="gal-view" role="dialog" aria-modal="true" aria-label="Gallery item" data-noswipe="">
          {current.kind === 'video' ? <video src={urls[current.id]} controls autoPlay playsInline loop /> : <img src={urls[current.id]} alt="Gallery photo" />}
          <div className="gal-bar">
            <button type="button" className="cam-btn" onClick={() => setOpen(null)} aria-label="Close">✕</button>
            <span>{when(current.createdAt)}</span>
            <button type="button" className="cam-btn" onClick={() => save(current)} aria-label="Save to device">💾</button>
            <button type="button" className="cam-btn" onClick={() => del(current)} aria-label="Delete">🗑</button>
          </div>
        </div>, document.body)}
    </div>
  );
}
