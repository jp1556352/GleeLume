// Small DOM helpers shared by the TV app and the phone controller.
// Everything is rendered with plain DOM APIs / escaped templates so data coming
// from the server can never be interpreted as HTML.

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function qs(sel, root = document) { return root.querySelector(sel); }
export function qsa(sel, root = document) { return Array.from(root.querySelectorAll(sel)); }

export function fromHtml(html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html.trim();
  return tpl.content.firstElementChild;
}

// ---------------------------------------------------------------------------
// Live regions (screen-reader announcements)
// ---------------------------------------------------------------------------
export function announce(text, { assertive = false } = {}) {
  const id = assertive ? 'live-assertive' : 'live-polite';
  const region = document.getElementById(id);
  if (!region) return;
  // Clear first so repeating the same sentence is still announced.
  region.textContent = '';
  setTimeout(() => { region.textContent = text; }, 40);
}

// ---------------------------------------------------------------------------
// Accessible modal dialog with focus trap
// ---------------------------------------------------------------------------
const modalStack = [];

export function anyModalOpen() { return modalStack.length > 0; }

export function closeTopModal() {
  const top = modalStack[modalStack.length - 1];
  if (top) top.close();
}

export function closeAllModals() {
  while (modalStack.length) modalStack[modalStack.length - 1].close();
}

/**
 * openModal({ title, body, actions, dismissible, className, onClose })
 *   body: HTML string (escape dynamic values!)
 *   actions: [{ label, value, kind: 'primary'|'ghost'|'danger'|'quiet', autofocus, keepOpen, onClick }]
 * Returns { el, close, setBody }.
 */
export function openModal({ title, body = '', actions = [], dismissible = true, className = '', onClose = null, hideTitle = false, iconHtml = '' }) {
  const root = document.getElementById('modal-root') || document.body;
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const titleId = `modal-title-${Math.random().toString(36).slice(2, 8)}`;
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  const actionsHtml = actions.length
    ? `<div class="modal-actions">${actions.map((a, i) => `<button type="button" class="btn btn-${a.kind || 'primary'}${a.wide ? ' btn-wide' : ''}" data-modal-action="${i}">${esc(a.label)}</button>`).join('')}</div>`
    : '';
  backdrop.innerHTML = `
    <div class="modal ${className}" role="dialog" aria-modal="true" ${hideTitle ? '' : `aria-labelledby="${titleId}"`} tabindex="-1">
      ${hideTitle ? '' : `<div class="modal-head">${iconHtml}<h2 class="modal-title" id="${titleId}">${esc(title)}</h2>${dismissible ? '<button type="button" class="icon-btn modal-x" data-modal-close aria-label="Close">✕</button>' : ''}</div>`}
      ${!hideTitle && !dismissible ? '' : ''}
      <div class="modal-body">${body}</div>
      ${actionsHtml}
    </div>`;
  root.appendChild(backdrop);
  const dialog = backdrop.querySelector('.modal');
  const priorOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  let closed = false;
  const api = {
    el: dialog,
    close() {
      if (closed) return;
      closed = true;
      const idx = modalStack.indexOf(api);
      if (idx >= 0) modalStack.splice(idx, 1);
      backdrop.remove();
      if (modalStack.length === 0) document.body.style.overflow = priorOverflow;
      else modalStack[modalStack.length - 1].el.focus();
      if (previousFocus && document.contains(previousFocus)) {
        try { previousFocus.focus({ preventScroll: true }); } catch { /* ignore */ }
      }
      if (onClose) { try { onClose(); } catch (err) { console.error(err); } }
    },
    setBody(html) {
      dialog.querySelector('.modal-body').innerHTML = html;
    },
  };

  backdrop.addEventListener('click', (ev) => {
    const closeBtn = ev.target.closest('[data-modal-close]');
    if (closeBtn) { api.close(); return; }
    if (ev.target === backdrop && dismissible) { api.close(); return; }
    const actionBtn = ev.target.closest('[data-modal-action]');
    if (actionBtn) {
      const action = actions[Number(actionBtn.dataset.modalAction)];
      if (!action) return;
      let result;
      if (action.onClick) result = action.onClick({ ev, modal: api, button: actionBtn });
      if (result === false || action.keepOpen) return;
      api.close();
    }
  });

  dialog.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && dismissible) {
      ev.stopPropagation();
      api.close();
      return;
    }
    if (ev.key !== 'Tab') return;
    const focusables = qsa('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', dialog)
      .filter((el) => !el.disabled && el.offsetParent !== null);
    if (focusables.length === 0) { ev.preventDefault(); dialog.focus(); return; }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (ev.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
      ev.preventDefault(); last.focus();
    } else if (!ev.shiftKey && document.activeElement === last) {
      ev.preventDefault(); first.focus();
    }
  });

  modalStack.push(api);
  const autofocus = dialog.querySelector('[data-autofocus]') || dialog.querySelector('.modal-actions .btn-primary, .modal-actions .btn-danger') || dialog.querySelector('.modal-actions .btn') || dialog;
  requestAnimationFrame(() => {
    if (document.contains(autofocus)) {
      try { autofocus.focus({ preventScroll: true }); } catch { /* ignore */ }
    }
  });
  // Mark an autofocus action if requested
  if (actions.length) {
    const idx = actions.findIndex((a) => a.autofocus);
    if (idx >= 0) dialog.querySelector(`[data-modal-action="${idx}"]`)?.setAttribute('data-autofocus', '');
  }
  return api;
}

// ---------------------------------------------------------------------------
// Misc formatting helpers
// ---------------------------------------------------------------------------
export function timeAgo(ts) {
  if (!ts) return '';
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(ts).toLocaleDateString();
}

export function dialogConfirm({ title, body, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false }) {
  return new Promise((resolve) => {
    let answered = false;
    openModal({
      title,
      body,
      dismissible: true,
      actions: [
        { label: cancelLabel, kind: 'ghost', onClick: () => { answered = true; resolve(false); } },
        { label: confirmLabel, kind: danger ? 'danger' : 'primary', autofocus: !danger, onClick: () => { answered = true; resolve(true); } },
      ],
      onClose: () => { if (!answered) resolve(false); },
    });
  });
}
