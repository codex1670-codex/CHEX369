import { describe, it, expect } from 'vitest';
import { Group, Mesh, BoxGeometry, PerspectiveCamera, Vector3 } from 'three';
import { pickTarget, screenRect, coverRect, gap } from '../src/pages/hitTest.js';

const views = [{ width: 844, height: 390 }, { width: 390, height: 844 }, { width: 1280, height: 720 }, { width: 640, height: 360 }];
const target = (x, y, z) => { const g = new Group(); g.add(new Mesh(new BoxGeometry(.5, 1.2, .5))); g.position.set(x, y, z); return g; };
const cam = (view, yaw = 0) => { const c = new PerspectiveCamera(52, view.width / view.height, .1, 100); c.rotation.y = yaw; return c; };
const centreOf = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

describe('hit detection', () => {
  it('hits a visible target anywhere on screen, portrait or landscape, at any size', () => {
    for (const view of views) {
      for (const [x, y] of [[0, 0], [.8, .5], [-.8, -.5]]) {
        const camera = cam(view), object = target(x, y, -6);
        const rect = screenRect(object, camera, view);
        expect(pickTarget(centreOf(rect), [{ id: 'a', object }], camera, view)).toMatchObject({ id: 'a', exact: true });
      }
    }
  });
  it('follows the camera: turning away loses the target, turning back finds it', () => {
    const view = views[0], object = target(6, 0, 0), centre = { x: 422, y: 195 };
    expect(pickTarget(centre, [{ id: 'a', object }], cam(view), view)).toBeNull();
    expect(pickTarget(centre, [{ id: 'a', object }], cam(view, -Math.PI / 2), view)?.id).toBe('a');
  });
  it('uses the current position after a target moves', () => {
    const view = views[0], camera = cam(view), object = target(0, 0, -6);
    object.position.copy(new Vector3(3, 0, -6));
    expect(pickTarget({ x: 422, y: 195 }, [{ id: 'a', object }], camera, view)).toBeNull();
  });
  it('allows only the configured tolerance', () => {
    const view = views[0], camera = cam(view), object = target(0, 0, -12);
    const r = screenRect(object, camera, view), near = { x: r.x + r.w + 20, y: r.y + r.h / 2 };
    expect(pickTarget(near, [{ id: 'a', object }], camera, view, 24)).toMatchObject({ exact: false });
    expect(pickTarget(near, [{ id: 'a', object }], camera, view, 8)).toBeNull();
  });
  it('picks the front target and ignores ones behind the camera', () => {
    const view = views[0], camera = cam(view);
    const list = [{ id: 'far', object: target(0, 0, -10) }, { id: 'front', object: target(0, 0, -4) }, { id: 'behind', object: target(0, 0, 4) }];
    expect(pickTarget({ x: 422, y: 195 }, list, camera, view).id).toBe('front');
    expect(screenRect(list[2].object, camera, view)).toBeNull();
  });
  it('maps camera-frame boxes through the cropped video', () => {
    for (const view of views) {
      const r = coverRect([600, 320, 80, 80], 1280, 720, view.width, view.height);
      expect(gap({ x: view.width / 2, y: view.height / 2 }, r)).toBe(0);
    }
    expect(coverRect([0, 0, 1280, 720], 1280, 720, 390, 844).x).toBeLessThan(0);
  });
});
