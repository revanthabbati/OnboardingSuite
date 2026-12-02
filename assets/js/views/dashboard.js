import * as store from '../store.js';
import { allMetrics, phaseDurations, median, HEALTH, phaseName } from '../metrics.js';
import { esc, fmtDays, relTime, DAY, quarterOf } from '../utils.js';
import { icon, phaseBadge, healthBadge, avatar, progressBar, emptyState, modal, toast } from '../ui.js';

// ---------------------------------------------------------------------------
// Catalog of KPI cards. Each compute() gets the filtered context.
// ---------------------------------------------------------------------------
const KPIS = {
  total: { label: 'Total onboardings', compute: (x) => ({ value: x.customers.length, sub: 'in current view', href: '#/customers' }) },
  open: { label: 'In onboarding', compute: (x) => ({ value: x.open.length, sub: `${fmtMoney(x.open.reduce((a, c) => a + (Number(c.arr) || 0), 0))} ARR in flight`, href: '#/customers?status=open' }) },
  onTrack: { label: 'On track', compute: (x) => ({ value: x.count('on-track'), sub: `${pctOf(x.count('on-track'), x.open.length)} of open`, tone: 'good', href: '#/customers?health=on-track' }) },
  atRisk: { label: 'At risk', compute: (x) => ({ value: x.count('at-risk'), sub: `≥ ${x.st.settings.atRiskPct}% of target used`, tone: 'warning', href: '#/customers?health=at-risk' }) },
  overdue: { label: 'Overdue', compute: (x) => ({ value: x.count('overdue'), sub: 'past target days', tone: 'critical', href: '#/customers?health=overdue' }) },
  blocked: { label: 'Blocked / paused', compute: (x) => ({ value: x.blocked.length, sub: 'waiting on sales or customer', tone: 'neutral', href: '#/customers?category=waiting' }) },
  live30: { label: 'Live (30 days)', compute: (x) => ({ value: x.live.filter((c) => x.m(c).goLiveAt >= Date.now() - 30 * DAY).length, sub: `${x.live.length} live in total`, tone: 'good', href: '#/customers?health=live' }) },
  completed: { label: 'Successfully completed', compute: (x) => ({ value: x.live.length, sub: `${pctOf(x.live.length, x.customers.length)} of total`, tone: 'good', href: '#/customers?health=live' }) },
  failed: { label: 'Failed to launch', compute: (x) => ({ value: x.count('failed'), sub: `${pctOf(x.count('failed'), x.customers.length)} of total`, tone: 'critical', href: '#/customers?health=failed' }) },
  medianLive: { label: 'Median time to live', compute: (x) => ({ value: x.liveDays.length ? fmtDays(median(x.liveDays)) : '—', sub: 'active days, pauses excluded' }) },
  avgLive: { label: 'Avg days to go-live', compute: (x) => ({ value: x.liveDays.length ? fmtDays(x.liveDays.reduce((a, b) => a + b, 0) / x.liveDays.length) : '—', sub: 'active days, completed accounts' }) },
  avgOpenAge: { label: 'Avg active age', compute: (x) => ({ value: x.open.length ? fmtDays(x.open.reduce((a, c) => a + x.m(c).active, 0) / x.open.length) : '—', sub: 'active days, in-progress accounts' }) },
  onTime: {
    label: 'On-time go-live',
    compute: (x) => {
      const r = x.live.length ? Math.round((x.count('live') / x.live.length) * 100) : null;
      return { value: r == null ? '—' : r + '%', sub: `${x.count('live-late')} went live late`, tone: r != null && r < 70 ? 'warning' : '' };
    },
  },
  arr: { label: 'ARR in onboarding', compute: (x) => ({ value: fmtMoney(x.open.reduce((a, c) => a + (Number(c.arr) || 0), 0)), sub: `${fmtMoney(x.live.reduce((a, c) => a + (Number(c.arr) || 0), 0))} already live` }) },
};

// ---------------------------------------------------------------------------
// Catalog of widgets. size = default column span (1–3).
// ---------------------------------------------------------------------------
const WIDGETS = {
  attention: { title: 'Needs attention', size: 2, render: wAttention, link: ['#/customers?health=attention', 'View all'] },
  statusDonut: { title: 'Status distribution', size: 1, render: wStatusDonut },
  byPhase: { title: 'Open onboardings by phase', size: 1, render: wByPhase },
  loadCse: { title: 'Active load by CSE', size: 1, render: (x) => wLoad(x, 'cse', 'CSE') },
  loadCsm: { title: 'Active load by CSM', size: 1, render: (x) => wLoad(x, 'csm', 'CSM') },
  byQuarter: { title: 'Customers by quarter', sub: 'requests received', size: 1, render: wByQuarter },
  goLivesQuarter: { title: 'Go-lives by quarter', size: 1, render: wGoLivesQuarter },
  goLives: { title: 'Go-lives per month', sub: 'last 6 months', size: 1, render: (x) => wMonthly(x, 'live') },
  newRequests: { title: 'New requests per month', sub: 'last 6 months', size: 1, render: (x) => wMonthly(x, 'new') },
  aging: { title: 'Open onboarding age', sub: 'active days', size: 1, render: wAging },
  phaseDurations: { title: 'Average time in phase vs target', sub: 'bar = average · tick = phase target', size: 2, render: wPhaseDurations },
  activity: { title: 'Recent activity', size: 1, render: wActivity },
};

export const SIZE_LABELS = { 1: 'Small', 2: 'Wide', 3: 'Full width' };

// ---------------------------------------------------------------------------
export function renderDashboard(el, params, query) {
  const st = store.getState();
  const M = allMetrics(st);
  const csm = query.get('csm') || '';
  const cse = query.get('cse') || '';
  const customers = st.customers.filter((c) => (!csm || c.csm === csm) && (!cse || c.cse === cse));
  const m = (c) => M.get(c.id);
  const open = customers.filter((c) => m(c).isOpen);
  const live = customers.filter((c) => ['live', 'live-late'].includes(m(c).health));
  const x = {
    st, M, m, customers, open, live,
    count: (h) => customers.filter((c) => m(c).health === h).length,
    liveDays: live.map((c) => m(c).active),
    blocked: open.filter((c) => m(c).phase?.category === 'waiting'),
  };
  const layout = st.settings.dashboard;
  const kpis = layout.kpis.filter((id) => KPIS[id]);
  const widgets = layout.widgets.filter((w) => WIDGETS[w.id]);
  const people = (list, key) => [...new Set([...list, ...st.customers.map((c) => c[key]).filter(Boolean)])];
  const sel = (key, label, list, val) =>
    `<select class="select-sm" data-dash="${key}" aria-label="Filter by ${label}"><option value="">All ${label}s</option>${list
      .map((n) => `<option ${n === val ? 'selected' : ''}>${esc(n)}</option>`)
      .join('')}</select>`;

  el.innerHTML = `
    <div class="page-head">
      <div><h1>Onboarding overview</h1><p class="muted-text">${customers.length} onboardings · target ${st.settings.targetDays} days to go-live · at-risk from ${st.settings.atRiskPct}% of target</p></div>
      <div class="head-actions">
        ${sel('csm', 'CSM', people(st.settings.csms, 'csm'), csm)}
        ${sel('cse', 'CSE', people(st.settings.cses, 'cse'), cse)}
        <button class="btn" data-customize>${icon('settings', 14)}Customize</button>
        <button class="btn primary" data-new-customer>${icon('plus')}New onboarding</button>
      </div>
    </div>
    ${
      !st.customers.length
        ? emptyState('No onboardings yet', 'Add your first customer or load demo data from Admin → Data.', `<button class="btn primary" data-new-customer>${icon('plus')}New onboarding</button>`)
        : `
    ${kpis.length ? `<section class="kpis">${kpis.map((id) => kpiCard(KPIS[id].label, KPIS[id].compute(x))).join('')}</section>` : ''}
    ${
      widgets.length
        ? `<section class="grid-dash">${widgets
            .map((w) => {
              const def = WIDGETS[w.id];
              return `<div class="card size-${w.size || def.size}" data-widget="${w.id}">
                <div class="card-head"><h2>${esc(def.title)}</h2>${def.link ? `<a class="link" href="${def.link[0]}">${def.link[1]}</a>` : def.sub ? `<span class="sub">${esc(def.sub)}</span>` : ''}</div>
                ${def.render(x)}
              </div>`;
            })
            .join('')}</section>`
        : ''
    }
    ${!kpis.length && !widgets.length ? emptyState('Your dashboard is empty', 'Use Customize to add KPI cards and widgets.', `<button class="btn primary" data-customize>${icon('settings', 14)}Customize</button>`) : ''}`
    }`;

  el.querySelectorAll('[data-dash]').forEach((s) =>
    s.addEventListener('change', () => {
      const p = new URLSearchParams(location.hash.split('?')[1] || '');
      s.value ? p.set(s.dataset.dash, s.value) : p.delete(s.dataset.dash);
      location.hash = `#/dashboard${p.toString() ? '?' + p : ''}`;
    }),
  );
  el.querySelectorAll('[data-customize]').forEach((b) => b.addEventListener('click', customizeDialog));
}

// ---------------------------------------------------------------------------
// Customize dialog: show/hide, reorder and resize.
// ---------------------------------------------------------------------------
function customizeDialog() {
  const layout = store.getState().settings.dashboard;
  const kpiOrder = [...layout.kpis.filter((id) => KPIS[id]), ...Object.keys(KPIS).filter((id) => !layout.kpis.includes(id))];
  const shownW = layout.widgets.filter((w) => WIDGETS[w.id]);
  const wOrder = [...shownW, ...Object.keys(WIDGETS).filter((id) => !shownW.some((w) => w.id === id)).map((id) => ({ id, size: WIDGETS[id].size, hidden: true }))];

  const row = (kind, id, label, on, extra = '') => `
    <li class="cz-row" data-kind="${kind}" data-id="${id}">
      <label class="cz-check"><input type="checkbox" ${on ? 'checked' : ''} aria-label="Show ${esc(label)}"><span>${esc(label)}</span></label>
      ${extra}
      <span class="cz-move">
        <button type="button" class="icon-btn" data-dir="-1" aria-label="Move ${esc(label)} up">${icon('up', 14)}</button>
        <button type="button" class="icon-btn" data-dir="1" aria-label="Move ${esc(label)} down">${icon('down', 14)}</button>
      </span>
    </li>`;
  const sizeSel = (w) =>
    `<select class="select-sm" aria-label="Width of ${esc(WIDGETS[w.id].title)}">${[1, 2, 3]
      .map((n) => `<option value="${n}" ${Number(w.size || WIDGETS[w.id].size) === n ? 'selected' : ''}>${SIZE_LABELS[n]}</option>`)
      .join('')}</select>`;

  const root = modal({
    title: 'Customize dashboard',
    wide: true,
    submitLabel: 'Save layout',
    body: `
      <p class="muted-text cz-intro">Tick what to show, use the arrows to set the order, and pick a width for each widget. Layout is saved in this browser and included in backups.</p>
      <div class="cz-cols">
        <section><h3>KPI cards</h3><ul class="cz-list" data-list="kpi">${kpiOrder.map((id) => row('kpi', id, KPIS[id].label, layout.kpis.includes(id))).join('')}</ul></section>
        <section><h3>Widgets</h3><ul class="cz-list" data-list="widget">${wOrder.map((w) => row('widget', w.id, WIDGETS[w.id].title, !w.hidden, sizeSel(w))).join('')}</ul></section>
      </div>
      <button type="button" class="btn ghost sm" data-reset>Reset to default layout</button>`,
    onSubmit: (d, form) => {
      const read = (kind) => [...form.querySelectorAll(`.cz-list[data-list="${kind}"] .cz-row`)].filter((r) => r.querySelector('input[type=checkbox]').checked);
      store.saveDashboard({
        kpis: read('kpi').map((r) => r.dataset.id),
        widgets: read('widget').map((r) => ({ id: r.dataset.id, size: Number(r.querySelector('select').value) })),
      });
      toast('Dashboard layout saved');
    },
  });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-dir]');
    if (!b) return;
    const li = b.closest('.cz-row');
    const sib = b.dataset.dir === '-1' ? li.previousElementSibling : li.nextElementSibling;
    if (!sib) return;
    b.dataset.dir === '-1' ? li.parentNode.insertBefore(li, sib) : li.parentNode.insertBefore(sib, li);
    b.focus();
  });
  root.querySelector('[data-reset]').addEventListener('click', () => {
    store.saveDashboard(store.defaultDashboard());
    toast('Dashboard reset to default');
    customizeDialog();
  });
}

// ---------------------------------------------------------------------------
// Widget renderers
// ---------------------------------------------------------------------------
function wAttention(x) {
  const rows = x.open
    .filter((c) => ['overdue', 'at-risk'].includes(x.m(c).health) || x.m(c).stalled)
    .sort((a, b) => x.m(b).pct - x.m(a).pct)
    .slice(0, 8);
  if (!rows.length) return `<p class="muted-text pad">Nothing needs attention. Every open onboarding is on track.</p>`;
  return `<div class="table-wrap bleed"><table class="table compact"><thead><tr><th>Customer</th><th>CSM / CSE</th><th>Phase</th><th>In phase</th><th>Target used</th><th>Health</th></tr></thead><tbody>
    ${rows
      .map((c) => {
        const m = x.m(c);
        return `<tr data-href="#/customers/${c.id}">
          <td><a href="#/customers/${c.id}" class="strong">${esc(c.name)}</a><div class="sub">${esc(c.plan || '')}</div></td>
          <td class="nowrap"><div class="sub">${esc(c.csm || '—')}</div><div class="sub">${esc(c.cse || '—')}</div></td>
          <td>${phaseBadge(m.phase)}</td>
          <td class="nowrap ${m.stalled || m.phaseOverdue ? 'text-warn' : ''}">${fmtDays(m.currentDays)}${m.phaseOverdue ? ` <span class="sub">/ ${m.phase.targetDays}d</span>` : ''}</td>
          <td style="min-width:120px">${progressBar(m.pct, HEALTH[m.health].tone)}<span class="sub">${Math.round(m.active)} / ${m.target}d</span></td>
          <td>${healthBadge(m.health)}</td></tr>`;
      })
      .join('')}</tbody></table></div>`;
}

function wStatusDonut(x) {
  const groups = [
    { key: 'success', label: 'Live', color: 'var(--good)', href: '#/customers?health=live' },
    { key: 'active', label: 'In progress', color: 'var(--accent)', href: '#/customers?category=active' },
    { key: 'waiting', label: 'Blocked / paused', color: 'var(--warning)', href: '#/customers?category=waiting' },
    { key: 'failed', label: 'Failed to launch', color: 'var(--critical)', href: '#/customers?health=failed' },
  ].map((g) => ({ ...g, n: x.customers.filter((c) => (x.m(c).phase?.category || 'active') === g.key).length }));
  const total = x.customers.length || 1;
  const R = 52, C = 2 * Math.PI * R, GAP = groups.filter((g) => g.n).length > 1 ? 2 : 0;
  let off = 0;
  const arcs = groups
    .filter((g) => g.n)
    .map((g) => {
      const len = (g.n / total) * C;
      const seg = `<circle r="${R}" cx="70" cy="70" fill="none" style="stroke:${g.color}" stroke-width="20" stroke-dasharray="${Math.max(0, len - GAP)} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)"><title>${g.label}: ${g.n} (${Math.round((g.n / total) * 100)}%)</title></circle>`;
      off += len;
      return seg;
    })
    .join('');
  return `<div class="donut-wrap">
    <svg class="donut" viewBox="0 0 140 140" role="img" aria-label="Status distribution">${arcs}
      <text x="70" y="68" text-anchor="middle" class="donut-num">${x.customers.length}</text>
      <text x="70" y="86" text-anchor="middle" class="donut-lbl">customers</text>
    </svg>
    <ul class="legend">${groups
      .map((g) => `<li><a href="${g.href}"><span class="swatch" style="background:${g.color}"></span><span class="legend-label">${g.label}</span><span class="legend-val">${g.n}</span><span class="sub">${Math.round((g.n / total) * 100)}%</span></a></li>`)
      .join('')}</ul>
  </div>`;
}

function hbars(items, { href, fill = 'accent' } = {}) {
  const max = Math.max(1, ...items.map((i) => i.n));
  return `<div class="hbars">${items
    .map(
      (i) => `<${href ? `a href="${href(i)}"` : 'div'} class="hbar" data-tip="${esc(i.tip || `${i.label}: ${i.n}`)}">
        <span class="hbar-label">${i.labelHtml || esc(i.label)}</span>
        <span class="hbar-track"><span class="hbar-fill ${i.color ? '' : fill}" style="width:${(i.n / max) * 100}%;${i.color ? `background:${esc(i.color)}` : ''}"></span></span>
        <span class="hbar-val">${i.n}</span></${href ? 'a' : 'div'}>`,
    )
    .join('')}</div>`;
}

function wByPhase(x) {
  const items = x.st.phases
    .filter((p) => p.category === 'active' || p.category === 'waiting')
    .map((p) => ({
      p, label: p.name, color: p.color, n: x.open.filter((c) => c.phaseId === p.id).length,
      labelHtml: `${esc(p.name)}${p.category === 'waiting' ? ` <span class="tag">${icon('pause', 10)}</span>` : ''}`,
    }));
  items.forEach((i) => (i.tip = `${i.label}: ${i.n} customer${i.n === 1 ? '' : 's'}`));
  return hbars(items, { href: (i) => `#/customers?phase=${i.p.id}` });
}

function wLoad(x, key, role) {
  const list = x.st.settings[key === 'cse' ? 'cses' : 'csms'];
  const names = [...new Set([...list, ...x.open.map((c) => c[key]).filter(Boolean)])];
  const items = names.map((n) => {
    const mine = x.open.filter((c) => c[key] === n);
    const risky = mine.filter((c) => ['at-risk', 'overdue'].includes(x.m(c).health)).length;
    return { name: n, label: n, n: mine.length, risky, labelHtml: `${avatar(n, 18)} ${esc(n)}`, tip: `${n}: ${mine.length} open · ${risky} at risk or overdue` };
  });
  const un = x.open.filter((c) => !c[key]).length;
  if (un) items.push({ name: '-', label: 'Unassigned', n: un, tip: `Unassigned ${role}: ${un}` });
  items.sort((a, b) => b.n - a.n);
  if (!items.length) return `<p class="muted-text pad">No ${role}s configured. Add them in Admin → Team & lists.</p>`;
  return hbars(items, { href: (i) => `#/customers?status=open&${key}=${encodeURIComponent(i.name)}` }) + `<p class="sub chart-note">Open onboardings per ${role}. Hover a bar to see how many are at risk.</p>`;
}

function columns(items, label) {
  const max = Math.max(1, ...items.map((i) => i.n));
  return `<div class="cols" role="img" aria-label="${esc(label)}">${items
    .map(
      (i) => `<${i.href ? `a href="${i.href}"` : 'div'} class="col" data-tip="${esc(i.label)}: ${i.n} ${esc(label.toLowerCase())}">
        <span class="col-val">${i.n || ''}</span>
        <span class="col-bar" style="height:${(i.n / max) * 100}%"></span>
        <span class="col-label">${esc(i.label)}</span></${i.href ? 'a' : 'div'}>`,
    )
    .join('')}</div>`;
}

function quarterSeries(x, dateOf) {
  const map = new Map();
  x.customers.forEach((c) => {
    const d = dateOf(c);
    if (!d) return;
    const q = quarterOf(d);
    const e = map.get(q.key) || { ...q, n: 0 };
    e.n++;
    map.set(q.key, e);
  });
  // fill gaps between first and last quarter so empty quarters show as zero
  const sorted = [...map.values()].sort((a, b) => a.start - b.start);
  if (!sorted.length) return [];
  const out = [];
  for (let t = sorted[0].start; t <= sorted[sorted.length - 1].start; ) {
    const q = quarterOf(new Date(t).toISOString());
    out.push(map.get(q.key) || { ...q, n: 0 });
    const d = new Date(t);
    t = new Date(d.getFullYear(), d.getMonth() + 3, 1).getTime();
  }
  return out.slice(-8);
}

function wByQuarter(x) {
  const s = quarterSeries(x, (c) => c.receivedAt).map((q) => ({ ...q, label: q.label.replace(' 20', " '"), href: `#/customers?quarter=${q.key}` }));
  return s.length ? columns(s, 'Customers received') : `<p class="muted-text pad">No data yet.</p>`;
}

function wGoLivesQuarter(x) {
  const s = quarterSeries(x, (c) => x.m(c).goLiveAt && new Date(x.m(c).goLiveAt).toISOString()).map((q) => ({ ...q, label: q.label.replace(' 20', " '") }));
  return s.length ? columns(s, 'Go-lives') : `<p class="muted-text pad">No go-lives yet.</p>`;
}

function wMonthly(x, kind) {
  const now = new Date();
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ start: d.getTime(), end: new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime(), label: d.toLocaleDateString(undefined, { month: 'short' }), n: 0 });
  }
  x.customers.forEach((c) => {
    const t = kind === 'live' ? x.m(c).goLiveAt : new Date(c.receivedAt).getTime();
    months.forEach((mo) => t && t >= mo.start && t < mo.end && mo.n++);
  });
  return columns(months, kind === 'live' ? 'Go-lives' : 'New requests');
}

function wAging(x) {
  const items = [
    ['0–15d', 0, 15],
    ['16–30d', 15, 30],
    ['31–45d', 30, 45],
    ['46–60d', 45, 60],
    ['60d+', 60, Infinity],
  ].map(([label, lo, hi]) => ({ label, n: x.open.filter((c) => (x.m(c).active > lo || lo === 0) && x.m(c).active <= hi).length }));
  return hbars(items);
}

function wPhaseDurations(x) {
  const durs = phaseDurations({ ...x.st, customers: x.customers }, x.M)
    .filter((d) => d.phase.category !== 'success')
    .sort((a, b) => x.st.phases.indexOf(a.phase) - x.st.phases.indexOf(b.phase));
  if (!durs.length) return `<p class="muted-text pad">No data yet.</p>`;
  const maxD = Math.max(1, ...durs.map((d) => Math.max(d.avg, d.phase.targetDays || 0)));
  return `<div class="hbars">${durs
    .map(
      (d) => `<div class="hbar" data-tip="${esc(d.phase.name)}: avg ${d.avg.toFixed(1)}d over ${d.n} visit${d.n === 1 ? '' : 's'}${d.phase.targetDays ? ` · target ${d.phase.targetDays}d · ${d.over} over target` : ''}">
      <span class="hbar-label">${esc(d.phase.name)}</span>
      <span class="hbar-track">
        <span class="hbar-fill ${d.phase.targetDays && d.avg > d.phase.targetDays ? 'warn' : 'accent'}" style="width:${(d.avg / maxD) * 100}%"></span>
        ${d.phase.targetDays ? `<span class="hbar-target" style="left:${(d.phase.targetDays / maxD) * 100}%"></span>` : ''}
      </span>
      <span class="hbar-val">${d.avg.toFixed(1)}d</span></div>`,
    )
    .join('')}</div>`;
}

function wActivity(x) {
  const feed = [];
  x.customers.forEach((c) => {
    c.history.forEach((h) => feed.push({ at: h.at, c, kind: 'phase', h }));
    c.notes.forEach((n) => feed.push({ at: n.at, c, kind: 'note', n }));
    c.tickets.forEach((t) => feed.push({ at: t.createdAt, c, kind: 'ticket', t }));
  });
  feed.sort((a, b) => new Date(b.at) - new Date(a.at));
  return `<ul class="feed">${feed
    .slice(0, 9)
    .map(
      (f) => `<li><span class="feed-ico">${icon(f.kind === 'phase' ? 'arrowRight' : f.kind === 'note' ? 'note' : 'ticket', 12)}</span>
      <div><a href="#/customers/${f.c.id}" class="strong">${esc(f.c.name)}</a>
      ${
        f.kind === 'phase'
          ? f.h.from
            ? ` moved to <b>${esc(phaseName(x.st, f.h.to, f.h.toName))}</b>`
            : ' request received'
          : f.kind === 'note'
          ? ` note: ${esc(f.n.text.slice(0, 60))}${f.n.text.length > 60 ? '…' : ''}`
          : ` Zendesk ticket ${f.t.number ? '#' + esc(f.t.number) : 'logged'}`
      }
      <div class="sub">${relTime(f.at)} · ${esc(f.h?.by || f.n?.by || f.t?.by || '')}</div></div></li>`,
    )
    .join('')}</ul>`;
}

// ---------------------------------------------------------------------------
function kpiCard(label, { value, sub = '', tone = '', href = '' }) {
  return `<a class="kpi ${tone ? `tone-${tone}` : ''}" ${href ? `href="${href}"` : ''}><span class="kpi-label">${esc(label)}</span><span class="kpi-value">${value}</span><span class="kpi-sub">${sub}</span></a>`;
}
function pctOf(a, b) {
  return b ? Math.round((a / b) * 100) + '%' : '0%';
}
export function fmtMoney(n) {
  if (!n) return '$0';
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${n}`;
}
