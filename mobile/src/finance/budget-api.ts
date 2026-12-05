import type { AxiosInstance } from 'axios';
import { z } from 'zod';
import { http, session } from '../lib/http';
import { AuthError } from '../auth/errors';
import { FinanceError } from './api';
import { financeRoot } from './records-api';
import { pageSchema } from './record-types';
import { budgetComparisonSchema, budgetHistorySchema, budgetInputSchema, budgetSchema, type BudgetInput } from './budget-types';
import type { FinanceScope, ReportRange, Space } from './types';

export class BudgetError extends FinanceError {
  constructor(status?: number, stale = false, public readonly code?: string) { super(status, stale); this.name = 'BudgetError'; }
}
// Keep 401 outside validateStatus so the existing single-flight refresh/retry
// interceptor remains authoritative. Retain only fixed finance machine codes.
const config = { validateStatus: (status: number) => status >= 200 && status < 300 || [400, 403, 404, 409, 429, 500, 503].includes(status) };
export function createBudgetApi(client: AxiosInstance, epoch: () => number) {
  async function checked<T>(work: () => Promise<{ data: unknown; status: number }>, schema: z.ZodType<T>, expected: number) {
    const start = epoch();
    try {
      const r = await work(); if (start !== epoch()) throw new BudgetError(undefined, true);
      if (r.status !== expected) {
        const code = z.object({ code: z.string().regex(/^finance\.[a-z_]{1,64}$/) }).safeParse(r.data);
        throw new BudgetError(r.status >= 400 ? r.status : 502, false, code.success ? code.data.code : undefined);
      }
      const result = schema.safeParse(r.status === 204 ? undefined : r.data);
      if (!result.success) throw new BudgetError(502); return result.data;
    } catch (e) {
      if (start !== epoch()) throw new BudgetError(undefined, true);
      throw e instanceof BudgetError ? e : new BudgetError(e instanceof AuthError ? e.status : undefined);
    }
  }
  const row = (space: Space, id?: string) => budgetSchema.refine(b => b.spaceId === space.id && b.currencyCode === space.currencyCode && (!id || b.id === id));
  const written = (space: Space, input: BudgetInput, id?: string) => row(space, id).refine(b => Object.entries(input).every(([key, v]) => (b as unknown as Record<string, unknown>)[key] === v));
  function match(token: string) { if (!/^[A-Za-z0-9+/]{11}=$/.test(token)) throw new BudgetError(400); return { ...config, headers: { 'If-Match': '"' + token + '"' } }; }
  return {
    list: (scope: FinanceScope, space: Space, range: ReportRange, page: number, includeInactive: boolean, signal?: AbortSignal) => checked(
      () => client.get(financeRoot(scope) + '/budgets', { ...config, params: { ...range, page, pageSize: 20, includeInactive }, signal }),
      pageSchema(row(space)).refine(p => p.page === page && p.pageSize === 20 && p.items.every(b => b.periodStart >= range.fromDate && b.periodStart < range.toDateExclusive && (includeInactive || b.isActive))), 200),
    detail: (scope: FinanceScope, space: Space, id: string, signal?: AbortSignal) => checked(() => client.get(financeRoot(scope) + '/budgets/' + encodeURIComponent(id), { ...config, signal }), row(space, id), 200),
    create: (scope: FinanceScope, space: Space, input: BudgetInput, clientRequestId: string) => {
      if (input.currencyCode !== space.currencyCode || !budgetInputSchema.safeParse(input).success || !z.uuid().safeParse(clientRequestId).success) return Promise.reject(new BudgetError(400));
      return checked(() => client.post(financeRoot(scope) + '/budgets', { ...input, clientRequestId }, config), written(space, input), 201);
    },
    update: (scope: FinanceScope, space: Space, id: string, input: BudgetInput, token: string) => {
      if (input.currencyCode !== space.currencyCode || !budgetInputSchema.safeParse(input).success) return Promise.reject(new BudgetError(400));
      return checked(() => client.put(financeRoot(scope) + '/budgets/' + encodeURIComponent(id), input, match(token)), written(space, input, id), 200);
    },
    deactivate: (scope: FinanceScope, id: string, token: string) => checked(() => client.delete(financeRoot(scope) + '/budgets/' + encodeURIComponent(id), match(token)), z.undefined(), 204),
    history: (scope: FinanceScope, space: Space, id: string, page: number, signal?: AbortSignal) => checked(
      () => client.get(financeRoot(scope) + '/budgets/' + encodeURIComponent(id) + '/history', { ...config, params: { page, pageSize: 20 }, signal }),
      pageSchema(budgetHistorySchema).refine(p => p.page === page && p.pageSize === 20 && p.items.every(h => h.entityId === id)), 200),
    comparison: (scope: FinanceScope, space: Space, range: ReportRange, signal?: AbortSignal) => checked(
      () => client.get(financeRoot(scope) + '/reports/budget-comparison', { ...config, params: { ...range, currencyCode: space.currencyCode }, signal }),
      z.object({ meta: z.object({ spaceId: z.literal(space.id), currencyCode: z.literal(space.currencyCode), scopeKind: z.literal(scope.kind),
        userId: z.string().nullable(), householdId: z.string().nullable(), fromDate: z.literal(range.fromDate), toDateExclusive: z.literal(range.toDateExclusive) }), data: z.array(budgetComparisonSchema).max(500) })
        .refine(r => (scope.kind === 'Personal' ? r.meta.userId === scope.userId && r.meta.householdId === null : r.meta.householdId === scope.householdId && r.meta.userId === null) &&
          r.data.every(b => [b.amount, b.spent, b.remaining, b.overBudget].every(m => (m.split('.')[1]?.length ?? 0) === (space.currencyCode === 'JPY' ? 0 : ['KWD','BHD'].includes(space.currencyCode) ? 3 : space.currencyCode === 'CLF' ? 4 : 2)))), 200),
  };
}
export const budgetApi = createBudgetApi(http, session.epoch);
