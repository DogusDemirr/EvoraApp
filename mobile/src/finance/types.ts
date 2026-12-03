import { z } from 'zod';
export const currencies = ['TRY', 'EUR', 'USD', 'GBP', 'CHF', 'JPY', 'KWD', 'BHD', 'CLF'] as const;
const currency = z.enum(currencies);
export const money = z.string().regex(/^-?(0|[1-9]\d{0,28})(\.\d{1,4})?$/);
const date = z.iso.date();
const count = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const uuid = z.uuid();
export const spaceSchema = z.object({ id: uuid, userId: uuid.nullable(), householdId: uuid.nullable(), currencyCode: currency, reportTimeZone: z.string() });
export const totalsSchema = z.object({ grossExpenses: money, refunds: money, netExpenses: money, income: money, recordedDifference: money, purchaseCount: count, refundCount: count, incomeCount: count });
const overviewBase = z.object({
  meta: z.object({ spaceId: uuid, userId: uuid.nullable(), householdId: uuid.nullable(), scopeKind: z.enum(['Personal', 'Household']), currencyCode: currency,
    reportTimeZone: z.string(), fromDate: date, toDateExclusive: date, expenseDateBasis: z.literal('OccurredOn'), incomeDateBasis: z.literal('ReceivedOn'), reminderDateBasis: z.literal('DueOn'),
    generatedAtUtc: z.iso.datetime({ offset: true }), reportVersion: z.literal(1), consistency: z.literal('Serializable') }),
  summary: totalsSchema,
  categories: z.array(z.object({ categoryId: uuid, code: z.string(), name: z.string().nullable(), grossExpenses: money, refunds: money, netExpenses: money, purchaseCount: count, refundCount: count })).max(500),
  monthlyTrend: z.array(z.object({ month: date, fromDate: date, toDateExclusive: date, totals: totalsSchema })).max(37),
  budgetComparison: z.array(z.object({ id: uuid, categoryId: uuid.nullable(), categoryCode: z.string().nullable(), categoryName: z.string().nullable(), periodStart: date, periodEndExclusive: date, comparisonFromDate: date, comparisonToDateExclusive: date,
    isPartialPeriod: z.boolean(), amount: money, spent: money, remaining: money, overBudget: money, percentage: money.nullable() })).max(500),
  upcomingPayments: z.object({ pendingAmount: money, payments: z.object({ page: count.min(1), pageSize: count.min(1).max(100), totalCount: count,
    items: z.array(z.object({ id: uuid, spaceId: uuid, scheduleId: uuid, dueOn: date, occurrenceDate: date, categoryId: uuid, categoryCode: z.string(), categoryName: z.string().nullable(), amount: money, currencyCode: currency,
      description: z.string().nullable(), status: z.literal('Pending') })).max(100) }) }),
});
const scales = { TRY: 2, EUR: 2, USD: 2, GBP: 2, CHF: 2, JPY: 0, KWD: 3, BHD: 3, CLF: 4 } as const;
export const overviewSchema = overviewBase.refine(r => {
  const values = (t: z.infer<typeof totalsSchema>) => [t.grossExpenses, t.refunds, t.netExpenses, t.income, t.recordedDifference];
  const amounts = [...values(r.summary), ...r.monthlyTrend.flatMap(m => values(m.totals)), ...r.categories.flatMap(c => [c.grossExpenses, c.refunds, c.netExpenses]),
    ...r.budgetComparison.flatMap(b => [b.amount, b.spent, b.remaining, b.overBudget]), r.upcomingPayments.pendingAmount, ...r.upcomingPayments.payments.items.map(p => p.amount)];
  return amounts.every(a => (a.split('.')[1]?.length ?? 0) === scales[r.meta.currencyCode]) && r.budgetComparison.every(b => b.categoryId === null ? b.categoryCode === null && b.categoryName === null : b.categoryCode !== null);
});
export type Overview = z.infer<typeof overviewSchema>;
export type Space = z.infer<typeof spaceSchema>;
export type FinanceScope = { kind: 'Personal'; userId: string } | { kind: 'Household'; householdId: string };
export type ReportRange = { fromDate: string; toDateExclusive: string };
