import { getState } from '../store.js';
import { allMetrics, phaseDurations, median, HEALTH } from '../metrics.js';
import { esc, fmtDate, fmtDays, relTime, DAY } from '../utils.js';
import { icon, phaseBadge, healthBadge, avatar, progressBar, emptyState } from '../ui.js';
import { phaseName } from '../metrics.js';

export function renderDashboard(el, params, query) {
  const st = getState();
  const M = allMetrics(st);
  const csmFilter = query.get('csm') || '';
  const customers = st.customers.filter((c) => !csmFilter || c.csm === csmFilter);
  const mOf = (c) => M.get(c.id);
  const open = customers.filter((c) => mOf(c).isOpen);
  const count = (h) => customers.filter((c) => mOf(c).health === h).length;
  const live = customers.filter((c) => ['live', 'live-late'].includes(mOf(c).health));
  const liveDays = live.map((c) => mOf(c).active);
  const onTimeRate = live.length ? Math.round((count('live') / live.length) * 100) : null;
  const last30 = live.filter((c) => mOf(c).goLiveAt >= Date.now() - 30 * DAY).length;
  const blocked = open.filter((c) => mOf(c).phase?.category === 'waiting');
  const pipelineArr = open.reduce((a, c) => a + (Number(c.arr) || 0), 0);

  const kpi = (label, value, sub, tone = '', href = '') =>
    `<a class="kpi ${tone ? `tone-${tone}` : ''}" ${href ? `href="${href}"` : ''}><span class="kpi-label">${label}</span><span class="kpi-value">${value}</span><span class="kpi-sub">${sub}</span></a>`;

  // ---------- phase distribution (open customers) ----------
  const byPhase = st.phases
    .filter((p) => p.category === 'active' || p.category === 'waiting')
    .map((p) => ({ p, n: open.filter((c) => c.phaseId === p.id).length }));
  const maxN = Math.max(1, ...byPhase.map((x) => x.n));
  const phaseBars = byPhase
    .map(
      ({ p, n }) => `
      <a class="hbar" href="#/customers?phase=${p.id}" data-tip="${esc(p.name)}: ${n} customer${n === 1 ? '' : 's'}">
        <span class="hbar-label">${esc(p.name)}${p.category === 'waiting' ? ` <span class="tag">${icon('pause', 10)}</span>` : ''}</span>
        <span class="hbar-track"><span class="hbar-fill" style="width:${(n / maxN) * 100}%;background:${esc(p.color)}"></span></span>
        <span class="hbar-val">${n}</span>
      </a>`,
    )
    .join('');

  // ---------- go-lives per month (last 6 months) ----------
  const months = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ start: d.getTime(), end: new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime(), label: d.toLocaleDateString(undefined, { month: 'short' }), n: 0, newN: 0 });
  }
  customers.forEach((c) => {
    const g = mOf(c).goLiveAt;
    months.forEach((m) => {
      if (g && g >= m.start && g < m.end) m.n++;
      const r = new Date(c.receivedAt).getTime();
      if (r >= m.start && r < m.end) m.newN++;
    });
  });
  const maxM = Math.max(1, ...months.map((m) => Math.max(m.n, m.newN)));
  const colChart = (key, label) => `
    <div class="cols" role="img" aria-label="${label} per month">
      ${months
        .map(
          (m) => `<div class="col" data-tip="${m.label}: ${m[key]} ${label.toLowerCase()}">
            <span class="col-val">${m[key] || ''}</span>
            <span class="col-bar" style="height:${(m[key] / maxM) * 100}%"></span>
            <span class="col-label">${m.label}</span></div>`,
        )
        .join('')}
    </div>`;

  // ---------- aging buckets for open ----------
  const buckets = [
    ['0–15d', 0, 15],
    ['16–30d', 15, 30],
    ['31–45d', 30, 45],
    ['46–60d', 45, 60],
    ['60d+', 60, Infinity],
  ].map(([label, lo, hi]) => ({ label, n: open.filter((c) => (mOf(c).active > lo || lo === 0) && mOf(c).active <= hi).length }));
  const maxB = Math.max(1, ...buckets.map((b) => b.n));

  // ---------- attention list ----------
  const attention = open
    .filter((c) => ['overdue', 'at-risk'].includes(mOf(c).health) || mOf(c).stalled)
    .sort((a, b) => mOf(b).pct - mOf(a).pct)
    .slice(0, 8);

  // ---------- phase durations ----------
  const durs = phaseDurations({ ...st, customers }, M)
    .filter((d) => d.phase.category !== 'success')
    .sort((a, b) => st.phases.indexOf(a.phase) - st.phases.indexOf(b.phase));
  const maxD = Math.max(1, ...durs.map((d) => Math.max(d.avg, d.phase.targetDays || 0)));

  // ---------- activity feed ----------
  const feed = [];
  customers.forEach((c) => {
    c.history.forEach((h) => feed.push({ at: h.at, c, kind: 'phase', h }));
    c.notes.forEach((n) => feed.push({ at: n.at, c, kind: 'note', n }));
    c.tickets.forEach((t) => feed.push({ at: t.createdAt, c, kind: 'ticket', t }));
  });
  feed.sort((a, b) => new Date(b.at) - new Date(a.at));

  const csmOpts = st.settings.csms.map((n) => `<option ${n === csmFilter ? 'selected' : ''}>${esc(n)}</option>`).join('');

  el.innerHTML = `
    <div class="page-head">
      <div><h1>Onboarding overview</h1><p class="muted-text">${customers.length} onboardings · target ${st.settings.targetDays} days to go-live · at-risk from ${st.settings.atRiskPct}% of target</p></div>
      <div class="head-actions">
        <select class="select-sm" id="dash-csm" aria-label="Filter by CSM"><option value="">All CSMs</option>${csmOpts}</select>
        <button class="btn primary" data-new-customer>${icon('plus')}New onboarding</button>
      </div>
    </div>

    ${
      !st.customers.length
        ? emptyState('No onboardings yet', 'Add your first customer or load demo data from Admin → Data.', `<button class="btn primary" data-new-customer>${icon('plus')}New onboarding</button>`)
        : `
    <section class="kpis">
      ${kpi('In onboarding', open.length, `${fmtMoney(pipelineArr)} ARR in flight`, '', '#/customers?status=open')}
      ${kpi('On track', count('on-track'), pctOf(count('on-track'), open.length) + ' of open', 'good', '#/customers?health=on-track')}
      ${kpi('At risk', count('at-risk'), `≥ ${st.settings.atRiskPct}% of target used`, 'warning', '#/customers?health=at-risk')}
      ${kpi('Overdue', count('overdue'), 'past target days', 'critical', '#/customers?health=overdue')}
      ${kpi('Blocked / paused', blocked.length, 'waiting on sales or customer', 'neutral', '#/customers?category=waiting')}
      ${kpi('Live (30 days)', last30, `${live.length} live in total`, 'good', '#/customers?health=live')}
      ${kpi('Median time to live', liveDays.length ? fmtDays(median(liveDays)) : '—', 'active days, pauses excluded')}
      ${kpi('On-time go-live', onTimeRate == null ? '—' : onTimeRate + '%', `${count('failed')} failed to launch`, onTimeRate != null && onTimeRate < 70 ? 'warning' : '')}
    </section>

    <section class="grid-dash">
      <div class="card span-2">
        <div class="card-head"><h2>Needs attention</h2><a class="link" href="#/customers?health=attention">View all</a></div>
        ${
          attention.length
            ? `<div class="table-wrap bleed"><table class="table compact"><thead><tr><th>Customer</th><th>Phase</th><th>In phase</th><th>Target used</th><th>Health</th></tr></thead><tbody>
            ${attention
              .map((c) => {
                const m = mOf(c);
                const tone = HEALTH[m.health].tone;
                return `<tr data-href="#/customers/${c.id}">
                  <td><div class="cell-main">${avatar(c.csm, 22)}<div><a href="#/customers/${c.id}" class="strong">${esc(c.name)}</a><div class="sub">${esc(c.csm || 'Unassigned')}</div></div></div></td>
                  <td>${phaseBadge(m.phase)}</td>
                  <td class="nowrap ${m.stalled || m.phaseOverdue ? 'text-warn' : ''}">${fmtDays(m.currentDays)}${m.phaseOverdue ? ` <span class="sub">/ ${m.phase.targetDays}d</span>` : ''}</td>
                  <td style="min-width:120px">${progressBar(m.pct, tone)}<span class="sub">${Math.round(m.active)} / ${m.target}d</span></td>
                  <td>${healthBadge(m.health)}</td></tr>`;
              })
              .join('')}</tbody></table></div>`
            : `<p class="muted-text pad">Nothing needs attention. Every open onboarding is on track.</p>`
        }
      </div>

      <div class="card">
        <div class="card-head"><h2>Open onboardings by phase</h2></div>
        <div class="hbars">${phaseBars}</div>
      </div>

      <div class="card">
        <div class="card-head"><h2>Go-lives per month</h2><span class="sub">last 6 months</span></div>
        ${colChart('n', 'Go-lives')}
      </div>

      <div class="card">
        <div class="card-head"><h2>New requests per month</h2><span class="sub">last 6 months</span></div>
        ${colChart('newN', 'New requests')}
      </div>

      <div class="card">
        <div class="card-head"><h2>Open onboarding age</h2><span class="sub">active days</span></div>
        <div class="hbars">${buckets
          .map(
            (b) => `<div class="hbar" data-tip="${b.label}: ${b.n}"><span class="hbar-label">${b.label}</span><span class="hbar-track"><span class="hbar-fill accent" style="width:${(b.n / maxB) * 100}%"></span></span><span class="hbar-val">${b.n}</span></div>`,
          )
          .join('')}</div>
      </div>

      <div class="card span-2">
        <div class="card-head"><h2>Average time in phase vs target</h2><span class="sub">bar = average · tick = phase target</span></div>
        <div class="hbars">${durs
          .map(
            (d) => `<div class="hbar" data-tip="${esc(d.phase.name)}: avg ${d.avg.toFixed(1)}d over ${d.n} visit${d.n === 1 ? '' : 's'}${d.phase.targetDays ? ` · target ${d.phase.targetDays}d · ${d.over} over target` : ''}">
            <span class="hbar-label">${esc(d.phase.name)}</span>
            <span class="hbar-track">
              <span class="hbar-fill ${d.phase.targetDays && d.avg > d.phase.targetDays ? 'warn' : 'accent'}" style="width:${(d.avg / maxD) * 100}%"></span>
              ${d.phase.targetDays ? `<span class="hbar-target" style="left:${(d.phase.targetDays / maxD) * 100}%"></span>` : ''}
            </span>
            <span class="hbar-val">${d.avg.toFixed(1)}d</span></div>`,
          )
          .join('')}</div>
      </div>

      <div class="card">
        <div class="card-head"><h2>Recent activity</h2></div>
        <ul class="feed">${feed
          .slice(0, 9)
          .map(
            (f) => `<li><span class="feed-ico">${icon(f.kind === 'phase' ? 'arrowRight' : f.kind === 'note' ? 'note' : 'ticket', 12)}</span>
            <div><a href="#/customers/${f.c.id}" class="strong">${esc(f.c.name)}</a>
            ${
              f.kind === 'phase'
                ? f.h.from
                  ? ` moved to <b>${esc(phaseName(st, f.h.to, f.h.toName))}</b>`
                  : ' request received'
                : f.kind === 'note'
                ? ` note: ${esc(f.n.text.slice(0, 60))}${f.n.text.length > 60 ? '…' : ''}`
                : ` Zendesk ticket ${f.t.number ? '#' + esc(f.t.number) : 'logged'}`
            }
            <div class="sub">${relTime(f.at)} · ${esc(f.h?.by || f.n?.by || f.t?.by || '')}</div></div></li>`,
          )
          .join('')}</ul>
      </div>
    </section>`
    }`;

  el.querySelector('#dash-csm')?.addEventListener('change', (e) => {
    location.hash = e.target.value ? `#/dashboard?csm=${encodeURIComponent(e.target.value)}` : '#/dashboard';
  });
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
