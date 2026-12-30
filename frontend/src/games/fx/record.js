// Records what a 2D game draws each frame as a list of shapes, so the 3D view can rebuild them as objects.
export function recordShapes(canvas) {
  const ctx = canvas.getContext('2d');
  const scene = { shapes: [], texts: [], floor: '#0c1238' };
  let points = [], circle = false, rounded = false;
  const at = (x, y) => { const m = ctx.getTransform(); return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]; };
  const push = (type, x, y, w, h) => scene.shapes.push({ type, x, y, w, h, color: String(ctx.fillStyle) });
  const hooks = {
    beginPath: () => { points = []; circle = false; rounded = false; },
    moveTo: (x, y) => points.push(at(x, y)),
    lineTo: (x, y) => points.push(at(x, y)),
    arcTo: (x1, y1, x2, y2) => { rounded = true; points.push(at(x1, y1), at(x2, y2)); },
    arc: (x, y, r) => { circle = true; const [cx, cy] = at(x, y); points.push([cx - r, cy - r], [cx + r, cy + r]); },
    fill: () => {
      if (!points.length) return;
      const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
      const x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y;
      push(circle ? 'ball' : rounded ? 'box' : 'cone', x + w / 2, y + h / 2, w, h);
    },
    fillRect: (x, y, w, h) => {
      if (x <= 0 && y <= 0 && w >= canvas.width && h >= canvas.height) { // a new frame starts
        scene.shapes.length = 0; scene.texts.length = 0; scene.floor = String(ctx.fillStyle);
        return;
      }
      const [cx, cy] = at(x + w / 2, y + h / 2);
      push('box', cx, cy, w, h);
    },
    fillText: (text, x, y) => scene.texts.push({ text, x, y, size: parseFloat(ctx.font.match(/(\d+)px/)?.[1] || 14) }),
  };
  for (const [name, hook] of Object.entries(hooks)) {
    const real = ctx[name];
    ctx[name] = function (...args) { hook(...args); return real.apply(this, args); };
  }
  return { scene, stop: () => Object.keys(hooks).forEach((name) => delete ctx[name]) };
}
