import * as store from '../store.js';
import { esc, download, fmtDate } from '../utils.js';
import { icon, modal, field, options, toast, confirmDialog, phaseChip } from '../ui.js';
import { zendeskBase } from '../actions.js';

const TABS = [
  ['general', 'Targets & SLA'],
  ['phases', 'Phases'],
  ['team', 'Team & lists'],
  ['zendesk', 'Zendesk'],
  ['data', 'Data'],
];

export function renderAdmin(el, params) {
  const tab = TABS.some(([k]) => k === params.tab) ? params.tab : 'general';
  el.innerHTML = `
    <div class="page-head"><div><h1>Admin setup</h1><p class="muted-text">Configure the onboarding workflow, targets and integrations for your team.</p></div></div>
    <nav class="tabs page-tabs" role="tablist">${TABS.map(([k, l]) => `<a role="tab" href="#/admin/${k}" class="${tab === k ? 'on' : ''}" aria-selected="${tab === k}">${l}</a>`).join('')}</nav>
    <div id="admin-body"></div>`;
  const body = el.querySelector('#admin-body');
  ({ general, phases, team, zendesk, data })[tab](body);
}

// ---------- Targets & SLA ----------
function general(el) {
  const s = store.getState().settings;
  el.innerHTML = `
    <form class="card form-card" id="f-general">
      <h2 class="card-title">Organization</h2>
      <div class="grid-2">
        ${field('Workspace name', `<input name="orgName" value="${esc(s.orgName)}" maxlength="80">`)}
        ${field('Footer name', `<input name="footerName" value="${esc(s.footerName)}" maxlength="80">`, 'Shown in the footer at the bottom of every page. Leave blank to hide it.')}
        ${field('You are signed in as', `<select name="currentUser">${options([...new Set([...s.csms, s.currentUser])], s.currentUser)}</select>`, 'Used as the author on phase changes, notes and tickets.')}
      </div>
      <h2 class="card-title">Onboarding completion target</h2>
      <div class="grid-3">
        ${field('Target days to go-live', `<input type="number" name="targetDays" min="1" max="730" required data-label="Target days" value="${s.targetDays}">`, 'Default for every customer. Can be overridden per customer.')}
        ${field('At-risk threshold (%)', `<input type="number" name="atRiskPct" min="10" max="100" required data-label="At-risk threshold" value="${s.atRiskPct}">`, 'Flag “At risk” once this share of the target is used.')}
        ${field('Stalled after (days in one phase)', `<input type="number" name="stalledDays" min="1" max="365" value="${s.stalledDays}">`, 'Highlights customers stuck in one phase.')}
      </div>
      <label class="check"><input type="checkbox" name="excludePausedFromSla" ${s.excludePausedFromSla ? 'checked' : ''}> Stop the SLA clock while a customer is in a phase marked “pauses SLA” (On Hold, Customer Paused, Pending at Sales…)</label>
      <div class="form-foot"><button class="btn primary">Save settings</button></div>
    </form>`;
  el.querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target).entries());
    const targetDays = Number(d.targetDays), atRiskPct = Number(d.atRiskPct), stalledDays = Number(d.stalledDays);
    if (!(targetDays >= 1)) return toast('Target days must be at least 1', 'warning');
    if (!(atRiskPct >= 10 && atRiskPct <= 100)) return toast('At-risk threshold must be between 10 and 100', 'warning');
    store.updateSettings({ orgName: d.orgName.trim() || 'Onboarding', footerName: d.footerName.trim(), currentUser: d.currentUser, targetDays, atRiskPct, stalledDays: stalledDays || 10, excludePausedFromSla: !!e.target.excludePausedFromSla.checked });
    toast('Settings saved');
  });
}

// ---------- Phases ----------
function phases(el) {
  const st = store.getState();
  const rows = st.phases
    .map((p, i) => {
      const u = store.phaseUsage(p.id);
      return `<tr>
        <td class="order">
          <button class="icon-btn" data-up="${p.id}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">${icon('up', 14)}</button>
          <button class="icon-btn" data-down="${p.id}" ${i === st.phases.length - 1 ? 'disabled' : ''} aria-label="Move down">${icon('down', 14)}</button>
        </td>
        <td>${phaseChip(p)}<div class="sub">${esc(p.description || '')}</div></td>
        <td>${esc(store.CATEGORIES[p.category]?.label || p.category)}</td>
        <td>${p.targetDays ? p.targetDays + 'd' : '—'}</td>
        <td>${p.pauseSla ? `<span class="tag">${icon('pause', 10)} pauses</span>` : '—'}</td>
        <td>${u.current}<span class="sub"> now · ${u.historic} total</span></td>
        <td class="row-actions"><button class="icon-btn" data-edit="${p.id}" aria-label="Edit">${icon('edit', 14)}</button><button class="icon-btn" data-del="${p.id}" aria-label="Delete">${icon('trash', 14)}</button></td>
      </tr>`;
    })
    .join('');
  el.innerHTML = `
    <div class="card flush">
      <div class="card-head pad"><div><h2>Onboarding phases</h2><p class="sub">Order defines the main path shown on each customer's stepper. “Blocked / waiting” phases sit off the path and can pause the SLA clock.</p></div>
      <div class="head-actions"><button class="btn ghost" data-reset>Restore defaults</button><button class="btn primary" data-add>${icon('plus')}Add phase</button></div></div>
      <div class="table-wrap"><table class="table"><thead><tr><th>Order</th><th>Phase</th><th>Type</th><th>Target in phase</th><th>SLA clock</th><th>Customers</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
    </div>
    <div class="card legend-card">${Object.entries(store.CATEGORIES).map(([, v]) => `<div><b>${esc(v.label)}</b><span class="sub">${esc(v.hint)}</span></div>`).join('')}</div>`;

  el.querySelector('[data-add]').addEventListener('click', () => phaseForm());
  el.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => phaseForm(store.phaseById(b.dataset.edit))));
  el.querySelectorAll('[data-up]').forEach((b) => b.addEventListener('click', () => store.movePhase(b.dataset.up, -1)));
  el.querySelectorAll('[data-down]').forEach((b) => b.addEventListener('click', () => store.movePhase(b.dataset.down, 1)));
  el.querySelector('[data-reset]').addEventListener('click', async () => {
    if (await confirmDialog({ title: 'Restore default phases?', message: 'This replaces all phases with the defaults AND removes all customers (their history references the old phases). Export your data first if you need it.', confirmLabel: 'Restore defaults' })) {
      store.resetPhases();
      toast('Default phases restored');
    }
  });
  el.querySelectorAll('[data-del]').forEach((b) =>
    b.addEventListener('click', () => {
      const p = store.phaseById(b.dataset.del);
      const u = store.phaseUsage(p.id);
      const others = st.phases.filter((x) => x.id !== p.id);
      if (st.phases.length <= 2) return toast('Keep at least two phases', 'warning');
      if (p.category === 'active' && st.phases.filter((x) => x.category === 'active').length === 1) return toast('At least one “In progress” phase is required', 'warning');
      modal({
        title: `Delete phase “${p.name}”?`,
        danger: true,
        submitLabel: 'Delete phase',
        body: `<p class="muted-text">${u.historic} customer${u.historic === 1 ? '' : 's'} passed through this phase; their timelines keep the phase name.</p>
          ${u.current ? field(`Move the ${u.current} customer${u.current === 1 ? '' : 's'} currently in this phase to`, `<select name="to" required data-label="Target phase">${options(others.map((x) => ({ value: x.id, label: x.name })), others[0].id)}</select>`) : ''}`,
        onSubmit: (d) => {
          store.deletePhase(p.id, d.to);
          toast('Phase deleted');
        },
      });
    }),
  );
}

function phaseForm(p) {
  const isNew = !p;
  p ||= { name: '', color: '#2563eb', category: 'active', targetDays: '', pauseSla: false, description: '' };
  const root = modal({
    title: isNew ? 'Add phase' : `Edit ${p.name}`,
    submitLabel: isNew ? 'Add phase' : 'Save phase',
    body: `
      <div class="grid-2">
        ${field('Name *', `<input name="name" required data-label="Name" value="${esc(p.name)}" maxlength="40">`)}
        ${field('Colour', `<input type="color" name="color" value="${esc(p.color)}">`)}
        ${field('Type', `<select name="category">${options(Object.entries(store.CATEGORIES).map(([k, v]) => ({ value: k, label: v.label })), p.category)}</select>`, '<span data-cat-hint></span>')}
        ${field('Target days in this phase', `<input type="number" name="targetDays" min="1" max="365" value="${esc(p.targetDays ?? '')}" placeholder="No target">`)}
      </div>
      <label class="check"><input type="checkbox" name="pauseSla" ${p.pauseSla ? 'checked' : ''}> Pause the go-live SLA clock while customers are in this phase</label>
      ${field('Description', `<textarea name="description" rows="2" maxlength="300">${esc(p.description || '')}</textarea>`)}`,
    onSubmit: (d) => {
      const name = d.name.trim();
      if (store.getState().phases.some((x) => x.id !== p.id && x.name.toLowerCase() === name.toLowerCase())) return 'A phase with that name already exists.';
      store.savePhase({ ...(isNew ? {} : { id: p.id }), name, color: d.color, category: d.category, targetDays: d.targetDays ? Number(d.targetDays) : null, pauseSla: !!d.pauseSla, description: d.description.trim() });
      toast(isNew ? 'Phase added' : 'Phase saved');
    },
  });
  const sel = root.querySelector('[name=category]');
  const hint = root.querySelector('[data-cat-hint]');
  const upd = () => (hint.textContent = store.CATEGORIES[sel.value].hint);
  sel.addEventListener('change', upd);
  upd();
}

// ---------- Team & lists ----------
function team(el) {
  const s = store.getState().settings;
  const lists = [
    ['csms', 'Customer Success Managers', 'One per line. Used for ownership and the “signed in as” user.'],
    ['salesReps', 'Sales reps', 'Used for sales handoff and “Pending at Sales” follow-ups.'],
    ['plans', 'Plans / packages', ''],
    ['regions', 'Regions', ''],
  ];
  el.innerHTML = `<form class="card form-card"><div class="grid-2">${lists
    .map(([k, l, h]) => field(l, `<textarea name="${k}" rows="6">${esc(s[k].join('\n'))}</textarea>`, h))
    .join('')}</div><div class="form-foot"><button class="btn primary">Save lists</button></div></form>`;
  el.querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target).entries());
    const patch = {};
    lists.forEach(([k]) => (patch[k] = [...new Set(d[k].split('\n').map((x) => x.trim()).filter(Boolean))]));
    if (!patch.csms.length) return toast('Add at least one CSM', 'warning');
    if (!patch.csms.includes(s.currentUser)) patch.currentUser = patch.csms[0];
    store.updateSettings(patch);
    toast('Lists saved');
  });
}

// ---------- Zendesk ----------
function zendesk(el) {
  const z = store.getState().settings.zendesk;
  el.innerHTML = `
    <form class="card form-card">
      <h2 class="card-title">Zendesk connection</h2>
      <div class="grid-2">
        ${field('Zendesk subdomain', `<div class="affix"><span>https://</span><input name="subdomain" value="${esc(z.subdomain)}" placeholder="yourcompany"><span>.zendesk.com</span></div>`, 'Or a full host name if you use a custom domain.')}
        ${field('Ticket creation mode', `<select name="mode">${options([{ value: 'link', label: 'Open Zendesk with details copied (no setup)' }, { value: 'proxy', label: 'Create via API through my integration endpoint' }], z.mode)}</select>`)}
      </div>
      <div data-proxy ${z.mode === 'proxy' ? '' : 'hidden'}>
        ${field('Integration endpoint URL', `<input type="url" name="proxyUrl" value="${esc(z.proxyUrl)}" placeholder="https://your-function.example.com/zendesk/tickets">`, 'Receives <code>POST {"ticket": {...}}</code> in Zendesk’s ticket format and must return <code>{"ticket": {"id": 123}}</code>. Keep your Zendesk API token on that server — never in this browser app.')}
      </div>
      <h2 class="card-title">Ticket defaults</h2>
      <div class="grid-3">
        ${field('Priority', `<select name="defaultPriority">${options(['low', 'normal', 'high', 'urgent'], z.defaultPriority)}</select>`)}
        ${field('Type', `<select name="defaultType">${options(['question', 'incident', 'problem', 'task'], z.defaultType)}</select>`)}
        ${field('Group ID (optional)', `<input name="groupId" value="${esc(z.groupId)}" inputmode="numeric">`)}
      </div>
      ${field('Default tags', `<input name="defaultTags" value="${esc(z.defaultTags)}">`, 'Space separated. The current phase is added automatically.')}
      <div class="form-foot"><span class="sub" data-preview></span><button class="btn primary">Save Zendesk settings</button></div>
    </form>
    <div class="card">
      <h2 class="card-title">Why a proxy for API mode?</h2>
      <p class="muted-text">This app is a static site (GitHub Pages). Calling the Zendesk API directly from a browser would expose your API token to anyone who opens the page, and Zendesk blocks most cross-origin token requests. The default mode needs no setup: it pre-fills the ticket text, opens Zendesk, and logs the ticket number on the customer’s timeline. For one-click creation, deploy a tiny serverless function (Cloudflare Worker, AWS Lambda, Azure Function) that adds your token and forwards the request to <code>/api/v2/tickets.json</code>.</p>
    </div>`;
  const form = el.querySelector('form');
  const prev = el.querySelector('[data-preview]');
  const upd = () => {
    const b = zendeskBase(form.subdomain.value);
    prev.textContent = b ? `New tickets open at ${b}/agent/tickets/new` : '';
    el.querySelector('[data-proxy]').hidden = form.mode.value !== 'proxy';
  };
  form.addEventListener('input', upd);
  upd();
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form).entries());
    if (d.mode === 'proxy' && !/^https:\/\//.test(d.proxyUrl)) return toast('Endpoint must be an https:// URL', 'warning');
    store.updateZendesk({ ...d, subdomain: d.subdomain.trim() });
    toast('Zendesk settings saved');
  });
}

// ---------- Data ----------
function data(el) {
  const st = store.getState();
  el.innerHTML = `
    <div class="card form-card">
      <h2 class="card-title">Where your data lives</h2>
      <p class="muted-text">OnboardingSuite runs entirely in your browser. Data is saved to this browser's local storage — it is not shared with teammates or other devices. Use export / import to back up or move data between browsers.</p>
      <p class="sub">${st.customers.length} customers · ${st.phases.length} phases</p>
      <div class="btn-row">
        <button class="btn" data-export>${icon('download')}Export backup (JSON)</button>
        <label class="btn">${icon('upload')}Import backup<input type="file" accept="application/json,.json" hidden data-import></label>
      </div>
    </div>
    <div class="card form-card">
      <h2 class="card-title">Reset</h2>
      <div class="btn-row">
        <button class="btn" data-demo>Load demo data</button>
        <button class="btn danger" data-clear>Delete all customers</button>
      </div>
      <p class="sub">Demo data replaces customers and phases with a sample set. Settings are kept.</p>
    </div>`;
  el.querySelector('[data-export]').addEventListener('click', () => {
    download(`onboardingsuite-backup-${new Date().toISOString().slice(0, 10)}.json`, store.exportJSON());
    toast('Backup downloaded');
  });
  el.querySelector('[data-import]').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      if (!(await confirmDialog({ title: 'Replace all data?', message: `Importing “${file.name}” replaces every customer, phase and setting in this browser.`, confirmLabel: 'Import' }))) return;
      store.importJSON(text);
      toast('Backup imported');
    } catch (err) {
      toast(`Import failed: ${err.message}`, 'warning');
    } finally {
      e.target.value = '';
    }
  });
  el.querySelector('[data-demo]').addEventListener('click', async () => {
    if (await confirmDialog({ title: 'Load demo data?', message: 'This replaces your customers and phases with sample data.', confirmLabel: 'Load demo data' })) {
      store.loadDemo();
      toast('Demo data loaded');
    }
  });
  el.querySelector('[data-clear]').addEventListener('click', async () => {
    if (await confirmDialog({ title: 'Delete all customers?', message: 'Every onboarding, timeline, note and ticket link in this browser is permanently removed. Phases and settings are kept.', confirmLabel: 'Delete all' })) {
      store.clearAll();
      toast('All customers deleted');
    }
  });
}
