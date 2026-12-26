// Hit detection. Every point and box here is in CSS pixels from the top-left of the 3D canvas,
// so device pixel ratio never enters into it.
import { Box3, Raycaster, Vector2, Vector3 } from 'three';

export const TOLERANCE = { strict: 8, normal: 24, easy: 44 }; // extra pixels around a target

// a box found in the camera frame -> where it is on screen (the video uses object-fit: cover)
export function coverRect([x, y, w, h], videoW, videoH, viewW, viewH) {
  const k = Math.max(viewW / videoW, viewH / videoH);
  return { x: x * k + (viewW - videoW * k) / 2, y: y * k + (viewH - videoH * k) / 2, w: w * k, h: h * k };
}
export const gap = (p, r) => Math.hypot(Math.max(r.x - p.x, 0, p.x - r.x - r.w), Math.max(r.y - p.y, 0, p.y - r.y - r.h));

// on-screen rectangle of a mesh group, or null when it is behind the camera or off screen
export function screenRect(object, camera, view) {
  object.updateWorldMatrix(true, true);
  camera.updateMatrixWorld();
  const box = new Box3().setFromObject(object), v = new Vector3();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < 8; i++) {
    v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(camera.matrixWorldInverse);
    if (v.z > -camera.near) return null;
    v.applyMatrix4(camera.projectionMatrix);
    const x = ((v.x + 1) / 2) * view.width, y = ((1 - v.y) / 2) * view.height;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  if (x1 < 0 || y1 < 0 || x0 > view.width || y0 > view.height) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// targets: [{ id, object }]. A ray through the point wins; otherwise the nearest box within tolerance.
export function pickTarget(point, targets, camera, view, tolerance = TOLERANCE.normal) {
  camera.updateMatrixWorld();
  targets.forEach((t) => t.object.updateWorldMatrix(true, true));
  const ray = new Raycaster();
  ray.setFromCamera(new Vector2((point.x / view.width) * 2 - 1, 1 - (point.y / view.height) * 2), camera);
  let best = null;
  for (const t of targets) {
    const hit = ray.intersectObject(t.object, true)[0];
    if (hit && (!best || hit.distance < best.distance)) best = { id: t.id, exact: true, distance: hit.distance, at: hit.point };
  }
  if (best) return best;
  for (const t of targets) {
    const rect = screenRect(t.object, camera, view);
    const miss = rect ? gap(point, rect) : Infinity;
    if (miss <= tolerance && (!best || miss < best.miss)) best = { id: t.id, exact: false, miss };
  }
  return best;
}
