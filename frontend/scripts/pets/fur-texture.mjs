// Procedural fur-strand texture for the SHELL FUR layers (no dependencies, deterministic). A periodic cellular field of tapered strands:
//   alpha = strand height (0..1). Each shell layer is a material with a different alphaCutoff, so low layers show wide strands and the top
//   layer only the tallest, thin strand tips -> soft, layered, groomed-looking fur with a fuzzy silhouette instead of sharp triangles.
//   rgb   = near white with a little per-strand variation (the pet's colours come from vertex colours).
import zlib from 'node:zlib';
export const FUR_TILE = 0.26;      // world units covered by one repeat of the texture (about 10 strands)

function crcTable() { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; }
const CRC = crcTable();
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'ascii'), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); }
export function encodePNG(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
function rng(seed) { let s = seed >>> 0; return () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function furStrandPNG({ size = 128, cells = 12, seed = 4242 } = {}) {
  const R = rng(seed); const pts = [];
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) pts.push({ x: (i + 0.15 + R() * 0.7) / cells, y: (j + 0.15 + R() * 0.7) / cells, h: 0.5 + 0.5 * R(), r: 0.62 + 0.4 * R(), tone: R() });
  const px = new Uint8ClampedArray(size * size * 4); const cs = 1 / cells;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size, v = (y + 0.5) / size; const ci = Math.floor(u * cells), cj = Math.floor(v * cells); let best = 0, tone = 0.5;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const gi = (ci + di + cells) % cells, gj = (cj + dj + cells) % cells; const p = pts[gj * cells + gi];
      let dx = Math.abs(u - (p.x + (ci + di - gi) / cells)); let dy = Math.abs(v - (p.y + (cj + dj - gj) / cells));
      const d = Math.hypot(dx, dy) / (cs * 0.78 * p.r); if (d >= 1) continue;
      const a = p.h * Math.pow(1 - d * d, 0.8); if (a > best) { best = a; tone = p.tone; }
    }
    const o = (y * size + x) * 4; const g = 232 + tone * 23; px[o] = g; px[o + 1] = g; px[o + 2] = g; px[o + 3] = Math.round(Math.min(1, best) * 255);
  }
  return encodePNG(size, size, px);
}
