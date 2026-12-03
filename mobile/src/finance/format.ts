import type { ReportRange } from './types';
export function exactMoney(value: string, currency: string, locale: 'tr' | 'en') {
  const negative = value.startsWith('-'); const [integer, fraction] = value.replace(/^-/, '').split('.');
  return `${negative ? '−' : ''}${integer.replace(/\B(?=(\d{3})+(?!\d))/g, locale === 'tr' ? '.' : ',')}${fraction ? (locale === 'tr' ? ',' : '.') + fraction : ''} ${currency}`;
}
export function dateValid(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number); if (y < 2000 || y > 9998 || m < 1 || m > 12) return false;
  return d >= 1 && d <= new Date(y, m, 0).getDate();
}
export function rangeValid(r: ReportRange) {
  if (!dateValid(r.fromDate) || !dateValid(r.toDateExclusive) || r.toDateExclusive <= r.fromDate) return false;
  const [fy, fm, fd] = r.fromDate.split('-').map(Number); const [ty, tm, td] = r.toDateExclusive.split('-').map(Number);
  const months = (ty - fy) * 12 + tm - fm;
  const last = Math.min(fd, new Date(ty, tm, 0).getDate()); return months < 36 || months === 36 && td <= last;
}
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function calendarRange(months = 12, now = new Date()): ReportRange {
  return { fromDate: iso(new Date(now.getFullYear(), now.getMonth() - months + 1, 1)), toDateExclusive: iso(new Date(now.getFullYear(), now.getMonth() + 1, 1)) };
}
// Approximation is exclusively geometry. Exact labels/tables never read this result.
export function barFraction(value: string, maximum: number) { return maximum > 0 ? Math.min(1, Math.abs(Number(value)) / maximum) : 0; }
