import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { Space } from '../src/finance/types';
import type { FinanceRecord, RecordInput } from '../src/finance/record-types';
export const recordBehavior = { status: 200, unknownAfterCommit: false, delay: null as null | (() => Promise<void>) };
export const recordCalls: { config: InternalAxiosRequestConfig; body: Record<string, unknown> }[] = [];
export const records = new Map<string, FinanceRecord[]>();
export const recordSpaces = new Map<string, Space>();
const attempts = new Map<string, { fingerprint: string; record: FinanceRecord }>();
let sequence = 0;
export function resetFinanceRecords() { recordBehavior.status = 200; recordBehavior.unknownAfterCommit = false; recordBehavior.delay = null; recordCalls.length = 0; records.clear(); recordSpaces.clear(); attempts.clear(); sequence = 0; }
export const recordRoute = (config: InternalAxiosRequestConfig) => /\/(expenses|incomes|categories)(\/|$)/.test(config.url!) || config.method === 'post' && config.url!.endsWith('/space');
export async function financeRecordResponse(config: InternalAxiosRequestConfig, space: Space, user: string, category: string) {
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data ?? {}; recordCalls.push({ config, body });
  if (recordBehavior.delay) await recordBehavior.delay();
  let status = recordBehavior.status; let data: unknown;
  const url = config.url!; const method = config.method ?? 'get';
  const fail = (code: number) => { const response = { config, status: code, statusText: '', headers: {}, data: {} }; throw new AxiosError('synthetic record failure', 'ERR_BAD_RESPONSE', config, undefined, response); };
  if (status !== 200) return fail(status);
  if (url.endsWith('/space') && method === 'post') {
    data = { ...space, currencyCode: body.currencyCode, reportTimeZone: body.reportTimeZone }; recordSpaces.set(url, data as Space); status = 201;
  } else if (url.endsWith('/categories')) {
    data = { items: [{ id: category, spaceId: space.id, code: 'GROCERIES', name: null, isArchived: false }], page: config.params.page, pageSize: config.params.pageSize, totalCount: 1 };
  } else {
    const kind = url.includes('/expenses') ? 'expenses' : 'incomes'; const key = space.id + ':' + kind; const rows = records.get(key) ?? []; records.set(key, rows);
    const id = url.split('/').at(-1)!;
    if (method === 'post') {
      const { clientRequestId, ...input } = body; const attemptKey = key + ':' + user + ':' + clientRequestId;
      const previous = attempts.get(attemptKey); if (previous && previous.fingerprint !== JSON.stringify(input)) return fail(409);
      const r = previous?.record ?? { ...input as RecordInput, id: `eeeeeeee-eeee-4eee-8eee-${String(++sequence).padStart(12,'0')}`, spaceId: space.id,
        createdByUserId: user, concurrencyToken: 'AAAAAAAAAAE=', createdAtUtc: '2026-12-05T10:00:00Z', updatedAtUtc: '2026-12-05T10:00:00Z', revision: 1 } as FinanceRecord;
      if (!previous) { rows.push(r); attempts.set(attemptKey, { fingerprint: JSON.stringify(input), record: r }); }
      data = r; status = 201;
      if (recordBehavior.unknownAfterCommit) { recordBehavior.unknownAfterCommit = false; throw new AxiosError('synthetic timeout', 'ECONNABORTED', config); }
    } else if (method === 'put') {
      const r = rows.find(x => x.id === id); if (!r) return fail(404);
      if (config.headers.get('If-Match') !== '"' + r.concurrencyToken + '"') return fail(409);
      Object.assign(r, body, { concurrencyToken: 'AAAAAAAAAAI=', revision: r.revision + 1 }); data = r;
    } else if (id !== kind) { data = rows.find(x => x.id === id); if (!data) return fail(404); }
    else {
      const filtered = rows.filter(r => { const d = 'occurredOn' in r ? r.occurredOn : r.receivedOn; return d >= config.params.fromDate && d < config.params.toDateExclusive; });
      const page = config.params.page; const size = config.params.pageSize;
      data = { items: filtered.slice((page - 1) * size, page * size), page, pageSize: size, totalCount: filtered.length };
    }
  }
  return { config, status, statusText: '', headers: {}, data };
}
