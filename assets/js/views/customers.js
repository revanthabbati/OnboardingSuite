import * as store from '../store.js';
import { allMetrics, HEALTH } from '../metrics.js';
import { esc, fmtDate, fmtDays, relTime, download, toCSV, quarterOf } from '../utils.js';
import { icon, phaseBadge, healthBadge, avatar, progressBar, priorityBadge, emptyState, toast } from '../ui.js';
import { changePhaseDialog } from '../actions.js';
import { fmtMoney } from './dashboard.js';

const SORTS = {
  name: (a, b) => a.c.name.localeCompare(b.c.name),
  received: (a, b) => new Date(a.c.receivedAt) - new Date(b.c.receivedAt),
  target: (a, b) => a.m.pct - b.m.pct,
  inPhase: (a, b) => a.m.currentDays - b.m.currentDays,
  arr: (a, b) => (a.c.arr || 0) - (b.c.arr || 0),
  phase: (a, b) => store.getState().phases.indexOf(a.m.phase) - store.getState().phases.indexOf(b.m.phase),
  owner: (a, b) => (a.c.csm || '~').localeCompare(b.c.csm || '~') || (a.c.cse || '~').localeCompare(b.c.cse || '~'),
};
const SORT_LABELS = { target: 'Target used', name: 'Customer name', phase: 'Phase', inPhase: 'Days in phase', received: 'Date received', arr: 'ARR', owner: 'CSM / CSE' };
const FILTER_KEYS = ['q', 'phase', 'category', 'health', 'csm', 'cse', 'quarter', 'status'];
const VIEW_KEY = 'onboardingsuite.customersView';

function readFilters(query) {
  return {
    q: query.get('q') || '',
    phase: query.get('phase') || '',
    category: query.get('category') || '',
    health: query.get('health') || '',
    csm: query.get('csm') || '',
    cse: query.get('cse') || '',
    quarter: query.get('quarter') || '',
    status: query.get('status') || 'all',
    sort: query.get('sort') || 'target',
    dir: query.get('dir') || 'desc',
  };
}
const hasFilters = (f) => FILTER_KEYS.some((k) => (k === 'status' ? f.status !== 'all' : f[k]));

function applyFilters(st, M, f) {
  const q = f.q.toLowerCase();
  return st.customers
    .map((c) => ({ c, m: M.get(c.id) }))
    .filter(({ c, m }) => {
      if (q && ![c.name, c.accountId, c.csm, c.cse, c.salesRep, c.contactName, c.region, c.plan].join(' ').toLowerCase().includes(q)) return false;
      if (f.phase && c.phaseId !== f.phase) return false;
      if (f.category && m.phase?.category !== f.category) return false;
      if (f.csm && (f.csm === '-' ? c.csm : c.csm !== f.csm)) return false;
      if (f.cse && (f.cse === '-' ? c.cse : c.cse !== f.cse)) return false;
      if (f.quarter && quarterOf(c.receivedAt).key !== f.quarter) return false;
      if (f.status === 'open' && !m.isOpen) return false;
      if (f.status === 'closed' && m.isOpen) return false;
      if (f.health === 'attention') {
        if (!m.isOpen || !(['overdue', 'at-risk'].includes(m.health) || m.stalled)) return false;
      } else if (f.health === 'live') {
        if (!['live', 'live-late'].includes(m.health)) return false;
      } else if (f.health && m.health !== f.health) return false;
      return true;
    });
}

function peopleOptions(list, customers, key) {
  const names = [...new Set([...list, ...customers.map((c) => c[key]).filter(Boolean)])];
  return [...names.map((n) => ({ value: n, label: n })), { value: '-', label: 'Unassigned' }];
}

function filterBar(st, f, view) {
  const sel = (name, label, list, val) =>
    `<select class="select-sm" data-f="${name}" aria-label="${label}"><option value="">${label}</option>${list
      .map((o) => `<option value="${esc(o.value)}" ${o.value === val ? 'selected' : ''}>${esc(o.label)}</option>`)
      .join('')}</select>`;
  const quarters = [...new Map(st.customers.map((c) => quarterOf(c.receivedAt)).sort((a, b) => b.start - a.start).map((q) => [q.key, q])).values()];
  return `
    <div class="filters">
      <div class="search">${icon('search', 14)}<input type="search" data-f="q" placeholder="Search customer, account, CSM, CSE…" value="${esc(f.q)}" aria-label="Search"></div>
      ${view === 'list' ? sel('phase', 'All phases', st.phases.map((p) => ({ value: p.id, label: p.name })), f.phase) : ''}
      ${sel('health', 'Any health', [{ value: 'attention', label: 'Needs attention' }, ...Object.entries(HEALTH).map(([k, v]) => ({ value: k, label: v.label }))], f.health)}
      ${sel('csm', 'All CSMs', peopleOptions(st.settings.csms, st.customers, 'csm'), f.csm)}
      ${sel('cse', 'All CSEs', peopleOptions(st.settings.cses, st.customers, 'cse'), f.cse)}
      ${sel('quarter', 'Any quarter', quarters.map((q) => ({ value: q.key, label: `Received ${q.label}` })), f.quarter)}
      ${
        view === 'list'
          ? `<div class="seg" role="group" aria-label="Status">${['all', 'open', 'closed']
              .map((s) => `<button class="${f.status === s ? 'on' : ''}" data-status="${s}" aria-pressed="${f.status === s}">${s[0].toUpperCase() + s.slice(1)}</button>`)
              .join('')}</div>`
          : ''
      }
      ${hasFilters(f) ? `<button class="btn ghost sm" data-clear>Clear filters</button>` : ''}
    </div>`;
}

function wireFilters(el, base) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const go = () => {
    const s = params.toString();
    history.replaceState(null, '', `${base}${s ? '?' + s : ''}`);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  };
  el.querySelectorAll('[data-f]').forEach((inp) => {
    const ev = inp.tagName === 'INPUT' ? 'input' : 'change';
    let t;
    inp.addEventListener(ev, () => {
      clearTimeout(t);
      t = setTimeout(() => {
        inp.value ? params.set(inp.dataset.f, inp.value) : params.delete(inp.dataset.f);
        go();
      }, ev === 'input' ? 250 : 0);
    });
  });
  el.querySelectorAll('[data-status]').forEach((b) =>
    b.addEventListener('click', () => {
      b.dataset.status === 'all' ? params.delete('status') : params.set('status', b.dataset.status);
      go();
    }),
  );
  el.querySelector('[data-clear]')?.addEventListener('click', () => {
    FILTER_KEYS.forEach((k) => params.delete(k));
    go();
  });
  el.querySelectorAll('[data-sort]').forEach((th) => {
    const sortBy = () => {
      const k = th.dataset.sort;
      params.set('dir', params.get('sort') === k && params.get('dir') !== 'asc' ? 'asc' : 'desc');
      params.set('sort', k);
      go();
    };
    th.addEventListener('click', sortBy);
    th.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), sortBy()));
  });
  el.querySelector('[data-sort-select]')?.addEventListener('change', (e) => {
    const [k, dir] = e.target.value.split(':');
    params.set('sort', k);
    params.set('dir', dir);
    go();
  });
}

function getView() {
  try {
    return localStorage.getItem(VIEW_KEY) === 'grid' ? 'grid' : 'table';
  } catch {
    return 'table';
  }
}

const owners = (c, size = 20) =>
  `<span class="owners">${c.csm ? avatar(c.csm, size, `CSM: ${c.csm}`) : ''}${c.cse ? avatar(c.cse, size, `CSE: ${c.cse}`) : ''}</span>`;
const ownerText = (c) =>
  `<div class="owner-line"><span class="role">CSM</span>${esc(c.csm || 'Unassigned')}</div><div class="owner-line"><span class="role">CSE</span>${esc(c.cse || 'Unassigned')}</div>`;

function targetCell(m) {
  if (m.goLiveAt) return `<span class="text-good">${fmtDate(m.goLiveAt)}</span><div class="sub">went live</div>`;
  if (!m.isOpen) return '—';
  return `${fmtDate(m.targetDate)}<div class="sub">${m.daysLeft >= 0 ? Math.round(m.daysLeft) + 'd left' : Math.round(-m.daysLeft) + 'd over'}</div>`;
}

function tableView(rows, f) {
  const th = (k, label) =>
    `<th class="sortable ${f.sort === k ? 'sorted ' + f.dir : ''}" data-sort="${k}" tabindex="0" aria-sort="${f.sort === k ? (f.dir === 'asc' ? 'ascending' : 'descending') : 'none'}">${label}${f.sort === k ? icon(f.dir === 'asc' ? 'up' : 'down', 12) : ''}</th>`;
  return `<div class="card flush table-wrap"><table class="table">
      <thead><tr>${th('name', 'Customer')}${th('owner', 'CSM / CSE')}${th('phase', 'Current phase')}${th('inPhase', 'In phase')}${th('received', 'Received')}<th>Target go-live</th>${th('target', 'Target used')}<th>Health</th>${th('arr', 'ARR')}<th></th></tr></thead>
      <tbody>${rows
        .map(({ c, m }) => {
          const tone = HEALTH[m.health].tone;
          return `<tr data-href="#/customers/${c.id}">
            <td><a class="strong" href="#/customers/${c.id}">${esc(c.name)}</a><div class="sub">${esc(c.accountId || '')}${c.plan ? ' · ' + esc(c.plan) : ''}</div></td>
            <td class="nowrap"><div class="owner-text">${ownerText(c)}</div></td>
            <td>${phaseBadge(m.phase)}${m.stalled && m.isOpen ? `<div class="sub text-warn">${icon('clock', 11)} stalled</div>` : ''}</td>
            <td class="nowrap ${m.phaseOverdue ? 'text-warn' : ''}">${m.isOpen ? fmtDays(m.currentDays) : '—'}</td>
            <td class="nowrap">${fmtDate(c.receivedAt)}<div class="sub">${quarterOf(c.receivedAt).label} · ${relTime(c.receivedAt)}</div></td>
            <td class="nowrap">${targetCell(m)}</td>
            <td style="min-width:130px">${progressBar(m.pct, tone)}<span class="sub">${Math.round(m.active)} / ${m.target}d${m.paused >= 0.5 ? ` · ${Math.round(m.paused)}d paused` : ''}</span></td>
            <td>${healthBadge(m.health)}</td>
            <td>${fmtMoney(c.arr)}</td>
            <td class="row-actions">${m.isOpen ? `<button class="btn sm" data-move="${c.id}" title="Update phase">${icon('arrowRight', 13)}Move</button>` : ''}</td>
          </tr>`;
        })
        .join('')}</tbody></table></div>`;
}

function gridView(rows) {
  return `<div class="cgrid">${rows
    .map(({ c, m }) => {
      const tone = HEALTH[m.health].tone;
      return `<article class="ccard" data-href="#/customers/${c.id}" tabindex="0" aria-label="${esc(c.name)}">
        <div class="ccard-top">
          <div class="ccard-title"><a class="strong" href="#/customers/${c.id}">${esc(c.name)}</a><div class="sub">${[c.accountId, c.plan, c.region].filter(Boolean).map(esc).join(' · ')}</div></div>
          ${priorityBadge(c.priority)}
        </div>
        <div class="ccard-status">${phaseBadge(m.phase)}${healthBadge(m.health)}</div>
        <div class="ccard-progress">${progressBar(m.pct, tone)}<div class="ccard-progress-meta"><span class="sub">${Math.round(m.active)} / ${m.target} target days</span><span class="sub ${m.phaseOverdue ? 'text-warn' : ''}">${m.isOpen ? fmtDays(m.currentDays) + ' in phase' : ''}</span></div></div>
        <dl class="ccard-facts">
          <div><dt>Received</dt><dd>${fmtDate(c.receivedAt)}</dd></div>
          <div><dt>${m.goLiveAt ? 'Went live' : 'Target go-live'}</dt><dd>${m.goLiveAt ? `<span class="text-good">${fmtDate(m.goLiveAt)}</span>` : m.isOpen ? fmtDate(m.targetDate) : '—'}</dd></div>
          <div><dt>ARR</dt><dd>${fmtMoney(c.arr)}</dd></div>
        </dl>
        <div class="ccard-foot">
          <div class="cell-main">${owners(c, 24)}<div class="owner-text">${ownerText(c)}</div></div>
          ${m.isOpen ? `<button class="btn sm" data-move="${c.id}" title="Update phase">${icon('arrowRight', 13)}Move</button>` : ''}
        </div>
      </article>`;
    })
    .join('')}</div>`;
}

export function renderCustomers(el, params, query) {
  const st = store.getState();
  const M = allMetrics(st);
  const f = readFilters(query);
  const view = getView();
  const rows = applyFilters(st, M, f);
  const cmp = SORTS[f.sort] || SORTS.target;
  rows.sort((a, b) => (f.dir === 'asc' ? cmp(a, b) : -cmp(a, b)));
  const catLabel = f.category ? store.CATEGORIES[f.category]?.label : '';
  const sortSelect = `<select class="select-sm" data-sort-select aria-label="Sort cards">${Object.entries(SORT_LABELS)
    .flatMap(([k, l]) => [
      [`${k}:desc`, `${l} ↓`],
      [`${k}:asc`, `${l} ↑`],
    ])
    .map(([v, l]) => `<option value="${v}" ${v === `${f.sort}:${f.dir}` ? 'selected' : ''}>Sort: ${l}</option>`)
    .join('')}</select>`;

  el.innerHTML = `
    <div class="page-head">
      <div><h1>Customers</h1><p class="muted-text">${rows.length} of ${st.customers.length} onboardings${catLabel ? ` · ${esc(catLabel)}` : ''}</p></div>
      <div class="head-actions">
        <div class="seg" role="group" aria-label="Layout">
          <button data-view="table" class="${view === 'table' ? 'on' : ''}" aria-pressed="${view === 'table'}" title="Table view">${icon('list', 14)} Table</button>
          <button data-view="grid" class="${view === 'grid' ? 'on' : ''}" aria-pressed="${view === 'grid'}" title="Grid view">${icon('dashboard', 14)} Grid</button>
        </div>
        <button class="btn" data-export>${icon('download')}Export CSV</button>
        <button class="btn primary" data-new-customer>${icon('plus')}New onboarding</button>
      </div>
    </div>
    ${filterBar(st, f, 'list')}
    ${view === 'grid' && rows.length ? `<div class="grid-tools">${sortSelect}</div>` : ''}
    ${rows.length ? (view === 'grid' ? gridView(rows) : tableView(rows, f)) : emptyState('No customers match', 'Try clearing filters or add a new onboarding.')}`;

  wireFilters(el, '#/customers');
  el.querySelectorAll('[data-view]').forEach((b) =>
    b.addEventListener('click', () => {
      try {
        localStorage.setItem(VIEW_KEY, b.dataset.view);
      } catch {}
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    }),
  );
  el.querySelectorAll('.ccard').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (!e.target.closest('a,button')) location.hash = card.dataset.href;
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target === card) location.hash = card.dataset.href;
    });
  });
  el.querySelectorAll('[data-move]').forEach((b) =>
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      changePhaseDialog(b.dataset.move);
    }),
  );
  el.querySelector('[data-export]').addEventListener('click', () => {
    const header = ['Customer', 'Account ID', 'Plan', 'Region', 'Priority', 'CSM', 'CSE', 'Sales rep', 'Contact', 'Contact email', 'Current phase', 'Days in phase', 'Request received', 'Quarter received', 'Target days', 'Active days', 'Paused days', 'Target go-live', 'Go-live date', 'Health', 'ARR', 'Zendesk tickets'];
    const data = rows.map(({ c, m }) => [
      c.name, c.accountId, c.plan, c.region, c.priority, c.csm, c.cse, c.salesRep, c.contactName, c.contactEmail,
      m.phase?.name, m.currentDays.toFixed(1), fmtDate(c.receivedAt), quarterOf(c.receivedAt).label, m.target, m.active.toFixed(1), m.paused.toFixed(1),
      fmtDate(m.targetDate), m.goLiveAt ? fmtDate(m.goLiveAt) : '', HEALTH[m.health].label, c.arr || 0,
      c.tickets.map((t) => t.number).filter(Boolean).join(' '),
    ]);
    download(`onboardings-${new Date().toISOString().slice(0, 10)}.csv`, toCSV([header, ...data]), 'text/csv');
    toast(`Exported ${rows.length} rows`);
  });
}


export function renderBoard(el, params, query) {
  const st = store.getState();
  const M = allMetrics(st);
  const f = readFilters(query);
  const showClosed = query.get('closed') === '1';
  const rows = applyFilters(st, M, { ...f, phase: '' });
  const cols = st.phases.filter((p) => showClosed || p.category === 'active' || p.category === 'waiting');

  el.innerHTML = `
    <div class="page-head">
      <div><h1>Status board</h1><p class="muted-text">Drag a card to another column to change its phase.</p></div>
      <div class="head-actions">
        <label class="switch"><input type="checkbox" data-closed ${showClosed ? 'checked' : ''}><span></span>Show live & closed</label>
        <button class="btn primary" data-new-customer>${icon('plus')}New onboarding</button>
      </div>
    </div>
    ${filterBar(st, f, 'board')}
    <div class="board">
      ${cols
        .map((p) => {
          const items = rows.filter(({ c }) => c.phaseId === p.id).sort((a, b) => b.m.pct - a.m.pct);
          return `<section class="lane ${p.category}" data-phase="${p.id}">
            <header><span class="dot" style="background:${esc(p.color)}"></span><h3>${esc(p.name)}</h3><span class="count">${items.length}</span>
            ${p.pauseSla ? `<span class="tag" title="SLA clock paused in this phase">${icon('pause', 10)}</span>` : ''}</header>
            ${p.targetDays ? `<div class="lane-sub">Target ${p.targetDays}d in phase</div>` : '<div class="lane-sub">&nbsp;</div>'}
            <div class="lane-body">
              ${items
                .map(({ c, m }) => {
                  const tone = HEALTH[m.health].tone;
                  return `<article class="kcard" draggable="${m.isOpen || showClosed}" data-id="${c.id}" tabindex="0">
                    <div class="kcard-top"><a href="#/customers/${c.id}" class="strong">${esc(c.name)}</a>${priorityBadge(c.priority)}</div>
                    <div class="sub">${esc(c.plan || '')}${c.region ? ' · ' + esc(c.region) : ''}</div>
                    ${progressBar(m.pct, tone)}
                    <div class="kcard-foot">${owners(c, 20)}<span class="sub ${m.phaseOverdue ? 'text-warn' : ''}">${m.isOpen ? fmtDays(m.currentDays) + ' here' : fmtDate(m.goLiveAt || c.closedAt)}</span>${healthBadge(m.health)}</div>
                  </article>`;
                })
                .join('') || '<div class="lane-empty">No customers</div>'}
            </div>
          </section>`;
        })
        .join('')}
    </div>`;

  wireFilters(el, '#/board');
  el.querySelector('[data-closed]').addEventListener('change', (e) => {
    const p = new URLSearchParams(location.hash.split('?')[1] || '');
    e.target.checked ? p.set('closed', '1') : p.delete('closed');
    location.hash = `#/board${p.toString() ? '?' + p : ''}`;
  });

  // drag & drop between lanes
  let dragId = null;
  el.querySelectorAll('.kcard').forEach((card) => {
    card.addEventListener('dragstart', (e) => {
      dragId = card.dataset.id;
      card.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', dragId);
    });
    card.addEventListener('dragend', () => card.classList.remove('dragging'));
    card.addEventListener('click', (e) => {
      if (e.target.closest('a')) return;
      location.hash = `#/customers/${card.dataset.id}`;
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') location.hash = `#/customers/${card.dataset.id}`;
    });
  });
  el.querySelectorAll('.lane').forEach((lane) => {
    lane.addEventListener('dragover', (e) => {
      e.preventDefault();
      lane.classList.add('over');
    });
    lane.addEventListener('dragleave', () => lane.classList.remove('over'));
    lane.addEventListener('drop', (e) => {
      e.preventDefault();
      lane.classList.remove('over');
      const id = e.dataTransfer.getData('text/plain') || dragId;
      const c = store.customerById(id);
      if (c && c.phaseId !== lane.dataset.phase) changePhaseDialog(id, lane.dataset.phase);
    });
  });
}
