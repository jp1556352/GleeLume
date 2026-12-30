// Original GleeLume artwork, generated programmatically as inline SVG.
// No external or copyrighted assets are used anywhere: every room, portrait,
// emblem and illustration below is drawn from primitives in this file.

import { DICE_PIPS, ROOM_BY_ID, ROOMS } from '../../shared/content.mjs';

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
export function esc(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function clamp(n, a, b) { return Math.min(b, Math.max(a, n)); }

/** Parse #rrggbb to [r,g,b] 0-255. */
function hexToRgb(hex) {
  let h = String(hex || '#888888').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  if (Number.isNaN(n)) return [136, 136, 136];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]) {
  const to = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

export function mix(hexA, hexB, t) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return rgbToHex([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
}

function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastText(hex) {
  return luminance(hex) > 0.42 ? '#141a26' : '#fff8e7';
}

export function darken(hex, amount = 0.25) { return mix(hex, '#0b1018', amount); }
export function lighten(hex, amount = 0.25) { return mix(hex, '#ffffff', amount); }

// ---------------------------------------------------------------------------
// Emblems (investigator badges)
// ---------------------------------------------------------------------------
const EMBLEM_PATHS = {
  compass: '<circle cx="12" cy="12" r="8.2"/><path d="M15.6 8.4 13 13l-4.6 2.6L11 11z" fill="currentColor" stroke="none"/>',
  lantern: '<path d="M9 5h6M10 5c0-2 4-2 4 0M7.5 8.5h9l-1 9h-7z"/><path d="M12 10.5c1.6 1.4 1.8 3.4 0 4.8-1.8-1.4-1.6-3.4 0-4.8z" fill="currentColor" stroke="none"/><path d="M9.5 20.5h5"/>',
  key: '<circle cx="7.5" cy="12" r="3.6"/><path d="M11.1 12H20M16.5 12v3.2M19.5 12v2.4"/>',
  quill: '<path d="M19.5 4.5c-6 .5-10.4 4.6-12 11.5 3.8-.2 8.8-2.2 10.8-7.2"/><path d="M4.5 19.5 13 11"/><path d="M9.2 12.2 12 14"/>',
  rose: '<circle cx="12" cy="10" r="3"/><path d="M12 7c2 0 3.5 1.2 3.5 3s-1.5 3.4-3.5 3.4S8.5 12 8.5 10"/><path d="M12 16.4V21M12 18.6c-2.4 0-3.6-1.6-4.4-3M12 18.6c2.4 0 3.6-1.6 4.4-3"/>',
  owl: '<path d="M4.5 7.5 8 9.6M19.5 7.5 16 9.6"/><path d="M5 12c0-3.4 3-6 7-6s7 2.6 7 6c0 4.6-3 8.4-7 8.4S5 16.6 5 12z"/><circle cx="9.3" cy="11.6" r="1.9"/><circle cx="14.7" cy="11.6" r="1.9"/><path d="m11 14.2 1 1.6 1-1.6z" fill="currentColor"/>',
  stag: '<path d="M12 20c-2.4 0-4-1.8-4-4.2 0-1.8 1.4-3 2.4-3.8L10 7.5c-1.6-1-2.2-2.4-2.2-4M14 7.5c1.6-1 2.2-2.4 2.2-4M8.6 5.2 6.2 4.2M8.2 7.6 5.8 8M15.4 5.2l2.4-1M15.8 7.6l2.4.4"/><circle cx="10.4" cy="15" r=".7" fill="currentColor"/><circle cx="13.6" cy="15" r=".7" fill="currentColor"/>',
  fox: '<path d="M5 6.5 9 9h6l4-2.5-1.2 6.2c0 3.4-2.6 5.8-5.8 7.8-3.2-2-5.8-4.4-5.8-7.8z"/><circle cx="9.6" cy="12.4" r=".8" fill="currentColor"/><circle cx="14.4" cy="12.4" r=".8" fill="currentColor"/><path d="m11 15.4 1 1 1-1"/>',
  bell: '<path d="M12 4.5c-3 0-5 2.2-5 5.4V14l-1.6 2.2h13.2L17 14V9.9c0-3.2-2-5.4-5-5.4z"/><circle cx="12" cy="19" r="1.5" fill="currentColor"/><path d="M12 2.8v1.4"/>',
  leaf: '<path d="M5 19C5 10 10.5 5 19.5 4.5 19.5 13.5 14.5 19 5 19z"/><path d="M5 19c3.6-4.2 7.4-7.6 11.4-10.2"/>',
  ship: '<path d="M4 14.5h16l-2.4 5H6.4z"/><path d="M12 4v10.5M12 5c3.6 1.4 5.4 4 5.8 7.5H12z"/><path d="M4 21c1.4 0 1.4-1 2.8-1s1.4 1 2.8 1 1.4-1 2.8-1 1.4 1 2.8 1 1.4-1 2.8-1 1.4 1 2.8 1" stroke-width="1.2"/>',
  crown: '<path d="M4.5 17.5 3.5 7.5l4.8 3.6L12 5l3.7 6.1 4.8-3.6-1 10z"/><path d="M5.5 20.5h13"/><circle cx="3.5" cy="6.4" r="1" fill="currentColor"/><circle cx="12" cy="3.8" r="1" fill="currentColor"/><circle cx="20.5" cy="6.4" r="1" fill="currentColor"/>',
  book: '<path d="M12 6.5C10 5 7 4.6 4 5v13c3-.4 6 0 8 1.5 2-1.5 5-1.9 8-1.5V5c-3-.4-6 0-8 1.5z"/><path d="M12 6.5v13M7 8.6c1.2 0 2.2.2 3 .6M7 12c1.2 0 2.2.2 3 .6M17 8.6c-1.2 0-2.2.2-3 .6M17 12c-1.2 0-2.2.2-3 .6"/>',
  star: '<path d="m12 3.6 2.6 5.4 5.9.8-4.3 4.2 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.8l5.9-.8z"/>',
  moon: '<path d="M18.5 14.6A7.6 7.6 0 0 1 9.4 5.5a7.6 7.6 0 1 0 9.1 9.1z"/><path d="m17 5 .5 1.5L19 7l-1.5.5L17 9l-.5-1.5L15 7l1.5-.5z" fill="currentColor" stroke="none"/>',
  snow: '<path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9"/><path d="m9.5 4.5 2.5 1.6 2.5-1.6M9.5 19.5l2.5-1.6 2.5 1.6M5.6 10.8l.4-2.9-2.4-1.7M18.4 13.2l-.4 2.9 2.4 1.7M5.6 13.2l.4 2.9-2.4 1.7M18.4 10.8l-.4-2.9 2.4-1.7" stroke-width="1.3"/>',
  lamp: '<path d="M8 4.5h8l3 6.5H5z"/><path d="M12 11v6.5M8.5 20.5c0-2 1.5-3 3.5-3s3.5 1 3.5 3z"/><path d="M9.5 8.2h5" stroke-width="1.2"/>',
};

export function emblemSVG(name, opts = {}) {
  const inner = EMBLEM_PATHS[name] || EMBLEM_PATHS.star;
  const size = opts.size || 24;
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${inner}</svg>`;
}

// ---------------------------------------------------------------------------
// Portraits (household cast + staff witnesses)
// viewBox 0 0 96 96 — flat, friendly, original vector portraits.
// ---------------------------------------------------------------------------
export function portraitSVG(look, opts = {}) {
  const l = look || {};
  const skin = l.skin || '#ecc3a1';
  const skinShade = darken(skin, 0.18);
  const hair = l.hair || '#5a4030';
  const hairHi = lighten(hair, 0.25);
  const outfit = l.outfit || '#3b4a63';
  const collar = l.collar || '#f5efe3';
  const accent = l.accent || '#d9b25f';
  const bgA = lighten(outfit, 0.62);
  const bgB = lighten(outfit, 0.38);
  const uid = `p${Math.random().toString(36).slice(2, 9)}`;
  const style = l.hairStyle || 'short';

  let back = '';
  let front = '';
  // Hair drawn behind the face
  switch (style) {
    case 'bun':
      back += `<circle cx="48" cy="12.5" r="8.2" fill="${hair}"/><circle cx="45.5" cy="10.5" r="2.4" fill="${hairHi}" opacity=".55"/>`;
      break;
    case 'updo':
      back += `<ellipse cx="48" cy="11.5" rx="10.5" ry="7.5" fill="${hair}"/><circle cx="33" cy="31" r="5" fill="${hair}"/><circle cx="63" cy="31" r="5" fill="${hair}"/><circle cx="44" cy="8.6" r="2" fill="${hairHi}" opacity=".5"/>`;
      break;
    case 'bob':
      back += `<path d="M27 62 C24 40 26 17 48 15 C70 17 72 40 69 62 C65 62 61 58 60 48 L60 34 L36 34 L36 48 C35 58 31 62 27 62 Z" fill="${hair}"/>`;
      break;
    case 'waves':
      back += `<path d="M25 68 C23 44 27 17 48 15 C69 17 73 44 71 68 C67 70 61 64 60 54 L60 34 L36 34 L36 54 C35 64 29 70 25 68 Z" fill="${hair}"/><circle cx="28" cy="52" r="4.6" fill="${hair}"/><circle cx="68" cy="52" r="4.6" fill="${hair}"/><circle cx="27" cy="61" r="4" fill="${hair}"/><circle cx="69" cy="61" r="4" fill="${hair}"/>`;
      break;
    case 'ponytail':
      back += `<path d="M64 22 C78 26 80 46 72 60 C72 48 68 36 62 30 Z" fill="${hair}"/><circle cx="70" cy="26" r="3" fill="${accent}"/>`;
      break;
    case 'curly':
      back += `<g fill="${hair}"><circle cx="34" cy="26" r="7"/><circle cx="43" cy="18" r="7.4"/><circle cx="53" cy="18" r="7.4"/><circle cx="62" cy="26" r="7"/><circle cx="30" cy="35" r="5"/><circle cx="66" cy="35" r="5"/></g>`;
      break;
    default:
      break;
  }

  // Front hair / cap
  switch (style) {
    case 'sidepart':
      front += `<path d="M30 40 C29 23 40 15 49 16 C61 17 68 25 68 40 C64 31 56 27 46 28 C39 29 34 33 30 40 Z" fill="${hair}"/><path d="M45 20 C52 21 58 25 61 31" stroke="${hairHi}" stroke-width="2" fill="none" stroke-linecap="round" opacity=".6"/><path d="M31 38 C31 34 33 31 35 29 L35 40 Z" fill="${hair}"/>`;
      break;
    case 'bun':
    case 'updo':
      front += `<path d="M30 41 C29 24 40 15 48 15 C58 15 68 24 67 41 C63 31 56 26 48 26 C40 26 33 31 30 41 Z" fill="${hair}"/><path d="M36 24 C42 20 52 19 60 24" stroke="${hairHi}" stroke-width="2" fill="none" stroke-linecap="round" opacity=".55"/>`;
      break;
    case 'short':
      front += `<path d="M30 41 C29 24 39 15 48 15 C58 15 68 24 67 41 C63 31 56 27 48 27 C40 27 34 31 30 41 Z" fill="${hair}"/><path d="M38 21 C43 18.5 51 18 57 21" stroke="${hairHi}" stroke-width="2" fill="none" stroke-linecap="round" opacity=".55"/>`;
      break;
    case 'bob':
    case 'waves':
    case 'ponytail':
      front += `<path d="M31 40 C30 24 40 15 48 15 C58 15 67 24 67 40 C62 31 55 27 48 27 C41 27 35 31 31 40 Z" fill="${hair}"/><path d="M36 23 C42 19 52 18.5 60 23" stroke="${hairHi}" stroke-width="2" fill="none" stroke-linecap="round" opacity=".55"/>`;
      break;
    case 'curly':
      front += `<g fill="${hair}"><circle cx="37" cy="27" r="6"/><circle cx="48" cy="22" r="7"/><circle cx="59" cy="27" r="6"/></g><circle cx="41" cy="23" r="2.2" fill="${hairHi}" opacity=".5"/>`;
      break;
    case 'balding':
      front += `<path d="M30 42 C28 34 29 30 32 27 C33 33 34 38 35 42 Z" fill="${hair}"/><path d="M66 42 C68 34 67 30 64 27 C63 33 62 38 61 42 Z" fill="${hair}"/><path d="M36 34 C41 30 55 30 60 34" stroke="${hairHi}" stroke-width="1.6" fill="none" opacity=".5"/>`;
      break;
    case 'cap':
      front += `<path d="M29 37 C29 21 40 13 48 13 C58 13 67 21 67 37 Z" fill="${accent}"/><path d="M29 36 C40 31 58 31 71 36 L70 41 C57 37 41 37 29 41 Z" fill="${darken(accent, 0.22)}"/><circle cx="48" cy="13" r="2.4" fill="${darken(accent, 0.22)}"/><path d="M33 33 C33 29 35 25 38 22 L38 36 Z" fill="${hair}"/><path d="M63 33 C63 29 61 25 58 22 L58 36 Z" fill="${hair}"/>`;
      break;
    default:
      break;
  }
  if (style === 'cap' && l.bunBehind) back += '';

  // Face extras behind features
  let faceExtras = '';
  if (l.accessory === 'beard') {
    faceExtras += `<path d="M33 47 C34 63 42 72 48 72 C54 72 62 63 63 47 C59 55 53 58 48 58 C43 58 37 55 33 47 Z" fill="${hair}"/><path d="M39 52 C42 56 44 57 48 57 C52 57 54 56 57 52" stroke="${darken(hair, 0.2)}" stroke-width="1" fill="none" opacity=".5"/>`;
  }
  if (l.accessory === 'moustache') {
    faceExtras += `<path d="M39.5 52.6 C43 49.6 46 50 48 51.4 C50 50 53 49.6 56.5 52.6 C53.6 52.2 51 52.6 48 53.8 C45 52.6 42.4 52.2 39.5 52.6 Z" fill="${hair}"/>`;
  }
  if (l.rosy) {
    faceExtras += `<circle cx="37" cy="50" r="3.6" fill="#e2707a" opacity=".32"/><circle cx="59" cy="50" r="3.6" fill="#e2707a" opacity=".32"/>`;
  }
  if (l.freckles) {
    faceExtras += `<g fill="${darken(skin, 0.32)}"><circle cx="37.5" cy="47.5" r=".7"/><circle cx="40" cy="49.4" r=".6"/><circle cx="35.6" cy="49.8" r=".6"/><circle cx="58.5" cy="47.5" r=".7"/><circle cx="56" cy="49.4" r=".6"/><circle cx="60.4" cy="49.8" r=".6"/></g>`;
  }

  // Glasses / monocle
  let eyewear = '';
  if (l.accessory === 'glasses') {
    eyewear += `<g fill="rgba(255,255,255,.28)" stroke="#2b2a2c" stroke-width="1.5"><circle cx="41" cy="43" r="5.2"/><circle cx="55" cy="43" r="5.2"/></g><path d="M46.2 43 H49.8 M35.8 42.2 31.4 41 M60.2 42.2 64.6 41" stroke="#2b2a2c" stroke-width="1.5" fill="none"/>`;
  }
  if (l.accessory === 'monocle') {
    eyewear += `<circle cx="55" cy="43" r="5.6" fill="rgba(255,255,255,.3)" stroke="#c9a227" stroke-width="1.6"/><path d="M60.4 45 C63 52 65 57 62 63" stroke="#c9a227" stroke-width="1.1" fill="none"/>`;
  }

  // Neckwear / collar details
  let neckwear = '';
  switch (l.accessory) {
    case 'pearls':
      neckwear += `<g fill="#fbf3e0" stroke="rgba(0,0,0,.15)" stroke-width=".5">${[39, 42.5, 45.8, 48, 50.2, 53.5, 57].map((x, i) => `<circle cx="${x}" cy="${68 + Math.abs(i - 3) * 0.75}" r="1.9"/>`).join('')}</g>`;
      break;
    case 'bowtie':
      neckwear += `<path d="M48 68.6 40.5 64.6 39 73 48 70 Z M48 68.6 55.5 64.6 57 73 48 70 Z" fill="${accent}"/><circle cx="48" cy="69.5" r="2.1" fill="${darken(accent, 0.3)}"/>`;
      break;
    case 'scarf':
      neckwear += `<path d="M36 66 C42 70 54 70 60 66 L62 73 C54 77 42 77 34 73 Z" fill="${accent}"/><path d="M54 74 C58 80 57 88 53 94 L47 93 C51 86 51 80 49 75 Z" fill="${darken(accent, 0.14)}"/>`;
      break;
    case 'brooch':
      neckwear += `<circle cx="48" cy="72" r="3.4" fill="${accent}" stroke="${lighten(accent, 0.4)}" stroke-width="1"/><circle cx="48" cy="72" r="1.2" fill="${darken(accent, 0.35)}"/>`;
      break;
    case 'flower': {
      const fx = 64; const fy = 25;
      const petals = [0, 72, 144, 216, 288].map((a) => {
        const rad = (a * Math.PI) / 180;
        return `<ellipse cx="${(fx + Math.cos(rad) * 4.2).toFixed(1)}" cy="${(fy + Math.sin(rad) * 4.2).toFixed(1)}" rx="3.4" ry="2.4" transform="rotate(${a} ${(fx + Math.cos(rad) * 4.2).toFixed(1)} ${(fy + Math.sin(rad) * 4.2).toFixed(1)})" fill="${accent}"/>`;
      }).join('');
      neckwear += `<g>${petals}<circle cx="${fx}" cy="${fy}" r="2.2" fill="${lighten(accent, 0.45)}"/></g>`;
      break;
    }
    default:
      break;
  }
  // A small accent pocket square / ribbon on the outfit for a touch more colour
  const accentPin = `<path d="M50 86 L58 82 L61 88 L53 92 Z" fill="${accent}" opacity=".9"/>`;

  const sizeAttr = opts.size ? ` width="${opts.size}" height="${opts.size}"` : '';
  const label = opts.label ? ` role="img" aria-label="${esc(opts.label)}"` : ' aria-hidden="true"';
  return `<svg viewBox="0 0 96 96"${sizeAttr} class="portrait-svg${opts.className ? ` ${opts.className}` : ''}"${label} focusable="false" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="${uid}bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bgA}"/><stop offset="1" stop-color="${bgB}"/></linearGradient>
    <clipPath id="${uid}clip"><rect x="0" y="0" width="96" height="96" rx="${opts.square ? 6 : 48}"/></clipPath>
  </defs>
  <g clip-path="url(#${uid}clip)">
    <rect width="96" height="96" fill="url(#${uid}bg)"/>
    <circle cx="48" cy="44" r="34" fill="${lighten(outfit, 0.55)}" opacity=".55"/>
    ${back}
    <path d="M4 98 C7 81 24 73 38 69 L48 78 L58 69 C72 73 89 81 92 98 Z" fill="${outfit}"/>
    <path d="M38 69 L48 88 L58 69 L52 65 L44 65 Z" fill="${collar}"/>
    <path d="M48 75 L44 66 L48 68 L52 66 Z" fill="${darken(collar, 0.16)}"/>
    ${accentPin}
    <path d="M42 58 h12 v11 c-4 3 -8 3 -12 0 Z" fill="${skinShade}"/>
    <ellipse cx="48" cy="42" rx="17.5" ry="20" fill="${skin}"/>
    <circle cx="30.5" cy="45" r="3.4" fill="${skin}"/><circle cx="65.5" cy="45" r="3.4" fill="${skin}"/>
    <path d="M31.4 45.6 a1.4 1.4 0 0 1 2.2 -1M62.4 44.6 a1.4 1.4 0 0 1 2.2 1" stroke="${skinShade}" stroke-width="1" fill="none"/>
    ${faceExtras}
    ${front}
    <g fill="#2b2320"><ellipse cx="41" cy="43" rx="1.9" ry="2.2"/><ellipse cx="55" cy="43" rx="1.9" ry="2.2"/></g>
    <circle cx="41.7" cy="42.2" r=".6" fill="#fff"/><circle cx="55.7" cy="42.2" r=".6" fill="#fff"/>
    <path d="M37.2 38.4 C39.4 37 42.4 37 44.4 38.2 M51.6 38.2 C53.6 37 56.6 37 58.8 38.4" stroke="${darken(hair, 0.3)}" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    <path d="M48 44.5 C47.2 47.6 46.6 49.4 47.6 50.6 C48.4 51.3 49.6 51.2 50.2 50.4" stroke="${skinShade}" stroke-width="1.3" fill="none" stroke-linecap="round"/>
    ${l.accessory === 'moustache' ? '' : `<path d="M43.2 54.6 Q48 58.4 52.8 54.6" stroke="#7b3a34" stroke-width="1.7" fill="none" stroke-linecap="round"/>`}
    ${l.accessory === 'beard' ? `<path d="M44 55.4 Q48 57.4 52 55.4" stroke="${lighten(skin, 0.2)}" stroke-width="1.2" fill="none" stroke-linecap="round"/>` : ''}
    ${eyewear}
    ${neckwear}
  </g>
</svg>`;
}

// ---------------------------------------------------------------------------
// Investigator tokens
// ---------------------------------------------------------------------------
export function investigatorTokenSVG(inv, opts = {}) {
  const colour = (inv && inv.color) || '#C8553D';
  const ink = contrastText(colour);
  const size = opts.size || 48;
  const initials = (inv && inv.initials) || '??';
  const emblem = (inv && inv.emblem) || 'star';
  const ring = opts.ring || '#fff6e3';
  const uid = `i${Math.random().toString(36).slice(2, 9)}`;
  const emblemInner = EMBLEM_PATHS[emblem] || EMBLEM_PATHS.star;
  const showEmblem = opts.emblem !== false;
  const label = opts.label ? ` role="img" aria-label="${esc(opts.label)}"` : ' aria-hidden="true"';
  return `<svg viewBox="0 0 64 64" width="${size}" height="${size}" class="token-svg"${label} focusable="false" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="${uid}g" cx="35%" cy="28%" r="85%"><stop offset="0" stop-color="${lighten(colour, 0.28)}"/><stop offset="1" stop-color="${darken(colour, 0.12)}"/></radialGradient>
    <clipPath id="${uid}c"><circle cx="32" cy="32" r="27"/></clipPath>
  </defs>
  <circle cx="32" cy="32" r="31" fill="${ring}"/>
  <circle cx="32" cy="32" r="27.5" fill="url(#${uid}g)"/>
  <g clip-path="url(#${uid}c)">
    <path d="M-4 46 C12 40 52 40 68 46 L68 70 L-4 70 Z" fill="rgba(0,0,0,.16)"/>
    ${showEmblem ? `<g transform="translate(41 39) scale(0.82)" color="${ink}" opacity=".82" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${emblemInner}</g>` : ''}
    <text x="${showEmblem ? 26.5 : 32}" y="${showEmblem ? 34.5 : 38}" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-weight="700" font-size="${initials.length > 2 ? 18 : 22}" fill="${ink}">${esc(initials)}</text>
  </g>
  <circle cx="32" cy="32" r="27.5" fill="none" stroke="rgba(0,0,0,.28)" stroke-width="1.4"/>
</svg>`;
}

// ---------------------------------------------------------------------------
// Dice
// ---------------------------------------------------------------------------
export function diceSVG(value, opts = {}) {
  const v = clamp(Number(value) || 1, 1, 6);
  const colour = opts.colour || '#fff7e8';
  const pip = opts.pip || '#1c2333';
  const uid = `d${Math.random().toString(36).slice(2, 8)}`;
  const pips = (DICE_PIPS[v] || DICE_PIPS[1]).map(([x, y]) => `<circle cx="${(6 + x * 88).toFixed(1)}" cy="${(6 + y * 88).toFixed(1)}" r="${v === 1 ? 10 : 8.4}" fill="${pip}"/>`).join('');
  const label = opts.label ? ` role="img" aria-label="${esc(opts.label)}"` : ' aria-hidden="true"';
  const inspect = opts.inspect ? ' die--pips' : '';
  return `<svg viewBox="0 0 100 100" width="${opts.size || 64}" height="${opts.size || 64}" class="die-svg${inspect}"${label} focusable="false" xmlns="http://www.w3.org/2000/svg">
  <defs><linearGradient id="${uid}" x1="0" y1="0" x2="0.2" y2="1"><stop offset="0" stop-color="${lighten(colour, 0.3)}"/><stop offset="1" stop-color="${darken(colour, 0.12)}"/></linearGradient></defs>
  <rect x="3" y="5" width="94" height="94" rx="20" fill="rgba(0,0,0,.28)"/>
  <rect x="3" y="3" width="94" height="94" rx="20" fill="url(#${uid})" stroke="${darken(colour, 0.25)}" stroke-width="2.5"/>
  ${pips}
</svg>`;
}

// ---------------------------------------------------------------------------
// Room interior art (300 x 220 viewBox), one handcrafted scene per room.
// ---------------------------------------------------------------------------
const ROOM_PALETTE = {
  library: { wall: '#3f2d22', wall2: '#55402f', floor: '#2b1d16', glow: '#f3b654' },
  ballroom: { wall: '#27324f', wall2: '#33426a', floor: '#d9c7a6', glow: '#ffe08a' },
  conservatory: { wall: '#254a41', wall2: '#336255', floor: '#4a3c2c', glow: '#f6ef9f' },
  study: { wall: '#3a4a3a', wall2: '#4a5c47', floor: '#3a281d', glow: '#f0c25c' },
  entrance: { wall: '#3a3440', wall2: '#4b4354', floor: '#b9b0a4', glow: '#ffd98a' },
  dining: { wall: '#5a2a2e', wall2: '#73373b', floor: '#4b3123', glow: '#ffcf7a' },
  drawing: { wall: '#5c4030', wall2: '#74533f', floor: '#3f2b20', glow: '#ffb45e' },
  music: { wall: '#2c3e56', wall2: '#3a506d', floor: '#4a3526', glow: '#ffe3a0' },
  kitchen: { wall: '#6e5a3c', wall2: '#86704c', floor: '#3e2e20', glow: '#ffc56b' },
  games: { wall: '#2e4a3d', wall2: '#3c5e4e', floor: '#4d3322', glow: '#ffce78' },
};

function roomDefs(id, p) {
  return `<defs>
    <linearGradient id="${id}-w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.wall2}"/><stop offset="1" stop-color="${p.wall}"/></linearGradient>
    <radialGradient id="${id}-g" cx="50%" cy="42%" r="60%"><stop offset="0" stop-color="${p.glow}" stop-opacity=".5"/><stop offset="1" stop-color="${p.glow}" stop-opacity="0"/></radialGradient>
    <linearGradient id="${id}-f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${lighten(p.floor, 0.12)}"/><stop offset="1" stop-color="${darken(p.floor, 0.25)}"/></linearGradient>
    <pattern id="${id}-d" width="26" height="26" patternUnits="userSpaceOnUse"><rect width="26" height="26" fill="none"/><path d="M0 26 26 0" stroke="rgba(255,255,255,.06)" stroke-width="2"/></pattern>
    <linearGradient id="${id}-s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(0,0,0,0)"/><stop offset="1" stop-color="rgba(0,0,0,.38)"/></linearGradient>
  </defs>`;
}

function roomBase(id, p, opts = {}) {
  const floorY = opts.floorY || 158;
  return `${roomDefs(id, p)}
  <rect width="300" height="220" fill="url(#${id}-w)"/>
  <rect width="300" height="220" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="2"/>
  <g opacity=".5">${opts.wallDeco || ''}</g>
  <rect y="${floorY}" width="300" height="${220 - floorY}" fill="url(#${id}-f)"/>
  ${opts.floorDeco || ''}
  <rect y="${floorY - 5}" width="300" height="6" fill="rgba(0,0,0,.35)"/>
  <rect width="300" height="220" fill="url(#${id}-g)"/>
  <rect y="110" width="300" height="110" fill="url(#${id}-s)"/>`;
}

const ROOM_ART = {
  library(id, p) {
    const shelves = [];
    for (let s = 0; s < 3; s += 1) {
      const x = 14 + s * 94; const y = 26; const w = 82; const h = 118;
      shelves.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="#2a1b12" stroke="#1b110b" stroke-width="2"/>`);
      for (let r = 0; r < 4; r += 1) {
        const sy = y + 8 + r * 27;
        shelves.push(`<rect x="${x + 4}" y="${sy + 19}" width="${w - 8}" height="4" fill="#4a3121"/>`);
        const colours = ['#b5523b', '#d9a441', '#3f7a6a', '#5d6fa8', '#c97a8c', '#e6d3ae', '#8a5a9c', '#b5523b', '#3f7a6a'];
        let bx = x + 7;
        let k = r * 3 + s;
        while (bx < x + w - 12) {
          const bw = 5 + ((k * 7) % 5); const bh = 13 + ((k * 5) % 5);
          shelves.push(`<rect x="${bx}" y="${sy + 19 - bh}" width="${bw}" height="${bh}" rx="1" fill="${colours[k % colours.length]}"/>`);
          bx += bw + 1.5; k += 1;
        }
      }
    }
    return `${shelves.join('')}
    <g><rect x="222" y="164" width="58" height="12" rx="3" fill="#6b3f2a"/><rect x="232" y="176" width="8" height="14" fill="#4b2a1b"/><rect x="262" y="176" width="8" height="14" fill="#4b2a1b"/>
    <ellipse cx="250" cy="140" rx="19" ry="22" fill="#c9a24a"/><path d="M232 134c-8-8-10-18-2-24M268 130c9-6 12-16 6-23M250 118v40M236 140h28" stroke="#8f6d28" stroke-width="2" fill="none"/>
    <circle cx="250" cy="138" r="19" fill="none" stroke="#7c5a1f" stroke-width="1.6"/></g>
    <g transform="translate(118 160)"><rect x="0" y="0" width="64" height="30" rx="8" fill="#7a4a3a"/><rect x="6" y="-20" width="52" height="26" rx="9" fill="#8c5847"/><rect x="-6" y="4" width="12" height="24" rx="5" fill="#6b3f33"/><rect x="58" y="4" width="12" height="24" rx="5" fill="#6b3f33"/><rect x="6" y="28" width="8" height="8" fill="#3a2418"/><rect x="50" y="28" width="8" height="8" fill="#3a2418"/></g>
    <g opacity=".9"><rect x="102" y="10" width="8" height="58" rx="3" fill="#6e4a2b"/><rect x="212" y="20" width="8" height="52" rx="3" fill="#6e4a2b"/><path d="M104 14h108M104 28h108M104 42h108M104 56h108" stroke="#7d5633" stroke-width="2"/></g>`;
  },
  ballroom(id, p) {
    const panes = [];
    for (let i = 0; i < 3; i += 1) panes.push(`<rect x="${18 + i * 94}" y="16" width="76" height="118" rx="38" fill="#18213a" stroke="#c9a24a" stroke-width="3"/><path d="M${18 + i * 94 + 38} 18v114M${22 + i * 94} 70h68" stroke="#c9a24a" stroke-width="1.6" opacity=".7"/>`);
    return `${panes.join('')}
    <g transform="translate(150 0)"><path d="M0 0v30" stroke="#c9a24a" stroke-width="2.5"/><ellipse cx="0" cy="48" rx="36" ry="11" fill="none" stroke="#e7c76a" stroke-width="3"/><ellipse cx="0" cy="54" rx="22" ry="7" fill="none" stroke="#c9a24a" stroke-width="2"/>
    <g fill="#ffe08a"><circle cx="-22" cy="62" r="4"/><circle cx="0" cy="68" r="5"/><circle cx="22" cy="62" r="4"/><circle cx="-11" cy="59" r="3"/><circle cx="11" cy="59" r="3"/><circle cx="0" cy="40" r="6"/></g>
    <g fill="#fff3b0" opacity=".85"><circle cx="-28" cy="72" r="2"/><circle cx="28" cy="72" r="2"/><circle cx="-46" cy="84" r="1.6"/><circle cx="46" cy="84" r="1.6"/><circle cx="-62" cy="100" r="1.3"/><circle cx="62" cy="100" r="1.3"/></g></g>
    <g stroke="rgba(255,255,255,.12)" stroke-width="1.4">${Array.from({ length: 9 }, (_, i) => `<path d="M150 76 L${-20 + i * 42} 220"/>`).join('')}${[176, 196, 212].map((y) => `<path d="M0 ${y} H300"/>`).join('')}</g>
    <g fill="#7a1f2b"><path d="M0 6h30c-4 30-10 46-26 52L0 40zM300 6h-30c4 30 10 46 26 52l4-18z"/></g>
    <g stroke="#e7c76a" stroke-width="2" fill="none"><path d="M0 10h26c-4 24-9 38-22 44M300 10h-26c4 24 9 38 22 44"/></g>`;
  },
  conservatory(id, p) {
    const panes = [];
    for (let i = 0; i < 6; i += 1) panes.push(`<path d="M${10 + i * 48} 10 L${34 + i * 48} 92" stroke="rgba(210,235,225,.35)" stroke-width="2"/><path d="M${58 + i * 48} 10 L${34 + i * 48} 92" stroke="rgba(210,235,225,.35)" stroke-width="2"/>`);
    const plant = (x, y, s, pot) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-20 0h40l-6 30h-28z" fill="${pot}"/><g fill="#3f8a5e"><ellipse cx="-16" cy="-18" rx="18" ry="7" transform="rotate(-32 -16 -18)"/><ellipse cx="18" cy="-22" rx="20" ry="7.5" transform="rotate(28 18 -22)"/><ellipse cx="0" cy="-34" rx="9" ry="22"/><ellipse cx="-22" cy="-40" rx="15" ry="6" transform="rotate(-58 -22 -40)"/><ellipse cx="22" cy="-44" rx="16" ry="6" transform="rotate(56 22 -44)"/></g><g fill="#62b27d"><ellipse cx="-8" cy="-26" rx="8" ry="3.6" transform="rotate(-40 -8 -26)"/><ellipse cx="10" cy="-32" rx="8" ry="3.6" transform="rotate(40 10 -32)"/></g></g>`;
    return `<rect x="0" y="0" width="300" height="96" fill="#bfe0d8" opacity=".14"/>
    ${panes.join('')}
    <path d="M0 96 H300" stroke="rgba(220,240,230,.4)" stroke-width="3"/>
    <g stroke="rgba(240,250,240,.25)" stroke-width="1.5">${Array.from({ length: 6 }, (_, i) => `<path d="M${16 + i * 48} 96 V158"/>`).join('')}</g>
    ${plant(52, 160, 1.25, '#a8573b')}${plant(150, 164, 0.86, '#3f6f8a')}${plant(250, 160, 1.35, '#a8573b')}
    <g transform="translate(196 62)"><ellipse cx="0" cy="0" rx="7" ry="9" fill="#f6c35a" transform="rotate(-20)"/><ellipse cx="8" cy="-2" rx="6" ry="8" fill="#f08b4b" transform="rotate(24 8 -2)"/><path d="M0 0v10" stroke="#3a2a1c" stroke-width="1.2"/></g>
    <g transform="translate(96 44)"><ellipse cx="0" cy="0" rx="5" ry="7" fill="#fff0b8" transform="rotate(30)"/><ellipse cx="7" cy="1" rx="5" ry="6" fill="#f6c35a" transform="rotate(-30 7 1)"/></g>
    <rect x="108" y="140" width="86" height="10" rx="3" fill="#6b4c33"/><rect x="116" y="150" width="8" height="24" fill="#4c3522"/><rect x="178" y="150" width="8" height="24" fill="#4c3522"/>`;
  },
  study(id, p) {
    return `<rect x="10" y="20" width="92" height="128" rx="4" fill="#2a1b12"/><rect x="14" y="24" width="84" height="120" fill="#3a2718"/>
    ${[0, 1, 2, 3].map((r) => `<rect x="16" y="${34 + r * 28}" width="80" height="4" fill="#553a24"/>${Array.from({ length: 6 }, (_, i) => `<rect x="${19 + i * 13}" y="${22 + r * 28}" width="${8 + ((i + r) % 3)}" height="${12 + ((i * 3 + r) % 5)}" fill="${['#b5523b', '#d9a441', '#3f7a6a', '#5d6fa8', '#e6d3ae'][(i + r) % 5]}"/>`).join('')}`).join('')}
    <ellipse cx="54" cy="88" rx="34" ry="10" fill="#6b4429" opacity=".0"/>
    <rect x="120" y="118" width="138" height="12" rx="3" fill="#5b3a22"/><rect x="126" y="130" width="10" height="42" fill="#452b18"/><rect x="242" y="130" width="10" height="42" fill="#452b18"/><rect x="128" y="150" width="122" height="6" fill="#452b18"/>
    <g transform="translate(176 76)"><rect x="-14" y="22" width="28" height="22" rx="4" fill="#1f4a3f"/><rect x="-3" y="8" width="6" height="14" fill="#c9a24a"/><path d="M-26 12 C-26 -6 26 -6 26 12 Z" fill="#2f7a5c"/><path d="M-26 12 C-14 18 14 18 26 12" fill="none" stroke="#f3d98a" stroke-width="2.5"/><ellipse cx="0" cy="38" rx="22" ry="5" fill="rgba(243,217,138,.22)"/></g>
    <rect x="134" y="106" width="34" height="10" rx="2" fill="#f1e5cb" transform="rotate(-4 134 106)"/><rect x="222" y="108" width="26" height="8" rx="2" fill="#f1e5cb" transform="rotate(5 222 108)"/>
    <g transform="translate(228 150)"><rect x="0" y="0" width="42" height="36" rx="8" fill="#6b3f2e"/><rect x="6" y="-22" width="30" height="26" rx="8" fill="#7e4c38"/><rect x="4" y="34" width="7" height="8" fill="#3a2418"/><rect x="31" y="34" width="7" height="8" fill="#3a2418"/></g>
    <circle cx="88" cy="128" r="24" fill="#b98c3e"/><circle cx="88" cy="128" r="22" fill="#d7b160"/><path d="M70 120c8 8 28 12 40 4M66 130c10 8 32 10 44 0M74 142c10 4 22 4 30-2M84 108c-2 12 0 26 4 40M96 108c0 12-2 26-6 40" stroke="#a57c33" stroke-width="1.6" fill="none" opacity=".8"/>`;
  },
  entrance(id, p) {
    return `<g><rect x="104" y="14" width="92" height="140" rx="46" fill="#1c1a24" stroke="#c9a24a" stroke-width="4"/><path d="M150 16v136" stroke="#c9a24a" stroke-width="3"/><g fill="#c9a24a"><circle cx="138" cy="88" r="3.4"/><circle cx="162" cy="88" r="3.4"/></g>
    <path d="M112 22c10-14 30-18 38-18s28 4 38 18" stroke="#c9a24a" stroke-width="2.5" fill="none"/>
    <rect x="124" y="44" width="22" height="34" rx="11" fill="#f6c35a" opacity=".55"/><rect x="154" y="44" width="22" height="34" rx="11" fill="#f6c35a" opacity=".55"/></g>
    <g fill="rgba(0,0,0,.3)">${Array.from({ length: 3 }, (_, r) => Array.from({ length: 6 }, (_, c) => `<rect x="${20 + c * 45 + (r % 2) * 22}" y="${62 + r * 32}" width="22" height="32"/>`).join('')).join('')}</g>
    <g><path d="M0 158 C60 150 240 150 300 158 L300 220 L0 220 Z" fill="#cfc6b8"/><g fill="rgba(30,30,40,.28)">${Array.from({ length: 4 }, (_, r) => Array.from({ length: 8 }, (_, c) => `<path d="M${-30 + c * 48 + (r % 2) * 24} ${166 + r * 14} l24 0 l-10 14 l-24 0 z"/>`).join('')).join('')}</g>
    <path d="M150 160 L124 220 L176 220 Z" fill="#8c2f39"/><path d="M150 162 L138 220 L162 220 Z" fill="#a83a45"/></g>
    <g transform="translate(34 132)"><rect x="0" y="0" width="40" height="30" rx="4" fill="#6e4a2b"/><path d="M20 0c-8-12-18-14-22-12M20 0c8-12 18-14 22-12" stroke="#3a2a1c" stroke-width="3" fill="none"/></g>
    <g transform="translate(228 18)"><path d="M26 0 48 10v20c0 16-10 26-22 32C14 56 4 46 4 30V10z" fill="#27395c" stroke="#c9a24a" stroke-width="3"/><path d="M26 14l5 10 11 1-8 8 2 11-10-6-10 6 2-11-8-8 11-1z" fill="#e7c76a"/></g>
    <g stroke="#c9a24a" stroke-width="2" fill="none"><path d="M70 40v34M230 96v30"/></g><g fill="#ffe08a"><circle cx="70" cy="42" r="9" opacity=".6"/><circle cx="70" cy="42" r="4.4"/><circle cx="230" cy="98" r="7" opacity=".55"/><circle cx="230" cy="98" r="3.4"/></g>`;
  },
  dining(id, p) {
    return `<rect x="96" y="16" width="108" height="66" rx="3" fill="#c9a24a"/><rect x="102" y="22" width="96" height="54" fill="#2a3a52"/>
    <ellipse cx="150" cy="42" rx="12" ry="15" fill="#e8c2a0"/><path d="M138 36c2-10 22-10 24 0-8-4-16-4-24 0z" fill="#5a4030"/><path d="M134 76c4-18 28-18 32 0z" fill="#5b2c38"/>
    <g>${[0, 1, 2].map((i) => `<rect x="${28 + i * 0}" y="0" width="0" height="0"/>`).join('')}
    <g transform="translate(30 94)"><path d="M0 0c8 8 18 8 26 0M10 0v14M16 0v14M22 0v14" stroke="#e7c76a" stroke-width="2.4" fill="none"/><g fill="#ffe08a"><ellipse cx="13" cy="-8" rx="4" ry="7"/><ellipse cx="25" cy="-9" rx="4" ry="7"/><ellipse cx="19" cy="-20" rx="9" ry="5" opacity=".45"/></g></g>
    <g transform="translate(246 94)"><path d="M0 0c8 8 18 8 26 0M10 0v14M16 0v14M22 0v14" stroke="#e7c76a" stroke-width="2.4" fill="none"/><g fill="#ffe08a"><ellipse cx="13" cy="-8" rx="4" ry="7"/><ellipse cx="25" cy="-9" rx="4" ry="7"/><ellipse cx="19" cy="-20" rx="9" ry="5" opacity=".45"/></g></g>
    <rect x="0" y="176" width="300" height="44" fill="#3d2618" opacity=".55"/>
    <path d="M40 146 L260 146 L246 190 L54 190 Z" fill="#f3e9d6"/><path d="M40 146 L260 146 L256 158 L44 158 Z" fill="#fffaf0"/>
    <path d="M40 146 L54 190 L46 198 L30 150 Z" fill="#8c2f39" opacity=".9"/>
    ${[92, 120, 150, 180, 208].map((x, i) => `<g transform="translate(${x} ${i === 2 ? 0 : 0})"><ellipse cx="0" cy="168" rx="17" ry="6" fill="#fffaf0" stroke="#c9b99a" stroke-width="1.4"/><ellipse cx="0" cy="168" rx="10" ry="3.4" fill="none" stroke="#c9a24a" stroke-width="1"/><circle cx="0" cy="160" r="4" fill="#a83a45"/><path d="M0 156c0-4 4-4 4-8" stroke="#3f7a5c" stroke-width="2" fill="none"/></g>`).join('')}
    <g transform="translate(150 150)"><rect x="-8" y="-30" width="16" height="30" rx="4" fill="#c9a24a" opacity=".85"/><rect x="-4" y="-44" width="8" height="16" fill="#f7f0dc"/><ellipse cx="0" cy="-52" rx="7" ry="10" fill="#ffd47a"/><ellipse cx="0" cy="-58" rx="14" ry="8" fill="#ffd47a" opacity=".3"/></g>
    <g stroke="#6e4a2b" stroke-width="5" stroke-linecap="round"><path d="M78 150v34M222 150v34"/></g>
    <g fill="#5a3a24"><rect x="60" y="128" width="26" height="20" rx="5"/><rect x="214" y="128" width="26" height="20" rx="5"/></g>`;
  },
  drawing(id, p) {
    return `<g transform="translate(104 30)"><rect x="0" y="0" width="92" height="86" rx="4" fill="#c9a24a"/><rect x="6" y="6" width="80" height="74" fill="#7a4a2a"/><rect x="6" y="40" width="80" height="40" fill="#4c6a4e"/><path d="M6 52c18-10 32 4 46-4s22-6 34 0v28H6z" fill="#35503a"/><circle cx="64" cy="26" r="10" fill="#f3d27a"/></g>
    <g transform="translate(150 150)"><path d="M-46 0h92v52h-92z" fill="#4a3122"/><rect x="-52" y="-8" width="104" height="12" rx="3" fill="#6e4a2b"/><path d="M-28 44c0-30 14-44 28-44s28 14 28 44z" fill="#1c1410"/><g fill="#f6a23c"><path d="M-16 44c0-8 5-16 12-22-2 8 2 14-2 22z"/><path d="M4 44c-3-10 2-22 10-28-2 10 4 18 0 28z"/><path d="M18 44c1-8 4-14 8-18 0 6 2 12 -1 18z" fill="#ffd47a"/></g></g>
    <g transform="translate(22 146)"><rect x="0" y="18" width="86" height="30" rx="10" fill="#3f6f7a"/><rect x="6" y="0" width="74" height="28" rx="11" fill="#4f8794"/><rect x="-4" y="22" width="12" height="26" rx="6" fill="#38626c"/><rect x="78" y="22" width="12" height="26" rx="6" fill="#38626c"/><rect x="8" y="48" width="8" height="8" fill="#2a1b12"/><rect x="70" y="48" width="8" height="8" fill="#2a1b12"/><rect x="26" y="2" width="20" height="20" rx="7" fill="#e6b84f" transform="rotate(-10 36 12)"/></g>
    <g transform="translate(226 150)"><rect x="0" y="0" width="48" height="8" rx="3" fill="#6e4a2b"/><rect x="6" y="8" width="6" height="26" fill="#4b2f1b"/><rect x="36" y="8" width="6" height="26" fill="#4b2f1b"/><rect x="26" y="-14" width="14" height="14" rx="2" fill="#f3e9d6"/><path d="M40 -10c6 0 8 4 8 6" stroke="#f3e9d6" stroke-width="2.5" fill="none"/></g>
    <rect x="130" y="58" width="40" height="52" rx="2" fill="rgba(255,255,255,.0)"/>`;
  },
  music(id, p) {
    return `<g transform="translate(106 84)"><path d="M0 0h88v38H74c0 14-18 14-18 0H32c0 14-18 14-18 0H0z" fill="#1f1a1e"/><rect x="8" y="-64" width="72" height="50" rx="4" fill="#2b2329"/><rect x="14" y="-58" width="60" height="6" fill="#f0e2c0"/><rect x="14" y="-46" width="60" height="4" fill="#e6d7b4"/><rect x="14" y="-36" width="60" height="4" fill="#e6d7b4"/><rect x="14" y="-26" width="60" height="4" fill="#e6d7b4"/><rect x="8" y="-14" width="72" height="14" fill="#f5ecd8"/><g fill="#1c171b">${[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => `<rect x="${13 + i * 7.2}" y="-14" width="4.4" height="${i % 3 === 2 ? 7 : 10}" rx="1"/>`).join('')}</g><rect x="30" y="-66" width="28" height="10" rx="3" fill="#f0e2c0"/><rect x="36" y="-72" width="16" height="6" fill="#c9a24a"/>
    <rect x="12" y="38" width="7" height="26" fill="#1f1a1e"/><rect x="69" y="38" width="7" height="26" fill="#1f1a1e"/><rect x="30" y="38" width="5" height="14" fill="#c9a24a"/><rect x="53" y="38" width="5" height="14" fill="#c9a24a"/></g>
    <g transform="translate(44 84)"><path d="M0 0c0-34 22-56 22-64 0 16 10 26 2 42-6 12-14 20-24 22z" fill="#c9a24a"/><path d="M2 0c6-26 18-44 20-56" stroke="#8f6d28" stroke-width="2" fill="none"/><path d="M-4 0c8 4 18 4 28 0M6 0v62M16 0v62" stroke="#a57c33" stroke-width="3" fill="none"/><rect x="-6" y="60" width="34" height="6" rx="3" fill="#c9a24a"/></g>
    <g transform="translate(224 128)"><rect x="0" y="20" width="44" height="8" rx="3" fill="#6e4a2b"/><rect x="4" y="28" width="6" height="30" fill="#4b2f1b"/><rect x="34" y="28" width="6" height="30" fill="#4b2f1b"/><path d="M10 20c4-12 20-12 24 0" stroke="#3a2a1c" stroke-width="2.5" fill="none"/><path d="M16 6c4-8 12-8 14 0" stroke="#3a2a1c" stroke-width="2.5" fill="none"/><path d="M22 8c0 8 4 12 4 12" stroke="#8c2f39" stroke-width="3" fill="none"/></g>
    <g fill="#1b2a44" opacity=".85"><rect x="14" y="16" width="66" height="104" rx="33"/></g><rect x="18" y="20" width="58" height="96" rx="29" fill="#233a5e" stroke="#c9a24a" stroke-width="3"/><path d="M47 22v92M20 68h54" stroke="#c9a24a" stroke-width="2"/><circle cx="47" cy="26" r="6" fill="#ffe3a0" opacity=".7"/>
    <g fill="#f3e9d6"><ellipse cx="250" cy="60" rx="8" ry="6" transform="rotate(-24 250 60)"/><ellipse cx="262" cy="76" rx="8" ry="6" transform="rotate(-24 262 76)"/><path d="M256 62v26M268 78v22" stroke="#f3e9d6" stroke-width="2.4"/><path d="M256 88c4 4 8 4 12 0M268 100c3 3 6 3 8 0" stroke="#f3e9d6" stroke-width="2.4" fill="none"/></g>`;
  },
  kitchen(id, p) {
    return `<rect x="0" y="52" width="300" height="10" fill="#4b3320"/>
    <g>${[40, 74, 108].map((x, i) => `<g transform="translate(${x} 52)"><circle cx="0" cy="22" r="15" fill="#b56a3a"/><circle cx="0" cy="22" r="10" fill="#8f4d28"/><circle cx="0" cy="22" r="4" fill="#d9a441"/><path d="M0 -6v8" stroke="#4b3320" stroke-width="3"/></g>`).join('')}</g>
    <g transform="translate(206 34)"><path d="M0 0h64v52h-64z" fill="#4b3a2c"/><path d="M14 0c0-14 36-14 36 0" fill="#5a4635"/><g fill="#e9dcc0">${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="${6 + i * 10}" y="-22" width="7" height="20" rx="2"/>`).join('')}</g><path d="M4 0v52M60 0v52" stroke="#2f2318" stroke-width="4"/></g>
    <g transform="translate(60 100)"><rect x="0" y="0" width="84" height="62" rx="6" fill="#3a3d42"/><rect x="8" y="10" width="30" height="24" rx="4" fill="#1b1d20"/><rect x="46" y="10" width="30" height="24" rx="4" fill="#1b1d20"/><g fill="#ffb657"><circle cx="18" cy="20" r="3"/><circle cx="26" cy="26" r="2.4"/><circle cx="58" cy="22" r="3"/><circle cx="68" cy="26" r="2.2"/></g><rect x="6" y="42" width="72" height="12" rx="3" fill="#23262a"/><circle cx="16" cy="48" r="4" fill="#c9a24a"/><circle cx="30" cy="48" r="4" fill="#c9a24a"/><circle cx="54" cy="48" r="4" fill="#c9a24a"/><circle cx="68" cy="48" r="4" fill="#c9a24a"/><rect x="14" y="62" width="8" height="26" fill="#23262a"/><rect x="62" y="62" width="8" height="26" fill="#23262a"/></g>
    <g transform="translate(166 146)"><rect x="0" y="20" width="116" height="12" rx="4" fill="#8a6a45"/><rect x="10" y="32" width="10" height="34" fill="#5b432a"/><rect x="96" y="32" width="10" height="34" fill="#5b432a"/><ellipse cx="34" cy="16" rx="22" ry="8" fill="#d9a45e"/><path d="M20 12c6-8 22-8 28 0" stroke="#f0c98a" stroke-width="2" fill="none"/><circle cx="78" cy="12" r="10" fill="#e9dcc0"/><path d="M70 12c4-6 12-6 16 0" stroke="#fffaf0" stroke-width="2" fill="none"/><rect x="62" y="4" width="6" height="6" fill="#c9a24a"/><path d="M22 2c2-6 8-8 8-8M32 2c0-8 4-10 4-10" stroke="#e9dcc0" stroke-width="2" fill="none" opacity=".7"/></g>
    <g fill="none" stroke="#c9a24a" stroke-width="2">${[0, 1, 2, 3, 4].map((i) => `<path d="M${104 + i * 16} 146c0-12 8-12 8-24"/>`).join('')}</g>`;
  },
  games(id, p) {
    return `<g transform="translate(58 96)"><rect x="0" y="0" width="184" height="84" rx="14" fill="#5a3520"/><rect x="10" y="10" width="164" height="64" rx="8" fill="#1f6a4a"/><g fill="none" stroke="#6b3f26" stroke-width="6"><rect x="14" y="14" width="156" height="56" rx="5" fill="#267a57"/><circle cx="14" cy="42" r="6" fill="#267a57"/><circle cx="170" cy="42" r="6" fill="#267a57"/></g>
    ${[[46, 34, '#c94b3b'], [62, 30, '#e6c14f'], [78, 46, '#e6c14f'], [62, 54, '#c94b3b'], [126, 32, '#f5f0e6'], [140, 50, '#1c2333'], [108, 42, '#f5f0e6']].map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="6.4" fill="${c}" stroke="rgba(0,0,0,.25)" stroke-width="1.4"/>`).join('')}
    <g transform="translate(140 64) rotate(-24)"><rect x="0" y="0" width="62" height="5" rx="2.5" fill="#e6d3ae"/><rect x="58" y="0" width="8" height="5" fill="#3a6fa8"/></g>
    <rect x="14" y="84" width="14" height="40" rx="4" fill="#3d2415"/><rect x="156" y="84" width="14" height="40" rx="4" fill="#3d2415"/></g>
    <g transform="translate(244 60)"><rect x="-22" y="-22" width="44" height="44" rx="6" fill="#1f1a16" stroke="#c9a24a" stroke-width="3"/><circle cx="0" cy="0" r="15" fill="#8c2f39"/><circle cx="0" cy="0" r="10" fill="#c94b3b"/><circle cx="0" cy="0" r="4" fill="#e6c14f"/><path d="M-12 -12l24 24M12 -12l-24 24" stroke="#f3e9d6" stroke-width="2" opacity=".6"/></g>
    <g transform="translate(26 120)"><rect x="0" y="0" width="34" height="52" rx="7" fill="#7a3b55"/><rect x="4" y="4" width="26" height="20" rx="5" fill="#a85a78"/><rect x="3" y="48" width="6" height="40" fill="#c9a24a"/><rect x="25" y="48" width="6" height="40" fill="#c9a24a"/></g>
    <g><rect x="150" y="14" width="88" height="16" rx="4" fill="#6b4429"/><rect x="158" y="30" width="8" height="22" fill="#4b2f1b"/><rect x="222" y="30" width="8" height="22" fill="#4b2f1b"/><g><path d="M170 30v-14c4-8 12-8 14 0v14z" fill="#3f6f4a"/><circle cx="205" cy="14" r="8" fill="#d9a441"/><rect x="200" y="4" width="10" height="5" rx="2" fill="#8f6d28"/><rect x="190" y="16" width="16" height="14" rx="2" fill="#e6d3ae"/><path d="M194 20h8M194 25h6" stroke="#8a6a45" stroke-width="1.6"/></g></g>`;
  },
};

export function roomArtSVG(roomId) {
  const p = ROOM_PALETTE[roomId] || ROOM_PALETTE.library;
  const draw = ROOM_ART[roomId] || ROOM_ART.library;
  return `<svg class="room-art" viewBox="0 0 300 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">${roomBase(roomId, p)}${draw(roomId, p)}</svg>`;
}

// ---------------------------------------------------------------------------
// Cover / hero illustration
// ---------------------------------------------------------------------------
export function coverArtSVG(opts = {}) {
  const uid = `c${Math.random().toString(36).slice(2, 8)}`;
  const windows = [];
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 3; c += 1) {
      const lit = (r * 3 + c) % 4 !== 1;
      windows.push(`<rect x="${252 + c * 34}" y="${168 + r * 34}" width="16" height="22" rx="2" fill="${lit ? '#ffd478' : '#27324f'}" opacity="${lit ? 0.95 : 0.8}"/>`);
    }
  }
  return `<svg viewBox="0 0 640 380" class="cover-art" preserveAspectRatio="xMidYMid slice" ${opts.label ? `role="img" aria-label="${esc(opts.label)}"` : 'aria-hidden="true"'} focusable="false" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="${uid}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0e1730"/><stop offset=".55" stop-color="#1c2a52"/><stop offset="1" stop-color="#3a3f6b"/></linearGradient>
    <radialGradient id="${uid}moon" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff3c4"/><stop offset=".7" stop-color="#f3d27a"/><stop offset="1" stop-color="#f3d27a" stop-opacity="0"/></radialGradient>
    <radialGradient id="${uid}glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffcf6b" stop-opacity=".8"/><stop offset="1" stop-color="#ffcf6b" stop-opacity="0"/></radialGradient>
    <linearGradient id="${uid}fog" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#c7d2f0" stop-opacity="0"/><stop offset=".5" stop-color="#c7d2f0" stop-opacity=".22"/><stop offset="1" stop-color="#c7d2f0" stop-opacity="0"/></linearGradient>
  </defs>
  <rect width="640" height="380" fill="url(#${uid}sky)"/>
  <g fill="#fff"><circle cx="60" cy="46" r="1.6" opacity=".8"/><circle cx="128" cy="80" r="1.2" opacity=".6"/><circle cx="556" cy="36" r="1.6" opacity=".8"/><circle cx="600" cy="104" r="1.2" opacity=".6"/><circle cx="470" cy="70" r="1.3" opacity=".55"/><circle cx="212" cy="36" r="1.1" opacity=".6"/><circle cx="36" cy="130" r="1.3" opacity=".5"/><circle cx="380" cy="30" r="1.2" opacity=".6"/></g>
  <circle cx="498" cy="92" r="78" fill="url(#${uid}moon)" opacity=".55"/>
  <circle cx="498" cy="92" r="40" fill="#f7e3a4"/><circle cx="484" cy="84" r="7" fill="#e9cf88" opacity=".7"/><circle cx="512" cy="104" r="5" fill="#e9cf88" opacity=".6"/><circle cx="506" cy="78" r="3.4" fill="#e9cf88" opacity=".5"/>
  <g fill="#b9c4e6" opacity=".24"><ellipse cx="170" cy="150" rx="130" ry="9"/><ellipse cx="420" cy="166" rx="150" ry="8"/></g>
  <g fill="#c7d2f0" opacity=".35"><ellipse cx="520" cy="140" rx="60" ry="4"/><ellipse cx="548" cy="150" rx="80" ry="5"/></g>
  <!-- distant hills -->
  <path d="M0 300 C80 270 150 284 230 292 C300 298 380 268 470 282 C540 292 590 286 640 276 L640 380 L0 380 Z" fill="#121a33"/>
  <!-- manor silhouette -->
  <g>
    <rect x="196" y="190" width="270" height="120" fill="#1b2238"/>
    <path d="M186 192 L331 136 L476 192 Z" fill="#232c48"/>
    <path d="M186 192 L331 136 L476 192" stroke="#3c4a75" stroke-width="3" fill="none"/>
    <rect x="236" y="130" width="54" height="86" fill="#1b2238"/><path d="M228 132 L263 92 L298 132 Z" fill="#232c48"/>
    <rect x="372" y="118" width="58" height="92" fill="#1b2238"/><path d="M364 120 L401 78 L438 120 Z" fill="#232c48"/>
    <rect x="426" y="146" width="26" height="64" fill="#1b2238"/><path d="M422 148 L439 122 L456 148 Z" fill="#232c48"/>
    <rect x="240" y="118" width="10" height="26" fill="#232c48"/><rect x="394" y="104" width="12" height="34" fill="#232c48"/><rect x="329" y="120" width="4" height="20" fill="#3c4a75"/>
    <!-- clock tower -->
    <rect x="300" y="98" width="62" height="96" fill="#1e2740"/><path d="M294 100 L331 58 L368 100 Z" fill="#27324f"/>
    <circle cx="331" cy="128" r="15" fill="#f3d27a"/><circle cx="331" cy="128" r="12" fill="#fff3c9"/><path d="M331 128 V120 M331 128 L338 131" stroke="#1b2238" stroke-width="2.4" stroke-linecap="round"/>
    ${windows.join('')}
    <rect x="316" y="262" width="34" height="48" rx="3" fill="#f0b95a"/><path d="M333 262v48M316 286h34" stroke="#1b2238" stroke-width="3"/>
    <rect x="222" y="230" width="26" height="34" rx="2" fill="#ffd478" opacity=".85"/><rect x="420" y="214" width="22" height="38" rx="2" fill="#ffd478" opacity=".85"/>
  </g>
  <!-- grounds, path, gate -->
  <path d="M0 332 C140 312 480 312 640 336 L640 380 L0 380 Z" fill="#0d1427"/>
  <path d="M300 380 C318 350 344 340 352 320 L372 322 C368 344 392 356 420 380 Z" fill="#3a456d"/>
  <g fill="#0b1122"><ellipse cx="90" cy="322" rx="64" ry="22"/><ellipse cx="590" cy="318" rx="56" ry="20"/></g>
  <g fill="url(#${uid}fog)"><rect x="-40" y="300" width="720" height="12" rx="6"/><rect x="60" y="318" width="560" height="10" rx="5"/></g>
  <!-- glowing lantern in the foreground -->
  <g transform="translate(96 250)">
    <circle cx="0" cy="-6" r="70" fill="url(#${uid}glow)"/>
    <path d="M0 62V18" stroke="#0a0f1e" stroke-width="6" stroke-linecap="round"/>
    <path d="M-22 8c0-22 44-22 44 0" fill="none" stroke="#0a0f1e" stroke-width="5"/>
    <path d="M-18 8h36l-5 34h-26z" fill="#ffd478" stroke="#0a0f1e" stroke-width="4" stroke-linejoin="round"/>
    <path d="M-8 16c4 4 4 12 0 18M6 16c-4 4-4 12 0 18" stroke="#e08a2e" stroke-width="2.5" fill="none" stroke-linecap="round"/>
    <rect x="-22" y="42" width="44" height="8" rx="3" fill="#0a0f1e"/>
  </g>
  <!-- a wren on a branch -->
  <g transform="translate(560 226)">
    <path d="M-70 30 C-40 18 -6 22 26 12" stroke="#0a0f1e" stroke-width="4" fill="none" stroke-linecap="round"/>
    <g transform="translate(-4 2)">
      <ellipse cx="0" cy="0" rx="15" ry="11" fill="#8a5a3a"/><circle cx="13" cy="-7" r="8" fill="#8a5a3a"/>
      <path d="M-12 -2 C-26 -10 -30 2 -14 8 Z" fill="#6e462c"/><path d="M-6 2c6 6 14 6 18 2-4 6-14 6-18-2z" fill="#d9b38a"/>
      <path d="M21 -7 L29 -5 L21 -3 Z" fill="#f3d27a"/><circle cx="15" cy="-9" r="1.6" fill="#0a0f1e"/>
      <path d="M-2 -10c4-6 10-6 12-2" stroke="#6e462c" stroke-width="2.4" fill="none" stroke-linecap="round"/>
      <path d="M-2 10v5M4 10v5" stroke="#0a0f1e" stroke-width="2"/>
    </g>
  </g>
  <g fill="#7d8cc0" opacity=".5"><circle cx="470" cy="300" r="2"/><circle cx="500" cy="318" r="1.6"/><circle cx="610" cy="286" r="1.8"/></g>
</svg>`;
}

// ---------------------------------------------------------------------------
// GleeLume brand mark + small UI icons
// ---------------------------------------------------------------------------
export function logoMarkSVG(size = 36) {
  const uid = `l${Math.random().toString(36).slice(2, 7)}`;
  return `<svg viewBox="0 0 48 48" width="${size}" height="${size}" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">
  <defs><linearGradient id="${uid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffd36b"/><stop offset="1" stop-color="#e8663d"/></linearGradient></defs>
  <rect x="2" y="2" width="44" height="44" rx="14" fill="url(#${uid})"/>
  <path d="M24 9c5 5 9.5 9.5 9.5 16.2C33.5 31 29.3 35 24 35s-9.5-4-9.5-9.8C14.5 18.5 19 14 24 9z" fill="#fff8e7"/>
  <path d="M24 19c2.4 2.6 4.2 4.6 4.2 7.6 0 2.8-1.9 4.6-4.2 4.6s-4.2-1.8-4.2-4.6c0-3 1.8-5 4.2-7.6z" fill="#e8663d"/>
  <path d="M14 39h20" stroke="#fff8e7" stroke-width="3" stroke-linecap="round"/>
</svg>`;
}

const UI_ICONS = {
  eye: '<path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/>',
  map: '<path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20z"/><path d="M9 4v13.5M15 6.5V20"/>',
  door: '<path d="M5 21h14M7 21V4h10v17"/><circle cx="14" cy="12.5" r="1"/>',
  check: '<path d="m4.5 12.5 5 5L20 6.5"/>',
  spark: '<path d="M12 2.5 14 9l6.5 2-6.5 2-2 6.5-2-6.5L3.5 11 10 9z"/><path d="M19 3v4M17 5h4"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
  mask: '<path d="M4 7c5-2 11-2 16 0 0 6-3 11-8 13-5-2-8-7-8-13z"/><circle cx="9" cy="11" r="1.2"/><circle cx="15" cy="11" r="1.2"/><path d="M9 15c2 1.4 4 1.4 6 0"/>',
  home: '<path d="M3 11 12 3l9 8"/><path d="M5.5 9.5V21h13V9.5"/><path d="M10 21v-6h4v6"/>',
  die: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><circle cx="8.5" cy="8.5" r="1.2" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
  users: '<circle cx="9" cy="8" r="3.4"/><path d="M2.5 20c.6-4 3.2-6 6.5-6s5.9 2 6.5 6"/><circle cx="17" cy="9.5" r="2.6"/><path d="M16.5 14.3c2.8.2 4.6 2 5 5"/>',
  hand: '<path d="M8 12V5.5a1.8 1.8 0 0 1 3.6 0V11M11.6 10.5V4.2a1.8 1.8 0 0 1 3.6 0V11M15.2 11V6a1.8 1.8 0 0 1 3.6 0v8.2c0 4-2.6 7-6.6 7-3.2 0-5-1.6-6.8-4.6l-2.3-4a1.8 1.8 0 0 1 3-1.8L8 13"/>',
  flag: '<path d="M5 21V4M5 5h11l-1.6 3.6L16 12H5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2"/>',
  book: '<path d="M12 6.5C10 5 7 4.6 4 5v13c3-.4 6 0 8 1.5 2-1.5 5-1.9 8-1.5V5c-3-.4-6 0-8 1.5z"/><path d="M12 6.5v13"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5 7.3 7.3M16.7 16.7l1.8 1.8M18.5 5.5 16.7 7.3M7.3 16.7l-1.8 1.8"/>',
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none"/>',
  arrow: '<path d="M4 12h16M13 5l7 7-7 7"/>',
  back: '<path d="M20 12H4M11 5l-7 7 7 7"/>',
  close: '<path d="M5 5l14 14M19 5 5 19"/>',
  heart: '<path d="M12 20.5S3.5 15.6 3.5 9.6A4.6 4.6 0 0 1 12 7.2a4.6 4.6 0 0 1 8.5 2.4c0 6-8.5 10.9-8.5 10.9z"/>',
  star: '<path d="m12 3.6 2.6 5.4 5.9.8-4.3 4.2 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.8l5.9-.8z"/>',
  trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 5.5H4v1.8A3.2 3.2 0 0 0 7.2 10.5M17 5.5h3v1.8a3.2 3.2 0 0 1-3.2 3.2M12 14v4M8 20.5h8M9 18h6"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  qr: '<rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1"/><path d="M14 14h2.5v2.5H14zM18 18h2.5v2.5H18zM14 18.5h1.5M18.5 14v1.5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.2"/>',
  warn: '<path d="M12 3.5 22 20H2z"/><path d="M12 9.5v5M12 17.2v.2"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.5-4M4 4v4.5h4.5M4 13a8 8 0 0 0 14.5 4M20 20v-4.5h-4.5"/>',
};

export function icon(name, size = 20, className = '') {
  const inner = UI_ICONS[name] || UI_ICONS.info;
  return `<svg class="icon${className ? ` ${className}` : ''}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${inner}</svg>`;
}

// Export emblem catalog for legend / test screens.
export const EMBLEM_NAMES = Object.keys(EMBLEM_PATHS);
export function roomPalette(roomId) { return ROOM_PALETTE[roomId] || null; }
export function roomName(roomId) { return ROOM_BY_ID[roomId]?.name || roomId; }
export const ROOM_IDS = ROOMS.map((r) => r.id);
