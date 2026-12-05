import type { AxiosInstance } from 'axios';
import { z } from 'zod';
import { AuthError } from '../auth/errors';
import { http, session } from '../lib/http';
import { FinanceError } from './api';
import { spaceSchema, type FinanceScope, type ReportRange, type Space } from './types';
import { categorySchema, expenseSchema, incomeSchema, pageSchema, type Category, type FinanceRecord, type RecordInput, type RecordKind, type RecordPage } from './record-types';

export const financeRoot = (scope: FinanceScope) => scope.kind === 'Personal' ? '/api/me/finance' : `/api/households/${encodeURIComponent(scope.householdId)}/finance`;
export function createFinanceRecordsApi(client: AxiosInstance, epoch: () => number) {
  async function checked<T>(work: () => Promise<{ data: unknown; status: number }>, schema: z.ZodType<T>, allowed: number[]) {
    const started = epoch();
    try {
      const result = await work(); if (started !== epoch()) throw new FinanceError(undefined, true);
      const parsed = schema.safeParse(result.data);
      if (!allowed.includes(result.status) || !parsed.success) throw new FinanceError(502);
      return parsed.data;
    } catch (e) {
      if (started !== epoch()) throw new FinanceError(undefined, true);
      throw e instanceof FinanceError ? e : new FinanceError(e instanceof AuthError ? e.status : undefined);
    }
  }
  const schema = (kind: RecordKind, space: Space, id?: string): z.ZodType<FinanceRecord> => {
    const selected: z.ZodType<FinanceRecord> = kind === 'expenses' ? expenseSchema : incomeSchema;
    return selected.refine(r => r.spaceId === space.id && r.currencyCode === space.currencyCode && (!id || r.id === id));
  };
  const written = (kind: RecordKind, space: Space, input: RecordInput, id?: string) => schema(kind, space, id).refine(r =>
    Object.entries(input).every(([key, value]) => {
      const expected = key === 'description' || key === 'sourceLabel' ? typeof value === 'string' ? value.trim() || null : value : value;
      return (r as unknown as Record<string, unknown>)[key] === expected;
    }));
  return {
    setup: (scope: FinanceScope, currencyCode: string, reportTimeZone: string) => checked(
      () => client.post(financeRoot(scope) + '/space', { currencyCode, reportTimeZone }),
      spaceSchema.refine(s => s.currencyCode === currencyCode && s.reportTimeZone === reportTimeZone && (scope.kind === 'Personal' ? s.userId === scope.userId && s.householdId === null : s.householdId === scope.householdId && s.userId === null)), [201]),
    async categories(scope: FinanceScope, space: Space, signal?: AbortSignal): Promise<Category[]> {
      const result: Category[] = [];
      for (let page = 1; page <= 50; page++) {
        const data = await checked(() => client.get(financeRoot(scope) + '/categories', { params: { page, pageSize: 100, includeInactive: true }, signal }),
          pageSchema(categorySchema).refine(p => p.page === page && p.pageSize === 100 && p.items.every(c => c.spaceId === space.id)), [200]);
        result.push(...data.items); if (page * data.pageSize >= data.totalCount) return result;
      }
      throw new FinanceError(502); // Never silently offer a truncated category list.
    },
    list: (scope: FinanceScope, space: Space, kind: RecordKind, range: ReportRange, page: number, signal?: AbortSignal): Promise<RecordPage> => checked(
      () => client.get(financeRoot(scope) + '/' + kind, { params: { ...range, page, pageSize: 20, includeInactive: true }, signal }),
      pageSchema(schema(kind, space)).refine(p => p.page === page && p.pageSize === 20 && p.items.every(r => { const d = 'occurredOn' in r ? r.occurredOn : r.receivedOn; return d >= range.fromDate && d < range.toDateExclusive; })), [200]),
    detail: (scope: FinanceScope, space: Space, kind: RecordKind, id: string) => checked(() => client.get(financeRoot(scope) + '/' + kind + '/' + encodeURIComponent(id)), schema(kind, space, id), [200]),
    create: (scope: FinanceScope, space: Space, kind: RecordKind, input: RecordInput, clientRequestId: string): Promise<FinanceRecord> => checked(
      () => client.post(financeRoot(scope) + '/' + kind, { ...input, clientRequestId }), written(kind, space, input), [201]),
    update: (scope: FinanceScope, space: Space, kind: RecordKind, id: string, input: RecordInput, token: string): Promise<FinanceRecord> => {
      if (!/^[A-Za-z0-9+/]{11}=$/.test(token)) return Promise.reject(new FinanceError(400));
      return checked(() => client.put(financeRoot(scope) + '/' + kind + '/' + encodeURIComponent(id), input, { headers: { 'If-Match': '"' + token + '"' } }), written(kind, space, input, id), [200]);
    },
  };
}
export const financeRecordsApi = createFinanceRecordsApi(http, session.epoch);
