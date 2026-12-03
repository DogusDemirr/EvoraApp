import { taskCopy as c } from './copy';
import { formatDateTime } from '../i18n/runtime';
const pad = (v: number) => String(v).padStart(2, '0');
export function localFields(utc: string | null) {
  if (!utc) return { date: '', time: '' };
  const d = new Date(utc); return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}
export function localToUtc(date: string, time: string): string | null | undefined {
  if (!date && !time) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return undefined;
  const [y, m, day] = date.split('-').map(Number); const [h, min] = time.split(':').map(Number);
  if (y < 2000 || y > 9998 || m < 1 || m > 12 || day < 1 || h > 23 || min > 59) return undefined;
  const d = new Date(y, m - 1, day, h, min);
  if (d.getFullYear() !== y || d.getMonth() !== m - 1 || d.getDate() !== day || d.getHours() !== h || d.getMinutes() !== min || d.getUTCFullYear() < 2000 || d.getUTCFullYear() > 9998) return undefined;
  // Reject ambiguous fall-back wall times instead of silently choosing one offset.
  const offsets = new Set<number>();
  for (let hour = -36; hour <= 36; hour++) offsets.add(new Date(d.getTime() + hour * 3_600_000).getTimezoneOffset());
  for (const offset of offsets) {
    const other = new Date(Date.UTC(y, m - 1, day, h, min) + offset * 60_000);
    if (other.getTime() === d.getTime()) continue;
    if (other.getFullYear() === y && other.getMonth() === m - 1 && other.getDate() === day && other.getHours() === h && other.getMinutes() === min) return undefined;
  }
  return d.toISOString();
}
export const formatTaskDate = (utc: string | null) => utc ? formatDateTime(utc) : c.noDue;
export function localDayEnd(now = new Date()) { const d = new Date(now); d.setHours(23, 59, 59, 999); return d.toISOString(); }
export function resolveTaskDue(fields: { date: string; time: string }, knownUtc?: string | null, knownFields = localFields(knownUtc ?? null)) {
  return knownUtc && fields.date === knownFields.date && fields.time === knownFields.time ? knownUtc : localToUtc(fields.date, fields.time);
}
