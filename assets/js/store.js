// State, persistence (localStorage) and all mutations.
import { uid, DAY } from './utils.js';

const KEY = 'onboardingsuite.v1';
const VERSION = 1;
let state = null;
const listeners = new Set();

export const CATEGORIES = {
  active: { label: 'In progress', hint: 'A normal working step on the path to go-live.' },
  waiting: { label: 'Blocked / waiting', hint: 'Work is stopped waiting on someone (sales, customer, internal).' },
  success: { label: 'Completed (live)', hint: 'Terminal: the customer is live. Stops the clock.' },
  failed: { label: 'Closed (not live)', hint: 'Terminal: onboarding ended without going live. Stops the clock.' },
};

export function defaultPhases() {
  const p = (name, color, category, targetDays, pauseSla, description) => ({
    id: uid('ph'), name, color, category, targetDays, pauseSla, description,
  });
  return [
    p('Received', '#64748b', 'active', 2, false, 'Onboarding request received from sales / signed order form.'),
    p('Kick-off Call', '#2563eb', 'active', 5, false, 'Kick-off call to gather requirements, contacts and timelines.'),
    p('Instance & Logins', '#0891b2', 'active', 3, false, 'Provision the instance / tenant and create user logins.'),
    p('Feature Enablement', '#7c3aed', 'active', 7, false, 'Enable and configure the purchased features and modules.'),
    p('Training Scheduled', '#c026d3', 'active', 7, false, 'Training sessions scheduled and delivered to customer users.'),
    p('Integrations', '#d97706', 'active', 14, false, 'Build and validate integrations (API, ERP, SSO, data imports).'),
    p('Monitoring', '#0d9488', 'active', 7, false, 'Hypercare: monitor early usage before the formal go-live.'),
    p('Go Live', '#16a34a', 'success', null, false, 'Customer is live in production.'),
    p('On Hold', '#94a3b8', 'waiting', null, true, 'Paused internally. SLA clock stopped.'),
    p('Pending at Sales', '#ea580c', 'waiting', 5, true, 'Waiting on the sales team (contract, scope, pricing).'),
    p('Need Sales Confirmation', '#f59e0b', 'waiting', 3, true, 'Requires sales confirmation before proceeding.'),
    p('Customer Paused', '#a8a29e', 'waiting', null, true, 'Customer asked to pause. SLA clock stopped.'),
    p('Failed to Launch', '#dc2626', 'failed', null, false, 'Onboarding closed without the customer going live.'),
  ];
}

export function defaultSettings() {
  return {
    orgName: 'Acme Customer Success',
    currentUser: 'Alex Morgan',
    targetDays: 45,
    atRiskPct: 80,
    stalledDays: 10,
    excludePausedFromSla: true,
    csms: ['Alex Morgan', 'Priya Shah', 'Diego Ramos', 'Hannah Lee'],
    cses: ['Harsha Varma', 'Nikhil Rao', 'Emma Wilson'],
    salesReps: ['Jordan Blake', 'Sam Carter', 'Maya Chen'],
    dashboard: defaultDashboard(),
    plans: ['Starter', 'Professional', 'Enterprise'],
    regions: ['North America', 'EMEA', 'APAC', 'LATAM'],
    zendesk: {
      subdomain: '',
      mode: 'link', // 'link' (open Zendesk + copy) | 'proxy' (POST to your own backend)
      proxyUrl: '',
      defaultPriority: 'normal',
      defaultType: 'task',
      defaultTags: 'onboarding',
      groupId: '',
    },
  };
}

/** Dashboard layout: ordered KPI ids and ordered widgets ({ id, size: 1 | 2 | 3 columns }). */
export function defaultDashboard() {
  return {
    kpis: ['open', 'onTrack', 'atRisk', 'overdue', 'blocked', 'live30', 'medianLive', 'onTime'],
    widgets: [
      { id: 'attention', size: 2 },
      { id: 'statusDonut', size: 1 },
      { id: 'byPhase', size: 1 },
      { id: 'loadCse', size: 1 },
      { id: 'byQuarter', size: 1 },
      { id: 'phaseDurations', size: 2 },
      { id: 'activity', size: 1 },
    ],
  };
}

export function saveDashboard(layout) {
  state.settings.dashboard = layout;
  commit();
}

function emptyState() {
  return { version: VERSION, settings: defaultSettings(), phases: defaultPhases(), customers: [], seeded: false };
}

// ---------- persistence ----------
export function load() {
  let raw = null;
  try {
    raw = JSON.parse(localStorage.getItem(KEY));
  } catch {}
  if (raw && raw.version) {
    state = normalize(raw);
  } else {
    state = emptyState();
    seedDemo(state);
    persist();
  }
  return state;
}

function normalize(s) {
  const base = emptyState();
  s.settings = { ...base.settings, ...(s.settings || {}) };
  delete s.settings.footerName; // footer name is no longer a setting
  s.settings.zendesk = { ...base.settings.zendesk, ...(s.settings.zendesk || {}) };
  const d = s.settings.dashboard;
  if (!d || !Array.isArray(d.kpis) || !Array.isArray(d.widgets)) s.settings.dashboard = defaultDashboard();
  s.phases = Array.isArray(s.phases) && s.phases.length ? s.phases : base.phases;
  s.customers = Array.isArray(s.customers) ? s.customers : [];
  s.customers.forEach((c) => {
    c.history ||= [];
    c.notes ||= [];
    c.tickets ||= [];
    c.tasks ||= [];
  });
  return s;
}

let storageError = null;
function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    storageError = null;
  } catch (e) {
    storageError = e;
  }
}
export const lastStorageError = () => storageError;

export const getState = () => state;
export const subscribe = (fn) => (listeners.add(fn), () => listeners.delete(fn));

function commit() {
  persist();
  listeners.forEach((fn) => fn(state));
}

// ---------- lookups ----------
export const phaseById = (id) => state.phases.find((p) => p.id === id);
export const customerById = (id) => state.customers.find((c) => c.id === id);
export const firstPhase = () => state.phases.find((p) => p.category === 'active') || state.phases[0];

// ---------- customers ----------
export function createCustomer(data) {
  const at = data.receivedAt || new Date().toISOString();
  const phaseId = data.phaseId || firstPhase().id;
  const c = {
    id: uid('cus'),
    name: data.name.trim(),
    accountId: data.accountId || '',
    plan: data.plan || '',
    region: data.region || '',
    csm: data.csm || '',
    cse: data.cse || '',
    salesRep: data.salesRep || '',
    contactName: data.contactName || '',
    contactEmail: data.contactEmail || '',
    priority: data.priority || 'medium',
    arr: Number(data.arr) || 0,
    targetDays: data.targetDays ? Number(data.targetDays) : null,
    description: data.description || '',
    receivedAt: at,
    phaseId,
    createdAt: new Date().toISOString(),
    history: [{ id: uid('h'), at, from: null, to: phaseId, by: state.settings.currentUser, comment: 'Onboarding request received' }],
    notes: [],
    tickets: [],
    tasks: [],
  };
  if (phaseById(phaseId)?.category === 'success') c.goLiveAt = at;
  state.customers.unshift(c);
  commit();
  return c;
}

export function updateCustomer(id, patch) {
  const c = customerById(id);
  if (!c) return;
  Object.assign(c, patch);
  // keep the first history entry aligned with the request-received date
  if (patch.receivedAt && c.history[0] && c.history[0].from == null) {
    const next = c.history[1];
    if (!next || new Date(patch.receivedAt) <= new Date(next.at)) c.history[0].at = patch.receivedAt;
  }
  commit();
}

export function deleteCustomer(id) {
  state.customers = state.customers.filter((c) => c.id !== id);
  commit();
}

/** Move a customer to a new phase. Returns an error string or null. */
export function changePhase(id, toPhaseId, { comment = '', at } = {}) {
  const c = customerById(id);
  if (!c) return 'Customer not found';
  if (c.phaseId === toPhaseId) return 'Customer is already in that phase';
  const when = at || new Date().toISOString();
  const last = c.history[c.history.length - 1];
  if (last && new Date(when) < new Date(last.at)) return 'Change date cannot be earlier than the previous phase change';
  if (new Date(when) > new Date(Date.now() + 60e3)) return 'Change date cannot be in the future';
  c.history.push({ id: uid('h'), at: when, from: c.phaseId, to: toPhaseId, by: state.settings.currentUser, comment });
  c.phaseId = toPhaseId;
  const cat = phaseById(toPhaseId)?.category;
  if (cat === 'success') c.goLiveAt = when;
  else delete c.goLiveAt;
  if (cat === 'failed') c.closedAt = when;
  else delete c.closedAt;
  commit();
  return null;
}

/** Undo the latest phase change (only if there is more than the initial entry). */
export function undoLastPhase(id) {
  const c = customerById(id);
  if (!c || c.history.length < 2) return;
  const last = c.history.pop();
  c.phaseId = last.from;
  delete c.goLiveAt;
  delete c.closedAt;
  const cat = phaseById(c.phaseId)?.category;
  if (cat === 'success') c.goLiveAt = c.history[c.history.length - 1].at;
  if (cat === 'failed') c.closedAt = c.history[c.history.length - 1].at;
  commit();
}

export function addNote(id, text) {
  const c = customerById(id);
  if (!c || !text.trim()) return;
  c.notes.unshift({ id: uid('n'), at: new Date().toISOString(), by: state.settings.currentUser, text: text.trim() });
  commit();
}
export function deleteNote(id, noteId) {
  const c = customerById(id);
  if (!c) return;
  c.notes = c.notes.filter((n) => n.id !== noteId);
  commit();
}

export function addTicket(id, t) {
  const c = customerById(id);
  if (!c) return;
  c.tickets.unshift({
    id: uid('t'),
    number: t.number || '',
    url: t.url || '',
    subject: t.subject || '',
    priority: t.priority || 'normal',
    status: t.status || 'open',
    phaseId: c.phaseId,
    createdAt: new Date().toISOString(),
    by: state.settings.currentUser,
    source: t.source || 'manual',
  });
  commit();
}
export function updateTicket(id, ticketId, patch) {
  const t = customerById(id)?.tickets.find((x) => x.id === ticketId);
  if (!t) return;
  Object.assign(t, patch);
  commit();
}
export function deleteTicket(id, ticketId) {
  const c = customerById(id);
  if (!c) return;
  c.tickets = c.tickets.filter((t) => t.id !== ticketId);
  commit();
}

export function addTask(id, title, due) {
  const c = customerById(id);
  if (!c || !title.trim()) return;
  c.tasks.push({ id: uid('k'), title: title.trim(), due: due || null, done: false, phaseId: c.phaseId });
  commit();
}
export function toggleTask(id, taskId) {
  const t = customerById(id)?.tasks.find((x) => x.id === taskId);
  if (!t) return;
  t.done = !t.done;
  t.doneAt = t.done ? new Date().toISOString() : null;
  commit();
}
export function deleteTask(id, taskId) {
  const c = customerById(id);
  if (!c) return;
  c.tasks = c.tasks.filter((t) => t.id !== taskId);
  commit();
}

// ---------- admin ----------
export function updateSettings(patch) {
  Object.assign(state.settings, patch);
  commit();
}
export function updateZendesk(patch) {
  Object.assign(state.settings.zendesk, patch);
  commit();
}

export function savePhase(phase) {
  const i = state.phases.findIndex((p) => p.id === phase.id);
  if (i >= 0) state.phases[i] = { ...state.phases[i], ...phase };
  else state.phases.push({ ...phase, id: uid('ph') });
  commit();
}
export function movePhase(id, dir) {
  const i = state.phases.findIndex((p) => p.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= state.phases.length) return;
  [state.phases[i], state.phases[j]] = [state.phases[j], state.phases[i]];
  commit();
}
export const phaseUsage = (id) => ({
  current: state.customers.filter((c) => c.phaseId === id).length,
  historic: state.customers.filter((c) => c.history.some((h) => h.to === id)).length,
});
/** Delete a phase; customers currently in it move to `reassignTo`. History keeps the old name. */
export function deletePhase(id, reassignTo) {
  const ph = phaseById(id);
  if (!ph) return;
  state.customers.forEach((c) => {
    c.history.forEach((h) => {
      if (h.to === id) h.toName = ph.name;
      if (h.from === id) h.fromName = ph.name;
    });
    if (c.phaseId === id && reassignTo) {
      c.history.push({ id: uid('h'), at: new Date().toISOString(), from: id, fromName: ph.name, to: reassignTo, by: state.settings.currentUser, comment: `Phase "${ph.name}" was removed by admin` });
      c.phaseId = reassignTo;
    }
  });
  state.archivedPhases = [...(state.archivedPhases || []), { ...ph, deletedAt: new Date().toISOString() }];
  state.phases = state.phases.filter((p) => p.id !== id);
  commit();
}
export function resetPhases() {
  state.phases = defaultPhases();
  state.customers = [];
  commit();
}

// ---------- data management ----------
export const exportJSON = () => JSON.stringify(state, null, 2);
export function importJSON(text) {
  const data = JSON.parse(text);
  if (!data || !Array.isArray(data.phases) || !Array.isArray(data.customers)) throw new Error('File is not an OnboardingSuite export');
  state = normalize({ ...data, version: VERSION });
  commit();
}
export function clearAll() {
  state.customers = [];
  state.seeded = true;
  commit();
}
export function loadDemo() {
  const s = state.settings;
  state = emptyState();
  state.settings = { ...s };
  seedDemo(state);
  commit();
}

// ---------- demo data ----------
function seedDemo(s) {
  s.seeded = true;
  const byName = Object.fromEntries(s.phases.map((p) => [p.name, p.id]));
  const now = Date.now();
  const iso = (daysAgo) => new Date(now - daysAgo * DAY).toISOString();
  const csm = s.settings.csms;
  const reps = s.settings.salesReps;
  const cses = s.settings.cses || [];
  // [name, plan, region, priority, arr, receivedDaysAgo, [[phase, daysAfterReceived], ...]]
  const demo = [
    ['Northwind Logistics', 'Enterprise', 'North America', 'high', 120000, 62, [['Kick-off Call', 2], ['Instance & Logins', 6], ['Feature Enablement', 9], ['Training Scheduled', 15], ['Integrations', 21], ['Monitoring', 38], ['Go Live', 44]]],
    ['Bluepeak Furniture', 'Professional', 'North America', 'medium', 36000, 51, [['Kick-off Call', 1], ['Instance & Logins', 4], ['Feature Enablement', 7], ['Training Scheduled', 12], ['Monitoring', 25], ['Go Live', 31]]],
    ['Harbor Freight Partners', 'Enterprise', 'EMEA', 'high', 150000, 58, [['Kick-off Call', 3], ['Instance & Logins', 8], ['Feature Enablement', 12], ['Integrations', 20], ['Pending at Sales', 36], ['Integrations', 44]]],
    ['Greenleaf Appliances', 'Professional', 'North America', 'medium', 42000, 52, [['Kick-off Call', 2], ['Instance & Logins', 5], ['Feature Enablement', 9], ['Training Scheduled', 18], ['Integrations', 24]]],
    ['Orbit Home Delivery', 'Starter', 'APAC', 'low', 12000, 9, [['Kick-off Call', 2], ['Instance & Logins', 6]]],
    ['Summit Medical Supply', 'Enterprise', 'North America', 'critical', 210000, 33, [['Kick-off Call', 1], ['Need Sales Confirmation', 4], ['Instance & Logins', 9], ['Feature Enablement', 13], ['Training Scheduled', 22]]],
    ['Coastal Beverage Co.', 'Professional', 'LATAM', 'medium', 30000, 47, [['Kick-off Call', 3], ['Instance & Logins', 7], ['Customer Paused', 12]]],
    ['Redwood Mattress', 'Starter', 'North America', 'low', 9000, 3, []],
    ['Vertex Building Materials', 'Enterprise', 'EMEA', 'high', 175000, 28, [['Kick-off Call', 2], ['Instance & Logins', 5], ['Feature Enablement', 8], ['Integrations', 14]]],
    ['Lumen Electronics', 'Professional', 'APAC', 'medium', 48000, 75, [['Kick-off Call', 4], ['Instance & Logins', 10], ['Pending at Sales', 16], ['Failed to Launch', 60]]],
    ['Prairie Grocers', 'Professional', 'North America', 'high', 54000, 19, [['Kick-off Call', 1], ['Instance & Logins', 3], ['Feature Enablement', 6], ['Training Scheduled', 11]]],
    ['Atlas Office Systems', 'Enterprise', 'North America', 'high', 98000, 90, [['Kick-off Call', 2], ['Instance & Logins', 5], ['Feature Enablement', 10], ['Training Scheduled', 16], ['Integrations', 22], ['Monitoring', 34], ['Go Live', 39]]],
    ['Brightside Pharmacy', 'Starter', 'EMEA', 'medium', 15000, 14, [['Kick-off Call', 2], ['On Hold', 6]]],
    ['Ironclad Tools', 'Professional', 'North America', 'medium', 40000, 36, [['Kick-off Call', 2], ['Instance & Logins', 6], ['Feature Enablement', 10], ['Training Scheduled', 15], ['Integrations', 20], ['Monitoring', 33]]],
    ['Silverline Movers', 'Starter', 'North America', 'low', 11000, 6, [['Kick-off Call', 3]]],
    ['Polar Water Delivery', 'Professional', 'EMEA', 'medium', 33000, 120, [['Kick-off Call', 3], ['Instance & Logins', 7], ['Feature Enablement', 12], ['Training Scheduled', 20], ['Integrations', 30], ['Monitoring', 48], ['Go Live', 55]]],
    ['Canyon Outdoor Gear', 'Enterprise', 'APAC', 'high', 132000, 24, [['Kick-off Call', 2], ['Instance & Logins', 6], ['Feature Enablement', 11], ['Need Sales Confirmation', 18]]],
    ['Maple & Co. Interiors', 'Professional', 'North America', 'medium', 28000, 150, [['Kick-off Call', 2], ['Instance & Logins', 6], ['Feature Enablement', 10], ['Training Scheduled', 17], ['Monitoring', 28], ['Go Live', 35]]],
    ['Keystone Appliance Group', 'Enterprise', 'North America', 'high', 160000, 215, [['Kick-off Call', 2], ['Instance & Logins', 6], ['Feature Enablement', 11], ['Training Scheduled', 19], ['Integrations', 26], ['Monitoring', 44], ['Go Live', 52]]],
    ['Driftwood Home Goods', 'Starter', 'EMEA', 'low', 10000, 290, [['Kick-off Call', 2], ['Instance & Logins', 4], ['Feature Enablement', 7], ['Training Scheduled', 11], ['Go Live', 18]]],
    ['Granite Peak Builders', 'Professional', 'North America', 'medium', 38000, 340, [['Kick-off Call', 3], ['Instance & Logins', 7], ['Feature Enablement', 12], ['Training Scheduled', 20], ['Integrations', 27], ['Monitoring', 41], ['Go Live', 47]]],
    ['Sunrise Office Furniture', 'Professional', 'APAC', 'medium', 31000, 410, [['Kick-off Call', 2], ['Instance & Logins', 9], ['Customer Paused', 15], ['Feature Enablement', 40], ['Training Scheduled', 46], ['Go Live', 58]]],
  ];
  const comments = {
    'Kick-off Call': 'Kick-off scheduled with customer stakeholders',
    'Instance & Logins': 'Requirements captured; provisioning instance',
    'Feature Enablement': 'Logins delivered; configuring features',
    'Training Scheduled': 'Admin + dispatcher training booked',
    Integrations: 'Starting API / ERP integration work',
    Monitoring: 'Integrations validated, entering hypercare',
    'Go Live': 'Customer signed off — live in production',
    'Pending at Sales': 'Scope change requested — waiting on sales',
    'Need Sales Confirmation': 'Module count differs from order form, confirming with sales',
    'Customer Paused': 'Customer paused onboarding for peak season',
    'On Hold': 'Waiting on customer IT resources',
    'Failed to Launch': 'Customer did not proceed; closed out',
  };
  s.customers = demo.map((d, i) => {
    const [name, plan, region, priority, arr, ago, steps] = d;
    const receivedAt = iso(ago);
    const history = [{ id: uid('h'), at: receivedAt, from: null, to: byName['Received'], by: reps[i % reps.length], comment: 'Order form signed, onboarding request created' }];
    let cur = byName['Received'];
    steps.forEach(([ph, after]) => {
      const at = iso(ago - after + (i % 3) * 0.13);
      history.push({ id: uid('h'), at, from: cur, to: byName[ph], by: csm[i % csm.length], comment: comments[ph] || '' });
      cur = byName[ph];
    });
    const slug = name.toLowerCase().replace(/[^a-z]+/g, '');
    const c = {
      id: uid('cus'), name, accountId: `ACC-${1040 + i}`, plan, region, priority, arr,
      csm: csm[i % csm.length], cse: cses.length ? cses[(i * 2 + 1) % cses.length] : '', salesRep: reps[i % reps.length],
      contactName: ['Taylor Reed', 'Morgan Diaz', 'Casey Brooks', 'Jamie Patel', 'Riley Nguyen'][i % 5],
      contactEmail: `ops@${slug.slice(0, 14)}.example.com`,
      targetDays: plan === 'Enterprise' ? 60 : plan === 'Starter' ? 21 : null,
      description: `${plan} onboarding for ${name}.`,
      receivedAt, phaseId: cur, createdAt: receivedAt, history, notes: [], tickets: [], tasks: [],
    };
    const curCat = s.phases.find((p) => p.id === cur)?.category;
    if (curCat === 'success') c.goLiveAt = history[history.length - 1].at;
    if (curCat === 'failed') c.closedAt = history[history.length - 1].at;
    if (i % 4 === 0) c.notes.push({ id: uid('n'), at: iso(Math.max(0, ago - 3)), by: c.csm, text: 'Customer wants go-live before end of quarter. Weekly status call every Tuesday.' });
    if (i % 3 === 0 && steps.length > 1) c.tickets.push({ id: uid('t'), number: String(48210 + i * 7), url: '', subject: `[Onboarding] ${name} – instance provisioning`, priority: 'normal', status: i % 2 ? 'solved' : 'open', phaseId: byName['Instance & Logins'], createdAt: iso(Math.max(0, ago - 5)), by: c.csm, source: 'demo' });
    if (curCat === 'active') {
      c.tasks.push({ id: uid('k'), title: 'Send weekly status summary', due: iso(-2), done: false, phaseId: cur });
      c.tasks.push({ id: uid('k'), title: 'Confirm customer admin users', due: iso(3), done: true, phaseId: cur, doneAt: iso(2) });
    }
    return c;
  });
}
