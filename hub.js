// GleeLume hub — injects original SVG artwork and handles the mobile nav.
import { coverArtSVG, logoMarkSVG, icon } from './mystery/js/art.js';

function setHtml(id, html) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
}

setHtml('brand-mark', logoMarkSVG(42));
setHtml('footer-mark', logoMarkSVG(36));
setHtml('hero-art', coverArtSVG({ label: 'Wrenfield Hall at night, with a glowing lantern and a wren on a branch' }));
setHtml('featured-thumb', coverArtSVG({ label: 'Wrenfield Hall at night' }));
setHtml('hero-play-icon', icon('play', 22));

for (const holder of document.querySelectorAll('.fi[data-icon]')) {
  holder.innerHTML = icon(holder.dataset.icon, 22);
}

const year = document.getElementById('year');
if (year) year.textContent = String(new Date().getFullYear());

// Mobile navigation
const toggle = document.getElementById('nav-toggle');
const header = document.querySelector('.site-header');
if (toggle && header) {
  toggle.addEventListener('click', () => {
    const open = !header.classList.contains('nav-open');
    header.classList.toggle('nav-open', open);
    toggle.setAttribute('aria-expanded', String(open));
  });
  // Close the menu after choosing an in-page link.
  header.querySelectorAll('.site-nav a').forEach((a) => {
    a.addEventListener('click', () => {
      header.classList.remove('nav-open');
      toggle.setAttribute('aria-expanded', 'false');
    });
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && header.classList.contains('nav-open')) {
      header.classList.remove('nav-open');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.focus();
    }
  });
}
