// QR code SVG renderer built on the vendored `qrcode-generator` (MIT).
// See mystery/vendor/ for the licence and original source.

import qrcode from '../vendor/qrcode.mjs';
import { stringToBytes } from '../vendor/qrcode_UTF8.mjs';

qrcode.stringToBytes = stringToBytes;

/**
 * Render `text` as an inline SVG QR code.
 * @param {string} text
 * @param {object} opts { size, label, dark, light, quiet }
 */
export function qrSvg(text, opts = {}) {
  const dark = opts.dark || '#141a26';
  const light = opts.light || '#fffaf0';
  let qr;
  try {
    qr = qrcode(0, 'M');
    qr.addData(String(text), 'Byte');
    qr.make();
  } catch {
    return '';
  }
  const count = qr.getModuleCount();
  const quiet = opts.quiet ?? 4;
  const total = count + quiet * 2;
  const paths = [];
  for (let r = 0; r < count; r += 1) {
    let start = -1;
    for (let c = 0; c <= count; c += 1) {
      const isDark = c < count && qr.isDark(r, c);
      if (isDark && start < 0) start = c;
      if (!isDark && start >= 0) {
        paths.push(`M${start + quiet} ${r + quiet}h${c - start}v1h${-(c - start)}z`);
        start = -1;
      }
    }
  }
  const size = opts.size || 220;
  const label = opts.label || 'QR code';
  return `<svg class="qr-svg" viewBox="0 0 ${total} ${total}" width="${size}" height="${size}" role="img" aria-label="${escapeAttr(label)}" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg"><rect width="${total}" height="${total}" fill="${light}"/><path d="${paths.join('')}" fill="${dark}"/></svg>`;
}

function escapeAttr(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
