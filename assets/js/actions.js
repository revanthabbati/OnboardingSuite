// Shared dialogs: customer form, phase change, Zendesk ticket.
import * as store from './store.js';
import { modal, closeModal, field, options, toast, phaseBadge } from './ui.js';
import { esc, toInputDate, fromInputDate, toInputDateTime, fromInputDateTime, copyText, fmtDate, fmtDays } from './utils.js';
import { customerMetrics, HEALTH, phaseName } from './metrics.js';

const PRIORITIES = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'critical', label: 'Critical' },
];

/** A people list plus the current value, so editing never drops someone removed from Admin lists. */
const withCurrent = (list = [], cur) => [...new Set([...list, ...(cur ? [cur] : [])])];

export function customerForm(existing, onDone) {
  const st = store.getState();
  const s = st.settings;
  const c = existing || { priority: 'medium', receivedAt: new Date().toISOString(), csm: s.currentUser };
  const body = `
    <div class="grid-2">
      ${field('Customer name *', `<input name="name" required data-label="Customer name" value="${esc(c.name)}" maxlength="120">`)}
      ${field('Account / CRM ID', `<input name="accountId" value="${esc(c.accountId)}" maxlength="60">`)}
      ${field('Request received', `<input type="date" name="receivedAt" required data-label="Request received" value="${toInputDate(c.receivedAt)}">`)}
      ${existing ? '' : field('Starting phase', `<select name="phaseId">${options(st.phases.map((p) => ({ value: p.id, label: p.name })), store.firstPhase().id)}</select>`)}
      ${field('Customer Success Manager (CSM)', `<select name="csm">${options(withCurrent(s.csms, c.csm), c.csm, { blank: 'Unassigned' })}</select>`, 'Owns the relationship and the go-live date.')}
      ${field('Customer Success Engineer (CSE)', `<select name="cse">${options(withCurrent(s.cses, c.cse), c.cse, { blank: 'Unassigned' })}</select>`, 'Owns setup, configuration and integrations.')}
      ${field('Sales rep', `<select name="salesRep">${options(s.salesReps, c.salesRep, { blank: 'Unassigned' })}</select>`)}
      ${field('Plan', `<select name="plan">${options(s.plans, c.plan, { blank: '—' })}</select>`)}
      ${field('Region', `<select name="region">${options(s.regions, c.region, { blank: '—' })}</select>`)}
      ${field('Priority', `<select name="priority">${options(PRIORITIES, c.priority)}</select>`)}
      ${field('ARR (annual value)', `<input type="number" min="0" step="100" name="arr" value="${esc(c.arr || '')}">`)}
      ${field('Primary contact', `<input name="contactName" value="${esc(c.contactName)}" maxlength="80">`)}
      ${field('Contact email', `<input type="email" name="contactEmail" value="${esc(c.contactEmail)}" maxlength="120">`)}
      ${field('Target days (override)', `<input type="number" min="1" max="730" name="targetDays" value="${esc(c.targetDays || '')}" placeholder="Default: ${s.targetDays}">`, 'Leave blank to use the global target set in Admin.')}
    </div>
    ${field('Scope / description', `<textarea name="description" rows="3" maxlength="2000">${esc(c.description)}</textarea>`)}`;
  modal({
    title: existing ? `Edit ${existing.name}` : 'New onboarding',
    body,
    wide: true,
    submitLabel: existing ? 'Save changes' : 'Create onboarding',
    onSubmit: (d) => {
      const receivedAt = fromInputDate(d.receivedAt);
      if (new Date(receivedAt) > new Date(Date.now() + 86400000)) return 'Request received date cannot be in the future.';
      if (d.contactEmail && !/^\S+@\S+\.\S+$/.test(d.contactEmail)) return 'Contact email looks invalid.';
      const patch = { ...d, receivedAt, arr: Number(d.arr) || 0, targetDays: d.targetDays ? Number(d.targetDays) : null };
      if (existing) {
        const firstChange = existing.history[1];
        if (firstChange && new Date(receivedAt) > new Date(firstChange.at)) return 'Request received date must be before the first phase change.';
        store.updateCustomer(existing.id, patch);
        toast('Customer updated');
        onDone?.(existing);
      } else {
        const created = store.createCustomer(patch);
        toast(`${created.name} added`);
        onDone?.(created);
      }
    },
  });
}

export function changePhaseDialog(customerId, presetPhaseId) {
  const st = store.getState();
  const c = store.customerById(customerId);
  if (!c) return;
  const cur = store.phaseById(c.phaseId);
  const groups = Object.entries(store.CATEGORIES)
    .map(([cat, meta]) => {
      const list = st.phases.filter((p) => p.category === cat);
      if (!list.length) return '';
      return `<optgroup label="${esc(meta.label)}">${list
        .map((p) => `<option value="${p.id}" ${p.id === (presetPhaseId || '') ? 'selected' : ''} ${p.id === c.phaseId ? 'disabled' : ''}>${esc(p.name)}${p.id === c.phaseId ? ' (current)' : ''}</option>`)
        .join('')}</optgroup>`;
    })
    .join('');
  const last = c.history[c.history.length - 1];
  modal({
    title: `Update phase — ${c.name}`,
    body: `
      <div class="phase-from">Current: ${phaseBadge(cur)} <span class="muted-text">since ${fmtDate(last?.at)}</span></div>
      ${field('Move to', `<select name="to" required data-label="New phase"><option value="">Select a phase…</option>${groups}</select>`)}
      ${field('Effective date & time', `<input type="datetime-local" name="at" value="${toInputDateTime(new Date().toISOString())}" min="${toInputDateTime(last?.at)}">`, 'Back-date if the change happened earlier. Cannot be before the previous change.')}
      ${field('Comment', `<textarea name="comment" rows="3" maxlength="1000" placeholder="What happened? Who is it waiting on?"></textarea>`)}`,
    submitLabel: 'Update phase',
    onSubmit: (d) => {
      const at = fromInputDateTime(d.at) || new Date().toISOString();
      const err = store.changePhase(c.id, d.to, { comment: d.comment, at });
      if (err) return err;
      toast(`${c.name} → ${store.phaseById(d.to).name}`);
    },
  });
}

// ---------- Zendesk ----------
export function zendeskBase(sub) {
  const s = String(sub || '').trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!s) return '';
  return s.includes('.') ? `https://${s}` : `https://${s}.zendesk.com`;
}

function ticketDescription(c, st) {
  const m = customerMetrics(c, st);
  const lines = [
    `Customer: ${c.name}${c.accountId ? ` (${c.accountId})` : ''}`,
    `Plan / Region: ${c.plan || '—'} / ${c.region || '—'}`,
    `CSM: ${c.csm || '—'}   CSE: ${c.cse || '—'}   Sales rep: ${c.salesRep || '—'}`,
    `Primary contact: ${c.contactName || '—'} <${c.contactEmail || '—'}>`,
    '',
    `Current phase: ${m.phase?.name} (for ${fmtDays(m.currentDays)})`,
    `Onboarding health: ${HEALTH[m.health].label} — ${Math.round(m.active)} of ${m.target} target days used`,
    `Request received: ${fmtDate(c.receivedAt)}   Target go-live: ${fmtDate(m.targetDate)}`,
    '',
    'Phase history:',
    ...c.history.map((h) => `  • ${fmtDate(h.at)} — ${phaseName(st, h.to, h.toName)}${h.comment ? `: ${h.comment}` : ''}`),
  ];
  return lines.join('\n');
}

export function zendeskDialog(customerId) {
  const st = store.getState();
  const c = store.customerById(customerId);
  const z = st.settings.zendesk;
  const base = zendeskBase(z.subdomain);
  const cur = store.phaseById(c.phaseId);
  const subject = `[Onboarding] ${c.name} – ${cur?.name || ''}`;
  const tags = [z.defaultTags, 'onboarding', (cur?.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '_')]
    .join(' ')
    .split(/[\s,]+/)
    .filter((v, i, a) => v && a.indexOf(v) === i)
    .join(' ');
  const proxy = z.mode === 'proxy' && z.proxyUrl;
  const notConfigured = !base && !proxy;
  const root = modal({
    title: `Create Zendesk ticket — ${c.name}`,
    wide: true,
    body: `
      ${notConfigured ? `<div class="callout warn">Zendesk is not configured yet. Set your Zendesk subdomain in <a href="#/admin/zendesk" data-close-link>Admin → Zendesk</a>. You can still draft the ticket and log a ticket number manually.</div>` : ''}
      <div class="callout info" ${notConfigured ? 'hidden' : ''}>${
        proxy
          ? `Tickets will be created through your integration endpoint <code>${esc(z.proxyUrl)}</code>.`
          : `Clicking <b>Open in Zendesk</b> copies the ticket details to your clipboard and opens a new ticket in <code>${esc(base || 'your Zendesk')}</code>. Paste the details, submit, then enter the ticket number below so it is tracked here.`
      }</div>
      <div class="grid-2">
        ${field('Subject *', `<input name="subject" required data-label="Subject" value="${esc(subject)}" maxlength="200">`, '', 'span-2')}
        ${field('Requester email', `<input type="email" name="requester" value="${esc(c.contactEmail)}">`)}
        ${field('Priority', `<select name="priority">${options(['low', 'normal', 'high', 'urgent'], z.defaultPriority)}</select>`)}
        ${field('Type', `<select name="type">${options(['question', 'incident', 'problem', 'task'], z.defaultType)}</select>`)}
        ${field('Tags', `<input name="tags" value="${esc(tags)}">`, 'Space separated.')}
      </div>
      ${field('Description', `<textarea name="description" rows="10">${esc(ticketDescription(c, st))}</textarea>`)}
      <div class="grid-2 ticket-log">
        ${field('Zendesk ticket # (after creating)', `<input name="number" inputmode="numeric" placeholder="e.g. 48231">`, proxy ? 'Filled automatically when created through the endpoint.' : '')}
        ${field('Status', `<select name="status">${options(['new', 'open', 'pending', 'hold', 'solved'], 'open')}</select>`)}
      </div>`,
    footer: `
      <button type="button" class="btn ghost" data-close>Cancel</button>
      <button type="button" class="btn" data-act="copy">Copy details</button>
      ${proxy ? `<button type="button" class="btn primary" data-act="api">Create via API</button>` : base ? `<button type="button" class="btn primary" data-act="open">Open in Zendesk</button>` : ''}
      <button type="submit" class="btn ${proxy || base ? '' : 'primary'}">Save ticket to timeline</button>`,
    onSubmit: (d) => {
      if (!d.number && !proxy && !confirm('No ticket number entered. Save as a draft reference anyway?')) return false;
      store.addTicket(c.id, {
        number: d.number.replace(/^#/, ''),
        url: d.number && base ? `${base}/agent/tickets/${encodeURIComponent(d.number.replace(/^#/, ''))}` : '',
        subject: d.subject,
        priority: d.priority,
        status: d.status,
        source: 'zendesk',
      });
      toast('Ticket saved to customer timeline');
    },
  });
  const form = root.querySelector('form');
  root.querySelector('[data-close-link]')?.addEventListener('click', () => closeModal());
  const text = () => {
    const d = Object.fromEntries(new FormData(form).entries());
    return `${d.subject}\n\n${d.description}\n\nTags: ${d.tags}`;
  };
  root.querySelector('[data-act=copy]').addEventListener('click', async () => {
    toast((await copyText(text())) ? 'Ticket details copied' : 'Copy failed — select the text manually', 'good');
  });
  root.querySelector('[data-act=open]')?.addEventListener('click', async () => {
    await copyText(text());
    window.open(`${base}/agent/tickets/new`, '_blank', 'noopener');
    toast('Details copied — paste them into the new Zendesk ticket');
    form.querySelector('[name=number]').focus();
  });
  root.querySelector('[data-act=api]')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const d = Object.fromEntries(new FormData(form).entries());
    const payload = {
      ticket: {
        subject: d.subject,
        comment: { body: d.description },
        priority: d.priority,
        type: d.type,
        tags: d.tags.split(/\s+/).filter(Boolean),
        ...(z.groupId ? { group_id: Number(z.groupId) || z.groupId } : {}),
        ...(d.requester ? { requester: { email: d.requester, name: c.contactName || d.requester } } : {}),
        external_id: c.accountId || c.id,
      },
    };
    btn.disabled = true;
    btn.textContent = 'Creating…';
    try {
      const res = await fetch(z.proxyUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json().catch(() => ({}));
      const t = json.ticket || json;
      if (!t.id) throw new Error('Response did not include a ticket id');
      store.addTicket(c.id, {
        number: String(t.id),
        url: base ? `${base}/agent/tickets/${t.id}` : t.url || '',
        subject: d.subject,
        priority: d.priority,
        status: t.status || 'new',
        source: 'zendesk-api',
      });
      toast(`Zendesk ticket #${t.id} created`);
      closeModal();
    } catch (err) {
      const el = form.querySelector('.form-error');
      el.textContent = `Could not create ticket: ${err.message}. Check the endpoint in Admin → Zendesk, or use Copy details and log the ticket number manually.`;
      el.hidden = false;
      btn.disabled = false;
      btn.textContent = 'Create via API';
    }
  });
}
