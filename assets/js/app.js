import * as store from './store.js';
import { icon, closeModal, toast } from './ui.js';
import { esc } from './utils.js';
import { allMetrics } from './metrics.js';
import { customerForm } from './actions.js';
import { renderDashboard } from './views/dashboard.js';
import { renderCustomers, renderBoard } from './views/customers.js';
import { renderCustomer } from './views/customer.js';
import { renderAdmin } from './views/admin.js';

// Name shown in the footer on every page.
const FOOTER_NAME = 'Revanth Reddy Abbati';

const ROUTES = [
  { re: /^\/?$/, view: renderDashboard, nav: 'dashboard' },
  { re: /^\/dashboard$/, view: renderDashboard, nav: 'dashboard' },
  { re: /^\/customers$/, view: renderCustomers, nav: 'customers' },
  { re: /^\/customers\/(?<id>[\w-]+)$/, view: renderCustomer, nav: 'customers' },
  { re: /^\/board$/, view: renderBoard, nav: 'board' },
  { re: /^\/admin(?:\/(?<tab>\w+))?$/, view: renderAdmin, nav: 'admin' },
];

const NAV = [
  ['dashboard', 'Dashboard', 'dashboard', '#/dashboard'],
  ['customers', 'Customers', 'users', '#/customers'],
  ['board', 'Status board', 'board', '#/board'],
  ['admin', 'Admin setup', 'settings', '#/admin'],
];

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  return { path, query: new URLSearchParams(qs || '') };
}

function shell() {
  document.getElementById('app').innerHTML = `
    <aside class="sidebar" id="sidebar">
      <a class="brand" href="#/dashboard"><span class="brand-mark">${icon('rocket', 18)}</span><span><b>OnboardingSuite</b><small id="org-name"></small></span></a>
      <nav class="nav" id="nav"></nav>
      <div class="side-foot">
        <div class="side-user" id="side-user"></div>
        <button class="icon-btn" id="theme-toggle" aria-label="Toggle dark mode"></button>
      </div>
    </aside>
    <div class="main">
      <header class="topbar">
        <button class="icon-btn menu-btn" id="menu-btn" aria-label="Open menu">${icon('menu')}</button>
        <div class="search global-search">${icon('search', 14)}<input type="search" id="global-search" placeholder="Jump to customer…" autocomplete="off" aria-label="Find customer"><ul class="suggest" id="suggest" hidden></ul></div>
        <button class="btn primary sm" data-new-customer>${icon('plus', 14)}<span class="hide-sm">New onboarding</span></button>
      </header>
      <main id="view" tabindex="-1"></main>
    </div>
    <footer class="app-footer" id="app-footer"></footer>
    <div class="tooltip" id="tip" role="tooltip" hidden></div>`;
}

function renderNav(active) {
  const st = store.getState();
  const M = allMetrics(st);
  const attention = st.customers.filter((c) => {
    const m = M.get(c.id);
    return m.isOpen && (m.health === 'overdue' || m.health === 'at-risk');
  }).length;
  document.getElementById('nav').innerHTML = NAV.map(
    ([k, label, ic, href]) =>
      `<a href="${href}" class="${active === k ? 'on' : ''}" ${active === k ? 'aria-current="page"' : ''}>${icon(ic)}<span>${label}</span>${k === 'customers' && attention ? `<span class="nav-count" title="${attention} at risk or overdue">${attention}</span>` : ''}</a>`,
  ).join('');
  document.getElementById('org-name').textContent = st.settings.orgName;
  document.getElementById('app-footer').innerHTML = `<span>OnboardingSuite</span><span class="dot-sep">·</span><span>Built by <b>${FOOTER_NAME}</b></span><span class="dot-sep">·</span><span>© ${new Date().getFullYear()}</span>`;
  document.getElementById('side-user').innerHTML = `<span class="sub">Signed in as</span><b>${esc(st.settings.currentUser)}</b>`;
}

let lastPath = null;
function render() {
  const { path, query } = parseHash();
  const route = ROUTES.find((r) => r.re.test(path));
  const view = document.getElementById('view');
  // keep focus/caret in filter inputs across re-renders
  const act = document.activeElement;
  const keep = act?.dataset?.f ? { f: act.dataset.f, pos: act.selectionStart } : null;
  const scroll = path === lastPath ? window.scrollY : 0;
  if (!route) {
    view.innerHTML = `<div class="empty"><h3>Page not found</h3><a class="btn" href="#/dashboard">Go to dashboard</a></div>`;
    renderNav('');
    return;
  }
  const params = route.re.exec(path).groups || {};
  renderNav(route.nav);
  route.view(view, params, query);
  if (keep) {
    const el = view.querySelector(`[data-f="${keep.f}"]`);
    if (el) {
      el.focus();
      try {
        el.setSelectionRange(keep.pos, keep.pos);
      } catch {}
    }
  }
  window.scrollTo(0, scroll);
  if (path !== lastPath) document.getElementById('sidebar').classList.remove('open');
  lastPath = path;
  document.title = `${({ dashboard: 'Dashboard', customers: 'Customers', board: 'Status board', admin: 'Admin' })[route.nav]} · OnboardingSuite`;
}

function wireGlobal() {
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-new-customer]')) {
      customerForm(null, (c) => (location.hash = `#/customers/${c.id}`));
      return;
    }
    const row = e.target.closest('tr[data-href]');
    if (row && !e.target.closest('a,button,select,input,label')) location.hash = row.dataset.href;
  });
  document.getElementById('menu-btn').addEventListener('click', () => document.getElementById('sidebar').classList.toggle('open'));

  // theme
  const btn = document.getElementById('theme-toggle');
  const applyTheme = (t) => {
    if (t) document.documentElement.dataset.theme = t;
    else delete document.documentElement.dataset.theme;
    const dark = t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    btn.innerHTML = icon(dark ? 'sun' : 'moon');
  };
  let saved = null;
  try {
    saved = localStorage.getItem('onboardingsuite.theme');
  } catch {}
  applyTheme(saved);
  btn.addEventListener('click', () => {
    const cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const next = cur === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem('onboardingsuite.theme', next);
    } catch {}
    applyTheme(next);
  });

  // global search
  const inp = document.getElementById('global-search');
  const sug = document.getElementById('suggest');
  const show = () => {
    const q = inp.value.trim().toLowerCase();
    if (!q) return (sug.hidden = true);
    const hits = store
      .getState()
      .customers.filter((c) => `${c.name} ${c.accountId}`.toLowerCase().includes(q))
      .slice(0, 7);
    sug.innerHTML = hits.length
      ? hits.map((c, i) => `<li><a href="#/customers/${c.id}" class="${i === 0 ? 'hl' : ''}">${esc(c.name)} <span class="sub">${esc(c.accountId || '')} · ${esc(store.phaseById(c.phaseId)?.name || '')}</span></a></li>`).join('')
      : '<li class="sub pad">No matches</li>';
    sug.hidden = false;
  };
  inp.addEventListener('input', show);
  inp.addEventListener('focus', show);
  inp.addEventListener('blur', () => setTimeout(() => (sug.hidden = true), 150));
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const a = sug.querySelector('a');
      if (a) {
        location.hash = a.getAttribute('href');
        inp.value = '';
        sug.hidden = true;
        inp.blur();
      }
    } else if (e.key === 'Escape') {
      inp.value = '';
      sug.hidden = true;
    }
  });
  sug.addEventListener('mousedown', (e) => {
    if (e.target.closest('a')) {
      inp.value = '';
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
      e.preventDefault();
      inp.focus();
    }
  });

  // chart / bar tooltips
  const tip = document.getElementById('tip');
  document.addEventListener('mouseover', (e) => {
    const t = e.target.closest('[data-tip]');
    if (!t) return (tip.hidden = true);
    tip.textContent = t.dataset.tip;
    tip.hidden = false;
  });
  document.addEventListener('mousemove', (e) => {
    if (tip.hidden) return;
    const x = Math.min(e.clientX + 14, window.innerWidth - tip.offsetWidth - 8);
    tip.style.transform = `translate(${x}px, ${e.clientY + 16}px)`;
  });
}

function start() {
  store.load();
  if (store.lastStorageError()) toast('Browser storage is unavailable — changes will not be saved', 'warning');
  shell();
  wireGlobal();
  store.subscribe(() => {
    render();
    if (store.lastStorageError()) toast('Could not save to browser storage', 'warning');
  });
  window.addEventListener('hashchange', () => {
    closeModal();
    render();
  });
  render();
}

start();
