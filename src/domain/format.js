// Small formatting helpers. No business rules in here.

const finite = (n) => n !== null && n !== undefined && String(n).trim() !== '' && Number.isFinite(Number(n));

export const money = (n) => (finite(n) ? '$' + Math.round(Number(n)).toLocaleString('en-US') : '—');

export const title = (x) =>
  String(x || '')
    .toLowerCase()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase());

/** "PLYMOUTH|MN" -> "Plymouth MN" */
export function place(x) {
  const p = String(x || '').split('|');
  return p.length === 2 ? title(p[0].trim()) + ' ' + p[1].trim().toUpperCase() : String(x || '');
}

/** ISO timestamp -> "Fri 21 Aug 18:00 UTC" */
export function whenUtc(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return String(iso || '');
  const D = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const z = (n) => (n < 10 ? '0' : '') + n;
  return `${D[d.getUTCDay()]} ${d.getUTCDate()} ${M[d.getUTCMonth()]} ${z(d.getUTCHours())}:${z(d.getUTCMinutes())} UTC`;
}

/** minutes -> "1 h 59 min 42 s" */
export function duration(minutes) {
  if (minutes <= 0) return '0 min';
  const t = Math.floor(minutes * 60);
  const h = Math.floor(t / 3600);
  const mi = Math.floor((t % 3600) / 60);
  const se = t % 60;
  return (h ? h + ' h ' : '') + mi + ' min ' + (se < 10 ? '0' : '') + se + ' s';
}

/** Replace {placeholders}. Unknown placeholders are left as they are. */
export const fill = (template, vars) =>
  String(template).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

export const pct1 = (n) => (finite(n) ? Number(n).toFixed(1) + '%' : '—');
