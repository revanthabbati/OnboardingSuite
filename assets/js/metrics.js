// SLA / timeline calculations. Pure functions over state.
import { DAY, ts } from './utils.js';

export const HEALTH = {
  'on-track': { label: 'On track', tone: 'good', icon: 'check' },
  'at-risk': { label: 'At risk', tone: 'warning', icon: 'alert' },
  overdue: { label: 'Overdue', tone: 'critical', icon: 'clock' },
  paused: { label: 'Paused', tone: 'neutral', icon: 'pause' },
  live: { label: 'Live on time', tone: 'good', icon: 'rocket' },
  'live-late': { label: 'Live (late)', tone: 'serious', icon: 'rocket' },
  failed: { label: 'Failed to launch', tone: 'critical', icon: 'x' },
};

export function phaseName(state, id, fallback) {
  return state.phases.find((p) => p.id === id)?.name || fallback || 'Removed phase';
}

/** Ordered phase segments for a customer, each with its duration. */
export function segments(c, state, now = Date.now()) {
  const pm = new Map(state.phases.map((p) => [p.id, p]));
  const hist = [...c.history].sort((a, b) => ts(a.at) - ts(b.at));
  return hist.map((e, i) => {
    const phase = pm.get(e.to) || { id: e.to, name: e.toName || 'Removed phase', color: '#9ca3af', category: 'active', pauseSla: false };
    const start = ts(e.at);
    const next = hist[i + 1];
    const terminal = phase.category === 'success' || phase.category === 'failed';
    const end = next ? ts(next.at) : terminal ? start : now;
    const days = Math.max(0, (end - start) / DAY);
    return {
      entry: e,
      phase,
      start,
      end,
      days,
      current: !next,
      terminal,
      overTarget: !!phase.targetDays && !terminal && days > phase.targetDays,
    };
  });
}

export function customerMetrics(c, state, now = Date.now()) {
  const s = state.settings;
  const segs = segments(c, state, now);
  const cur = segs[segs.length - 1];
  const phase = cur?.phase;
  const start = ts(c.receivedAt);
  const endAt = cur && cur.terminal ? cur.start : now;
  const elapsed = Math.max(0, (endAt - start) / DAY);
  const paused = s.excludePausedFromSla ? segs.filter((g) => g.phase.pauseSla).reduce((a, g) => a + g.days, 0) : 0;
  const active = Math.max(0, elapsed - paused);
  const target = Number(c.targetDays) || Number(s.targetDays) || 45;
  const pct = target ? (active / target) * 100 : 0;
  const atRisk = Number(s.atRiskPct) || 80;
  const targetDate = start + (target + paused) * DAY;
  const daysLeft = target - active;

  let health;
  if (phase?.category === 'success') health = active <= target ? 'live' : 'live-late';
  else if (phase?.category === 'failed') health = 'failed';
  else if (phase?.pauseSla && s.excludePausedFromSla) health = active > target ? 'overdue' : 'paused';
  else if (active > target) health = 'overdue';
  else if (pct >= atRisk) health = 'at-risk';
  else health = 'on-track';

  // progress through the main path (active + success phases in configured order)
  const path = state.phases.filter((p) => p.category === 'active' || p.category === 'success');
  let pathIdx = path.findIndex((p) => p.id === phase?.id);
  if (pathIdx < 0) {
    // waiting / failed phase: show the furthest main-path phase reached
    segs.forEach((g) => {
      const k = path.findIndex((p) => p.id === g.phase.id);
      if (k > pathIdx) pathIdx = k;
    });
  }
  const progress = phase?.category === 'success' ? 100 : path.length > 1 ? Math.round((Math.max(0, pathIdx) / (path.length - 1)) * 100) : 0;

  const currentDays = cur ? cur.days : 0;
  const stalled = !cur?.terminal && currentDays >= (Number(s.stalledDays) || 10);
  const phaseOverdue = !!cur?.overTarget;
  const lastActivity = Math.max(
    ...c.history.map((h) => ts(h.at)),
    ...c.notes.map((n) => ts(n.at)),
    ...c.tickets.map((t) => ts(t.createdAt)),
    start,
  );

  return {
    segs, phase, elapsed, paused, active, target, pct, health, targetDate, daysLeft,
    progress, pathIdx, currentDays, stalled, phaseOverdue, lastActivity,
    isOpen: !(phase?.category === 'success' || phase?.category === 'failed'),
    goLiveAt: phase?.category === 'success' ? cur.start : null,
  };
}

/** Cached metrics for every customer — call once per render. */
export function allMetrics(state, now = Date.now()) {
  const m = new Map();
  state.customers.forEach((c) => m.set(c.id, customerMetrics(c, state, now)));
  return m;
}

/** Average days spent in each phase across all customers (completed visits only + current). */
export function phaseDurations(state, metrics) {
  const acc = new Map(state.phases.map((p) => [p.id, { phase: p, total: 0, n: 0, over: 0 }]));
  state.customers.forEach((c) => {
    metrics.get(c.id).segs.forEach((g) => {
      const a = acc.get(g.phase.id);
      if (!a || g.terminal) return;
      a.total += g.days;
      a.n += 1;
      if (g.overTarget) a.over += 1;
    });
  });
  return [...acc.values()].filter((a) => a.n).map((a) => ({ ...a, avg: a.total / a.n }));
}

export function median(arr) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
