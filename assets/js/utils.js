// Shared helpers: ids, escaping, dates, formatting, files.
export const DAY = 86400000;

export const uid = (p = 'id') =>
  `${p}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export const ts = (d) => (d instanceof Date ? d.getTime() : new Date(d).getTime());

export const fmtDate = (iso) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—';

export const fmtDateTime = (iso) =>
  iso
    ? new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
    : '—';

export function fmtDays(d) {
  if (d == null || isNaN(d)) return '—';
  if (d < 1) {
    const h = Math.round(d * 24);
    return h < 1 ? '<1h' : `${h}h`;
  }
  return `${Math.round(d)}d`;
}

export function relTime(iso) {
  const diff = Date.now() - ts(iso);
  const abs = Math.abs(diff);
  const fut = diff < 0;
  let out;
  if (abs < 60e3) out = 'just now';
  else if (abs < 3600e3) out = `${Math.round(abs / 60e3)}m`;
  else if (abs < DAY) out = `${Math.round(abs / 3600e3)}h`;
  else if (abs < 30 * DAY) out = `${Math.round(abs / DAY)}d`;
  else if (abs < 365 * DAY) out = `${Math.round(abs / (30 * DAY))}mo`;
  else out = `${(abs / (365 * DAY)).toFixed(1)}y`;
  if (out === 'just now') return out;
  return fut ? `in ${out}` : `${out} ago`;
}

const pad = (n) => String(n).padStart(2, '0');
export function toInputDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function toInputDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${toInputDate(iso)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
/** yyyy-mm-dd (local) → ISO; keeps time of day at 09:00 local so day math is stable. */
export function fromInputDate(str) {
  if (!str) return null;
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d, 9, 0, 0).toISOString();
}
export function fromInputDateTime(str) {
  if (!str) return null;
  const d = new Date(str);
  return isNaN(d) ? null : d.toISOString();
}

export function initials(name = '') {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
}

export function download(filename, text, type = 'application/json') {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 0);
}

export function toCSV(rows) {
  const cell = (v) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(',')).join('\n');
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {}
    ta.remove();
    return ok;
  }
}

export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** Readable text color (dark/light) for a given hex background. */
export function contrastText(hex = '#888888') {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const L = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return L > 0.6 ? '#1a1d24' : '#ffffff';
}

/** Calendar quarter of a date: { key: '2026-3', label: 'Q3 2026', start } — key sorts chronologically. */
export function quarterOf(iso) {
  const d = new Date(iso);
  const q = Math.floor(d.getMonth() / 3) + 1;
  return { key: `${d.getFullYear()}-${q}`, label: `Q${q} ${d.getFullYear()}`, start: new Date(d.getFullYear(), (q - 1) * 3, 1).getTime() };
}
