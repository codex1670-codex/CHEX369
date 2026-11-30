// CHEX Gallery — everything taken with the in-app cameras is kept here, on this device (IndexedDB),
// so photos and videos are never lost and never need a network. Blobs are stored as-is: a photo is
// saved exactly as the camera captured it (never mirrored or re-encoded).
const DB = 'chex-gallery', STORE = 'items', VERSION = 1;
export const GALLERY_CHANGED = 'chex:gallery-changed';

let dbPromise = null;
const open = () => {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('Storage is not available in this browser.')); return; }
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => { const s = req.result.createObjectStore(STORE, { keyPath: 'id' }); s.createIndex('createdAt', 'createdAt'); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { dbPromise = null; reject(req.error || new Error('Could not open the gallery.')); };
  });
  return dbPromise;
};
const run = async (mode, fn) => {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode); const out = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(out?.result); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
  });
};
const announce = () => { try { window.dispatchEvent(new Event(GALLERY_CHANGED)); } catch { /* ignore */ } };

/** Save a photo/video File or Blob. Resolves to the stored item (or null if storage failed — never throws). */
export async function addToGallery(file, { source = 'camera' } = {}) {
  try {
    const kind = (file.type || '').startsWith('video') ? 'video' : 'image';
    const item = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, createdAt: Date.now(), kind, source, name: file.name || `${kind}-${Date.now()}`, type: file.type || (kind === 'video' ? 'video/webm' : 'image/jpeg'), size: file.size || 0, blob: file };
    await run('readwrite', (s) => s.put(item));
    announce();
    return item;
  } catch { return null; }
}
/** Newest first. */
export async function listGallery() {
  try {
    const all = await run('readonly', (s) => s.getAll());
    return (all || []).sort((a, b) => b.createdAt - a.createdAt);
  } catch { return []; }
}
export async function removeFromGallery(id) { try { await run('readwrite', (s) => s.delete(id)); announce(); return true; } catch { return false; } }
