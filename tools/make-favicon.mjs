// Generates favicon.ico (16x16 + 32x32, 32-bit BMP) from a tiny procedural design:
// a warm lamplight rounded square with a cream flame — original GleeLume artwork.
// Run: node tools/make-favicon.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outPath = path.resolve(__dirname, '..', 'favicon.ico');

function lerp(a, b, t) { return a + (b - a) * t; }
function clamp(v, a = 0, b = 1) { return Math.min(b, Math.max(a, v)); }

// Signed distance helpers (normalised coordinates 0..1)
function roundedBox(px, py, r) {
  const qx = Math.abs(px - 0.5) - (0.5 - r);
  const qy = Math.abs(py - 0.5) - (0.5 - r);
  const ax = Math.max(qx, 0); const ay = Math.max(qy, 0);
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(ax, ay) - r;
}

function inFlame(px, py) {
  // outer cream flame: an egg/teardrop shape
  const cx = 0.5; const cy = 0.47;
  const dx = (px - cx) / 0.27; const dy = (py - cy) / 0.36;
  const taper = py < cy ? 1 + (cy - py) * 2.6 : 1;
  return (dx * dx * taper + dy * dy) <= 1;
}
function inInnerFlame(px, py) {
  const cx = 0.5; const cy = 0.56;
  const dx = (px - cx) / 0.13; const dy = (py - cy) / 0.2;
  const taper = py < cy ? 1 + (cy - py) * 3.0 : 1;
  return (dx * dx * taper + dy * dy) <= 1;
}

function renderPixels(size) {
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      // sample at pixel centre, flip y for top-down calculations
      const px = (x + 0.5) / size;
      const py = (y + 0.5) / size;
      const edge = roundedBox(px, py, 0.24);
      const aa = clamp(0.5 - edge * size * 0.9); // antialiased coverage
      let r = 0; let g = 0; let b = 0; let a = 0;
      if (aa > 0) {
        // background gradient amber -> coral (diagonal)
        const t = clamp((px + py) * 0.55);
        r = lerp(255, 232, t); g = lerp(206, 102, t); b = lerp(107, 61, t);
        if (inFlame(px, py)) { r = 255; g = 248; b = 231; }
        if (inInnerFlame(px, py)) { r = 232; g = 102; b = 61; }
        // little base bar under the flame
        if (py > 0.86 && py < 0.93 && px > 0.3 && px < 0.7 && !inFlame(px, py)) { r = 255; g = 248; b = 231; }
        a = aa;
      }
      const o = ((size - 1 - y) * size + x) * 4;
      pixels[o] = Math.round(b * a);
      pixels[o + 1] = Math.round(g * a);
      pixels[o + 2] = Math.round(r * a);
      pixels[o + 3] = Math.round(a * 255);
    }
  }
  return pixels;
}

function bmpImage(size) {
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(size, 4);
  header.writeInt32LE(size * 2, 8); // XOR + AND masks
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  header.writeUInt32LE(0, 16); // BI_RGB
  const xor = renderPixels(size);
  const andRow = Math.ceil(size / 32) * 4;
  const and = Buffer.alloc(andRow * size, 0);
  return Buffer.concat([header, xor, and]);
}

const sizes = [16, 32, 48];
const images = sizes.map(bmpImage);
const count = images.length;
const dir = Buffer.alloc(6 + 16 * count);
dir.writeUInt16LE(0, 0);
dir.writeUInt16LE(1, 2);
dir.writeUInt16LE(count, 4);
let offset = dir.length;
images.forEach((img, i) => {
  const e = 6 + i * 16;
  dir.writeUInt8(sizes[i] === 256 ? 0 : sizes[i], e);
  dir.writeUInt8(sizes[i] === 256 ? 0 : sizes[i], e + 1);
  dir.writeUInt8(0, e + 2);
  dir.writeUInt8(0, e + 3);
  dir.writeUInt16LE(1, e + 4);
  dir.writeUInt16LE(32, e + 6);
  dir.writeUInt32LE(img.length, e + 8);
  dir.writeUInt32LE(offset, e + 12);
  offset += img.length;
});
fs.writeFileSync(outPath, Buffer.concat([dir, ...images]));
console.log(`Wrote ${outPath} (${offset} bytes, sizes ${sizes.join('/')})`);
