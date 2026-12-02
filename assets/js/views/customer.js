import * as store from '../store.js';
import { customerMetrics, HEALTH, phaseName } from '../metrics.js';
import { esc, fmtDate, fmtDateTime, fmtDays, relTime, toInputDate, fromInputDate } from '../utils.js';
import { icon, phaseBadge, healthBadge, avatar, progressBar, priorityBadge, emptyState, toast, confirmDialog, modal, field, options } from '../ui.js';
import { changePhaseDialog, customerForm, zendeskDialog, zendeskBase } from '../actions.js';
import { fmtMoney } from './dashboard.js';

export function renderCustomer(el, params, query) {
  const st = store.getState();
  const c = store.customerById(params.id);
  if (!c) {
    el.innerHTML = emptyState('Customer not found', 'It may have been deleted.', '<a class="btn" href="#/customers">Back to customers</a>');
    return;
  }
  const m = customerMetrics(c, st);
  const tab = query.get('tab') || 'timeline';
  const tone = HEALTH[m.health].tone;

  // stepper over main path
  const path = st.phases.filter((p) => p.category === 'active' || p.category === 'success');
  const visited = new Set(c.history.map((h) => h.to));
  const stepper = path
    .map((p, i) => {
      const state = p.id === c.phaseId ? 'current' : i <= m.pathIdx ? (visited.has(p.id) ? 'done' : 'skipped') : 'todo';
      return `<li class="step ${state}" style="--pc:${esc(p.color)}" title="${esc(p.name)}${state === 'skipped' ? ' (skipped)' : ''}"><span class="step-dot">${state === 'done' ? icon('check', 11) : state === 'skipped' ? '–' : i + 1}</span><span class="step-label">${esc(p.name)}</span></li>`;
    })
    .join('');
  const off = m.phase && !['active', 'success'].includes(m.phase.category);

  // per-phase totals
  const totals = new Map();
  m.segs.forEach((g) => {
    if (g.terminal) return;
    const t = totals.get(g.phase.id) || { phase: g.phase, days: 0, visits: 0 };
    t.days += g.days;
    t.visits++;
    totals.set(g.phase.id, t);
  });
  const totalDays = Math.max(1, m.elapsed);

  // gantt-ish strip
  const strip = m.segs
    .filter((g) => !g.terminal)
    .map((g) => `<span class="strip-seg ${g.phase.pauseSla ? 'paused' : ''}" style="flex:${Math.max(g.days, 0.15)};background:${esc(g.phase.color)}" data-tip="${esc(g.phase.name)} · ${fmtDays(g.days)} · ${fmtDate(new Date(g.start).toISOString())}"></span>`)
    .join('');

  const timeline = [...m.segs]
    .reverse()
    .map((g) => {
      const h = g.entry;
      const from = h.from ? phaseName(st, h.from, h.fromName) : null;
      return `<li class="tl-item ${g.current ? 'current' : ''}">
        <span class="tl-dot" style="background:${esc(g.phase.color)}"></span>
        <div class="tl-body">
          <div class="tl-head">${phaseBadge(g.phase)}
            ${g.terminal ? '' : `<span class="tl-dur ${g.overTarget ? 'text-warn' : ''}">${g.current ? 'for ' : ''}${fmtDays(g.days)}${g.phase.targetDays ? ` / ${g.phase.targetDays}d target` : ''}${g.overTarget ? ' ' + icon('alert', 11) : ''}</span>`}
            ${g.phase.pauseSla ? `<span class="tag">${icon('pause', 10)} clock paused</span>` : ''}
          </div>
          <div class="sub">${fmtDateTime(h.at)} · ${esc(h.by || '')}${from ? ` · from ${esc(from)}` : ''}</div>
          ${h.comment ? `<p class="tl-comment">${esc(h.comment)}</p>` : ''}
        </div></li>`;
    })
    .join('');

  const z = st.settings.zendesk;
  const zBase = zendeskBase(z.subdomain);
  const tickets = c.tickets.length
    ? `<div class="table-wrap bleed"><table class="table compact"><thead><tr><th>Ticket</th><th>Subject</th><th>Phase</th><th>Status</th><th>Created</th><th></th></tr></thead><tbody>${c.tickets
        .map((t) => {
          const url = t.url || (t.number && zBase ? `${zBase}/agent/tickets/${encodeURIComponent(t.number)}` : '');
          return `<tr><td>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener" class="strong">#${esc(t.number)} ${icon('external', 11)}</a>` : t.number ? `#${esc(t.number)}` : '<span class="sub">draft</span>'}</td>
          <td>${esc(t.subject)}</td><td>${phaseBadge(store.phaseById(t.phaseId) || { name: '—', color: '#999' })}</td>
          <td><select class="select-sm" data-tstatus="${t.id}">${options(['new', 'open', 'pending', 'hold', 'solved', 'closed'], t.status)}</select></td>
          <td>${fmtDate(t.createdAt)}<div class="sub">${esc(t.by || '')}</div></td>
          <td class="row-actions"><button class="icon-btn" data-tdel="${t.id}" aria-label="Remove ticket">${icon('trash', 14)}</button></td></tr>`;
        })
        .join('')}</tbody></table></div>`
    : `<p class="muted-text pad">No Zendesk tickets linked yet.</p>`;

  const openTasks = c.tasks.filter((t) => !t.done).length;
  const tasks = `
    <form class="inline-form" data-task-form>
      <input name="title" placeholder="Add a task, e.g. Send SSO metadata to customer IT" maxlength="200" aria-label="Task">
      <input type="date" name="due" aria-label="Due date">
      <button class="btn">${icon('plus', 13)}Add</button>
    </form>
    <ul class="tasks">${c.tasks
      .slice()
      .sort((a, b) => a.done - b.done || new Date(a.due || 8.64e15) - new Date(b.due || 8.64e15))
      .map((t) => {
        const overdue = !t.done && t.due && new Date(t.due) < Date.now();
        return `<li class="${t.done ? 'done' : ''}"><label><input type="checkbox" data-ttoggle="${t.id}" ${t.done ? 'checked' : ''}><span>${esc(t.title)}</span></label>
          <span class="sub ${overdue ? 'text-crit' : ''}">${t.due ? 'due ' + fmtDate(t.due) : ''}</span>
          <span class="sub">${esc(phaseName(st, t.phaseId, ''))}</span>
          <button class="icon-btn" data-tkdel="${t.id}" aria-label="Delete task">${icon('trash', 13)}</button></li>`;
      })
      .join('') || '<li class="muted-text">No tasks yet.</li>'}</ul>`;

  const notes = `
    <form class="note-form" data-note-form>
      <textarea name="text" rows="3" placeholder="Add an internal note (call summary, blockers, decisions)…" maxlength="4000" aria-label="Note"></textarea>
      <div><button class="btn primary sm">Add note</button></div>
    </form>
    <ul class="notes">${c.notes
      .map((n) => `<li>${avatar(n.by, 26)}<div><div class="note-head"><b>${esc(n.by)}</b><span class="sub">${fmtDateTime(n.at)}</span><button class="icon-btn" data-ndel="${n.id}" aria-label="Delete note">${icon('trash', 12)}</button></div><p>${esc(n.text)}</p></div></li>`)
      .join('') || '<li class="muted-text">No notes yet.</li>'}</ul>`;

  const tabs = [
    ['timeline', 'Timeline', c.history.length],
    ['tasks', 'Tasks', openTasks],
    ['tickets', 'Zendesk tickets', c.tickets.length],
    ['notes', 'Notes', c.notes.length],
  ];

  el.innerHTML = `
    <a href="#/customers" class="back">${icon('arrowLeft', 14)}Customers</a>
    <div class="page-head detail-head">
      <div>
        <div class="title-row"><h1>${esc(c.name)}</h1>${healthBadge(m.health)}${priorityBadge(c.priority)}</div>
        <p class="muted-text">${[c.accountId, c.plan, c.region].filter(Boolean).map(esc).join(' · ')}</p>
      </div>
      <div class="head-actions">
        <button class="btn" data-edit>${icon('edit')}Edit</button>
        <button class="btn" data-zendesk>${icon('ticket')}Create Zendesk ticket</button>
        <button class="btn primary" data-move>${icon('arrowRight')}Update phase</button>
      </div>
    </div>

    <div class="card stepper-card">
      <ol class="stepper">${stepper}</ol>
      ${off ? `<div class="off-path">${icon(m.phase.category === 'failed' ? 'x' : 'pause', 14)} Currently <b>${esc(m.phase.name)}</b> for ${fmtDays(m.currentDays)} — ${esc(m.phase.description || '')}</div>` : ''}
    </div>

    <div class="detail-grid">
      <div class="detail-main">
        <div class="card">
          <div class="sla">
            <div class="sla-item"><span class="kpi-label">Current phase</span><span class="sla-val">${phaseBadge(m.phase)}</span><span class="sub ${m.phaseOverdue ? 'text-warn' : ''}">${m.isOpen ? `${fmtDays(m.currentDays)} in phase${m.phase?.targetDays ? ` · target ${m.phase.targetDays}d` : ''}` : fmtDate(m.goLiveAt || c.closedAt)}</span></div>
            <div class="sla-item"><span class="kpi-label">Active days</span><span class="sla-val big">${Math.round(m.active)}<small> / ${m.target}</small></span><span class="sub">${Math.round(m.elapsed)} elapsed · ${Math.round(m.paused)} paused</span></div>
            <div class="sla-item"><span class="kpi-label">${m.goLiveAt ? 'Went live' : 'Target go-live'}</span><span class="sla-val">${fmtDate(m.goLiveAt || m.targetDate)}</span><span class="sub">${m.goLiveAt ? (m.health === 'live' ? 'within target' : `${Math.round(m.active - m.target)}d over target`) : m.isOpen ? (m.daysLeft >= 0 ? `${Math.round(m.daysLeft)} active days left` : `${Math.round(-m.daysLeft)} days overdue`) : 'closed'}</span></div>
            <div class="sla-item"><span class="kpi-label">Path progress</span><span class="sla-val big">${m.progress}%</span><span class="sub">${Math.max(0, m.pathIdx) + (m.phase?.category === 'success' ? 1 : 0)} of ${path.length} steps</span></div>
          </div>
          <div class="sla-bar">${progressBar(m.pct, tone)}<span class="sub">${Math.round(m.pct)}% of target used (at-risk from ${st.settings.atRiskPct}%)</span></div>
          <div class="strip" aria-label="Time spent per phase">${strip}</div>
        </div>

        <div class="card">
          <nav class="tabs" role="tablist">${tabs
            .map(([k, l, n]) => `<a role="tab" href="#/customers/${c.id}?tab=${k}" class="${tab === k ? 'on' : ''}" aria-selected="${tab === k}">${l}${n ? ` <span class="count">${n}</span>` : ''}</a>`)
            .join('')}</nav>
          <div class="tab-body">
            ${
              tab === 'timeline'
                ? `<div class="tl-actions">${c.history.length > 1 ? `<button class="btn ghost sm" data-undo>${icon('undo', 13)}Undo last phase change</button>` : ''}</div><ol class="timeline">${timeline}</ol>`
                : tab === 'tasks'
                ? tasks
                : tab === 'tickets'
                ? `<div class="tl-actions"><button class="btn sm" data-link-ticket>${icon('plus', 13)}Link existing ticket</button><button class="btn primary sm" data-zendesk>${icon('ticket', 13)}Create Zendesk ticket</button></div>${tickets}`
                : notes
            }
          </div>
        </div>
      </div>

      <aside class="detail-side">
        <div class="card">
          <h2 class="card-title">Details</h2>
          <dl class="dl">
            <dt>CSM</dt><dd>${c.csm ? `${avatar(c.csm, 20)} ${esc(c.csm)}` : '—'}</dd>
            <dt>CSE</dt><dd>${c.cse ? `${avatar(c.cse, 20)} ${esc(c.cse)}` : '—'}</dd>
            <dt>Sales rep</dt><dd>${esc(c.salesRep || '—')}</dd>
            <dt>Contact</dt><dd>${esc(c.contactName || '—')}${c.contactEmail ? `<br><a href="mailto:${esc(c.contactEmail)}">${esc(c.contactEmail)}</a>` : ''}</dd>
            <dt>Received</dt><dd>${fmtDate(c.receivedAt)} <span class="sub">(${relTime(c.receivedAt)})</span></dd>
            <dt>Target</dt><dd>${m.target} days${c.targetDays ? ' <span class="sub">(custom)</span>' : ' <span class="sub">(default)</span>'}</dd>
            <dt>ARR</dt><dd>${fmtMoney(c.arr)}</dd>
          </dl>
          ${c.description ? `<p class="desc">${esc(c.description)}</p>` : ''}
        </div>
        <div class="card">
          <h2 class="card-title">Time per phase</h2>
          <ul class="phase-totals">${[...totals.values()]
            .map(
              (t) => `<li><span class="pt-name">${phaseBadge(t.phase)}</span><span class="pt-bar"><span style="width:${(t.days / totalDays) * 100}%;background:${esc(t.phase.color)}"></span></span><span class="pt-val ${t.phase.targetDays && t.days > t.phase.targetDays ? 'text-warn' : ''}">${fmtDays(t.days)}</span></li>`,
            )
            .join('')}</ul>
        </div>
        <div class="card danger-zone">
          <button class="btn ghost danger-text sm" data-delete>${icon('trash', 13)}Delete onboarding</button>
        </div>
      </aside>
    </div>`;

  // ---------- wiring ----------
  el.querySelector('[data-move]').addEventListener('click', () => changePhaseDialog(c.id));
  el.querySelector('[data-edit]').addEventListener('click', () => customerForm(c));
  el.querySelectorAll('[data-zendesk]').forEach((b) => b.addEventListener('click', () => zendeskDialog(c.id)));
  el.querySelector('[data-undo]')?.addEventListener('click', async () => {
    const last = c.history[c.history.length - 1];
    if (await confirmDialog({ title: 'Undo phase change?', message: `This removes the move to "${phaseName(st, last.to, last.toName)}" made ${relTime(last.at)}.`, confirmLabel: 'Undo change' })) {
      store.undoLastPhase(c.id);
      toast('Last phase change undone');
    }
  });
  el.querySelector('[data-delete]').addEventListener('click', async () => {
    if (await confirmDialog({ title: `Delete ${c.name}?`, message: 'This permanently removes the onboarding, its timeline, notes, tasks and ticket links from this workspace.', confirmLabel: 'Delete' })) {
      store.deleteCustomer(c.id);
      toast('Onboarding deleted');
      location.hash = '#/customers';
    }
  });
  el.querySelector('[data-note-form]')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = e.target.text.value;
    if (!text.trim()) return;
    store.addNote(c.id, text);
    toast('Note added');
  });
  el.querySelectorAll('[data-ndel]').forEach((b) => b.addEventListener('click', () => store.deleteNote(c.id, b.dataset.ndel)));
  el.querySelector('[data-task-form]')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    if (!f.title.value.trim()) return f.title.focus();
    store.addTask(c.id, f.title.value, fromInputDate(f.due.value));
  });
  el.querySelectorAll('[data-ttoggle]').forEach((b) => b.addEventListener('change', () => store.toggleTask(c.id, b.dataset.ttoggle)));
  el.querySelectorAll('[data-tkdel]').forEach((b) => b.addEventListener('click', () => store.deleteTask(c.id, b.dataset.tkdel)));
  el.querySelectorAll('[data-tstatus]').forEach((s) => s.addEventListener('change', () => {
    store.updateTicket(c.id, s.dataset.tstatus, { status: s.value });
    toast('Ticket status updated');
  }));
  el.querySelectorAll('[data-tdel]').forEach((b) =>
    b.addEventListener('click', async () => {
      if (await confirmDialog({ title: 'Remove ticket link?', message: 'The ticket stays in Zendesk; only the link in this timeline is removed.', confirmLabel: 'Remove' })) store.deleteTicket(c.id, b.dataset.tdel);
    }),
  );
  el.querySelector('[data-link-ticket]')?.addEventListener('click', () =>
    modal({
      title: 'Link existing Zendesk ticket',
      body: `<div class="grid-2">${field('Ticket # *', '<input name="number" required data-label="Ticket number" inputmode="numeric">')}${field('Status', `<select name="status">${options(['new', 'open', 'pending', 'hold', 'solved', 'closed'], 'open')}</select>`)}</div>${field('Subject', '<input name="subject" maxlength="200">')}`,
      submitLabel: 'Link ticket',
      onSubmit: (d) => {
        const num = d.number.replace(/^#/, '').trim();
        store.addTicket(c.id, { number: num, subject: d.subject, status: d.status, url: zBase ? `${zBase}/agent/tickets/${encodeURIComponent(num)}` : '', source: 'linked' });
        toast(`Ticket #${num} linked`);
      },
    }),
  );
}
