// Small UI kit: icons, badges, modal, toast, confirm.
import { esc, contrastText } from './utils.js';
import { HEALTH } from './metrics.js';

const P = {
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  board: '<rect x="3" y="3" width="5" height="18" rx="1.5"/><rect x="10" y="3" width="5" height="12" rx="1.5"/><rect x="17" y="3" width="4" height="8" rx="1.5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68 1.65 1.65 0 0 0 10 3.17V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9c.14.34.22.7.22 1.08V10a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  report: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
  pause: '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>',
  rocket: '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  ticket: '<path d="M2 9a3 3 0 0 0 0 6v3a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-3a3 3 0 0 0 0-6V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2z"/><path d="M13 5v2M13 17v2M13 11v2"/>',
  arrowRight: '<path d="M5 12h14M13 5l7 7-7 7"/>',
  arrowLeft: '<path d="M19 12H5M11 19l-7-7 7-7"/>',
  up: '<path d="m18 15-6-6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3"/>',
  note: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  task: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m8 12 3 3 5-6"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>',
};

export function icon(name, size = 16, cls = '') {
  return `<svg class="ico ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
}

export function phaseBadge(phase) {
  if (!phase) return '<span class="badge">—</span>';
  return `<span class="phase-badge" style="--pc:${esc(phase.color)}"><i></i>${esc(phase.name)}</span>`;
}

export function phaseChip(phase) {
  return `<span class="phase-chip" style="background:${esc(phase.color)};color:${contrastText(phase.color)}">${esc(phase.name)}</span>`;
}

export function healthBadge(key) {
  const h = HEALTH[key] || HEALTH['on-track'];
  return `<span class="health tone-${h.tone}">${icon(h.icon, 12)}${esc(h.label)}</span>`;
}

export function priorityBadge(p) {
  const map = { low: 'Low', medium: 'Medium', high: 'High', critical: 'Critical' };
  return `<span class="prio prio-${esc(p)}">${esc(map[p] || p)}</span>`;
}

export function avatar(name, size = 26, title = name) {
  const ini = (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
  let h = 0;
  for (const ch of name || '') h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `<span class="avatar" style="--av:${h};width:${size}px;height:${size}px" title="${esc(title)}">${esc(ini)}</span>`;
}

export function progressBar(pct, tone = 'accent') {
  const w = Math.max(0, Math.min(100, pct));
  return `<div class="bar"><div class="bar-fill tone-${tone}" style="width:${w}%"></div></div>`;
}

// ---------- toast ----------
export function toast(msg, tone = 'good') {
  let host = document.getElementById('toasts');
  if (!host) {
    host = document.createElement('div');
    host.id = 'toasts';
    host.setAttribute('role', 'status');
    document.body.appendChild(host);
  }
  const el = document.createElement('div');
  el.className = `toast tone-${tone}`;
  el.innerHTML = `${icon(tone === 'good' ? 'check' : 'alert', 14)}<span>${esc(msg)}</span>`;
  host.appendChild(el);
  setTimeout(() => el.classList.add('out'), 3200);
  setTimeout(() => el.remove(), 3600);
}

// ---------- modal ----------
let openModalEl = null;
export function closeModal() {
  if (!openModalEl) return;
  openModalEl.remove();
  openModalEl = null;
  document.removeEventListener('keydown', escHandler);
}
function escHandler(e) {
  if (e.key === 'Escape') closeModal();
}

/**
 * Open a modal. `body` is HTML. `onSubmit(formData, form)` may return false/string to keep it open.
 * Returns the root element so callers can wire extra behaviour.
 */
export function modal({ title, body, submitLabel = 'Save', onSubmit, wide = false, danger = false, footer }) {
  closeModal();
  const root = document.createElement('div');
  root.className = 'modal-backdrop';
  root.innerHTML = `
    <form class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}" novalidate>
      <header class="modal-head"><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-close aria-label="Close">${icon('x')}</button></header>
      <div class="modal-body">${body}</div>
      <div class="form-error" hidden></div>
      <footer class="modal-foot">${
        footer ??
        `<button type="button" class="btn ghost" data-close>Cancel</button>${
          onSubmit ? `<button type="submit" class="btn ${danger ? 'danger' : 'primary'}">${esc(submitLabel)}</button>` : ''
        }`
      }</footer>
    </form>`;
  document.body.appendChild(root);
  openModalEl = root;
  document.addEventListener('keydown', escHandler);
  root.addEventListener('mousedown', (e) => {
    if (e.target === root) closeModal();
  });
  root.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeModal));
  const form = root.querySelector('form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!onSubmit) return closeModal();
    const errEl = form.querySelector('.form-error');
    // native required checks
    const bad = [...form.querySelectorAll('[required]')].find((el) => !String(el.value).trim());
    if (bad) {
      errEl.textContent = `${bad.dataset.label || bad.name || 'A field'} is required.`;
      errEl.hidden = false;
      bad.focus();
      return;
    }
    const data = Object.fromEntries(new FormData(form).entries());
    form.querySelectorAll('input[type=checkbox][name]').forEach((cb) => (data[cb.name] = cb.checked));
    const res = await onSubmit(data, form);
    if (typeof res === 'string') {
      errEl.textContent = res;
      errEl.hidden = false;
      return;
    }
    if (res !== false) closeModal();
  });
  const first = form.querySelector('input:not([type=hidden]),select,textarea');
  setTimeout(() => (first || form.querySelector('button[type=submit]'))?.focus(), 30);
  return root;
}

export function confirmDialog({ title, message, confirmLabel = 'Confirm', danger = true }) {
  return new Promise((resolve) => {
    let done = false;
    const root = modal({
      title,
      body: `<p class="muted-text">${esc(message)}</p>`,
      submitLabel: confirmLabel,
      danger,
      onSubmit: () => {
        done = true;
        resolve(true);
      },
    });
    const obs = new MutationObserver(() => {
      if (!document.body.contains(root)) {
        obs.disconnect();
        if (!done) resolve(false);
      }
    });
    obs.observe(document.body, { childList: true });
  });
}

export const field = (label, control, hint = '', cls = '') =>
  `<label class="field ${cls}"><span class="field-label">${esc(label)}</span>${control}${hint ? `<span class="field-hint">${hint}</span>` : ''}</label>`;

export const options = (list, selected, { blank } = {}) =>
  (blank != null ? `<option value="">${esc(blank)}</option>` : '') +
  list
    .map((o) => {
      const v = typeof o === 'object' ? o.value : o;
      const l = typeof o === 'object' ? o.label : o;
      return `<option value="${esc(v)}" ${String(v) === String(selected ?? '') ? 'selected' : ''}>${esc(l)}</option>`;
    })
    .join('');

export function emptyState(title, text, action = '') {
  return `<div class="empty">${icon('layers', 28)}<h3>${esc(title)}</h3><p>${esc(text)}</p>${action}</div>`;
}
