import type { AxiosInstance } from 'axios';
import type { z } from 'zod';
import { AuthError } from '../auth/errors';
import { http, session } from '../lib/http';
import { overviewSchema, spaceSchema, type FinanceScope, type ReportRange } from './types';
export class FinanceError extends Error {
  constructor(public readonly status?: number, public readonly stale = false) { super('Finance request failed'); this.name = 'FinanceError'; }
}
export function createFinanceApi(client: AxiosInstance, epoch: () => number) {
  const root = (scope: FinanceScope) => scope.kind === 'Personal' ? '/api/me/finance' : `/api/households/${encodeURIComponent(scope.householdId)}/finance`;
  const owns = (r: { userId: string | null; householdId: string | null }, scope: FinanceScope) => scope.kind === 'Personal' ? r.userId === scope.userId && r.householdId === null : r.householdId === scope.householdId && r.userId === null;
  async function request<T>(work: () => Promise<{ data: unknown }>, schema: z.ZodType<T>) {
    const started = epoch();
    try {
      const response = await work(); if (started !== epoch()) throw new FinanceError(undefined, true);
      const parsed = schema.safeParse(response.data); if (!parsed.success) throw new FinanceError(502); return parsed.data;
    } catch (e) { if (started !== epoch()) throw new FinanceError(undefined, true); if (e instanceof FinanceError) throw e; throw new FinanceError(e instanceof AuthError ? e.status : undefined); }
  }
  return {
    space: (scope: FinanceScope, signal?: AbortSignal) => request(() => client.get(root(scope) + '/space', { signal }), spaceSchema.refine(s => owns(s, scope))),
    overview: (scope: FinanceScope, spaceId: string, currencyCode: string, range: ReportRange, page = 1, signal?: AbortSignal) => request(
      () => client.get(root(scope) + '/reports/overview', { params: { ...range, currencyCode, upcomingPage: page, upcomingPageSize: 20 }, signal }),
      overviewSchema.refine(r => owns(r.meta, scope) && r.meta.spaceId === spaceId && r.meta.scopeKind === scope.kind && r.meta.currencyCode === currencyCode &&
        r.meta.fromDate === range.fromDate && r.meta.toDateExclusive === range.toDateExclusive && r.upcomingPayments.payments.page === page &&
        r.upcomingPayments.payments.items.every(p => p.spaceId === spaceId && p.currencyCode === currencyCode))),
  };
}
export const financeApi = createFinanceApi(http, session.epoch);
