// Synthetic, typed test fixtures only. The application never imports these records.
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { UserProfile } from '../src/auth/types';
import type { Overview, Space } from '../src/finance/types';
import { ownerId } from './household-fixture';
import { financeRecordResponse, recordRoute, recordSpaces, resetFinanceRecords } from './finance-records-fixture';
import { budgetResponse, budgetRoute, resetBudgets } from './budget-fixture';
export const personalSpaceId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
export const sharedSpaceId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
export const secondSpaceId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';
export const financeCategoryId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4';
export const financeBehavior = { status: 200, spaceStatus: 200, delay: null as ((config: InternalAxiosRequestConfig) => Promise<void>) | null,
  override: null as ((value: Overview) => unknown) | null };
export const financeCalls: { method: string; url: string; params: Record<string, unknown>; signal: unknown }[] = [];
export function resetFinance() { financeCalls.length = 0; Object.assign(financeBehavior, { status: 200, spaceStatus: 200, delay: null, override: null }); resetFinanceRecords(); resetBudgets(); }
export function testReport(space: Space, fromDate = '2026-01-01', toDateExclusive = '2027-01-01', page = 1): Overview {
  const net = space.householdId ? '33.00' : space.userId === ownerId ? '17.50' : '77.70';
  const totals = { grossExpenses: net, refunds: '0.00', netExpenses: net, income: '100.00', recordedDifference: space.householdId ? '67.00' : space.userId === ownerId ? '82.50' : '22.30', purchaseCount: 1, refundCount: 0, incomeCount: 1 };
  return { meta: { spaceId: space.id, userId: space.userId, householdId: space.householdId, scopeKind: space.householdId ? 'Household' : 'Personal', currencyCode: 'TRY', reportTimeZone: 'Europe/Istanbul',
    fromDate, toDateExclusive, expenseDateBasis: 'OccurredOn', incomeDateBasis: 'ReceivedOn', reminderDateBasis: 'DueOn', generatedAtUtc: '2026-12-03T10:00:00Z', reportVersion: 1, consistency: 'Serializable' },
    summary: totals, categories: [{ categoryId: financeCategoryId, code: 'GROCERIES', name: null, grossExpenses: net, refunds: '0.00', netExpenses: net, purchaseCount: 1, refundCount: 0 }],
    monthlyTrend: [{ month: fromDate.slice(0, 7) + '-01', fromDate, toDateExclusive, totals }], budgetComparison: [], upcomingPayments: { pendingAmount: '0.00', payments: { items: [], page, pageSize: 20, totalCount: 0 } } };
}
export async function financeResponse(config: InternalAxiosRequestConfig, user: UserProfile) {
  financeCalls.push({ method: config.method ?? 'get', url: config.url!, params: config.params ?? {}, signal: config.signal });
  if (financeBehavior.delay) await financeBehavior.delay(config);
  const householdId = config.url!.match(/^\/api\/households\/([^/]+)\/finance/)?.[1] ?? null;
  const defaultSpace: Space = { id: householdId ? sharedSpaceId : user.id === ownerId ? personalSpaceId : secondSpaceId, userId: householdId ? null : user.id, householdId, currencyCode: 'TRY', reportTimeZone: 'Europe/Istanbul' };
  const space = recordSpaces.get(config.url!.replace(/\/(space|expenses|incomes|categories|budgets|reports\/.*).*$/, '/space')) ?? defaultSpace;
  if (budgetRoute(config.url!)) return budgetResponse(config, space, user.id);
  if (recordRoute(config)) { const response = await financeRecordResponse(config, space, user.id, financeCategoryId); if (config.url!.endsWith('/space')) financeBehavior.spaceStatus = 200; return response; }
  const status = config.url!.endsWith('/space') ? financeBehavior.spaceStatus : financeBehavior.status;
  const report = testReport(space, config.params?.fromDate, config.params?.toDateExclusive, config.params?.upcomingPage);
  const data: unknown = config.url!.endsWith('/space') ? space : financeBehavior.override?.(report) ?? report;
  const response = { data, status, statusText: '', headers: {}, config };
  if (status >= 400) throw new AxiosError('Synthetic finance failure', 'ERR_BAD_RESPONSE', config, undefined, response);
  return response;
}
