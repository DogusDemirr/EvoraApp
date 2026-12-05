import { z } from 'zod';
import { currencies, money, type Space, type ReportRange } from './types';
import { currencyScale, parseMoneyInput, type Currency } from './record-types';
import { dateValid } from './format';

export function budgetMonth(value: string): ReportRange | null {
  if (!dateValid(value)) return null;
  const year = Number(value.slice(0, 4)), month = Number(value.slice(5, 7));
  const end = `${year + (month === 12 ? 1 : 0)}-${String(month === 12 ? 1 : month + 1).padStart(2, '0')}-01`;
  return dateValid(end) ? { fromDate: value.slice(0, 7) + '-01', toDateExclusive: end } : null;
}
export function currentBudgetMonth(now = new Date()) { return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`; }
export function budgetMoney(value: string, currency: Currency, locale: 'tr' | 'en'): string | null {
  const positive = parseMoneyInput(value, currency, locale); if (positive !== null) return positive;
  const scale = currencyScale[currency]; const zero = locale === 'tr' ? /^0(?:,(0{1,4}))?$/ : /^0(?:\.(0{1,4}))?$/;
  const match = zero.exec(value.trim());
  return match && (match[1]?.length ?? 0) <= scale ? '0' + (scale ? '.' + '0'.repeat(scale) : '') : null;
}
const date = z.iso.date().refine(dateValid);
const period = (v: { periodStart: string; periodEndExclusive: string }) => budgetMonth(v.periodStart)?.fromDate === v.periodStart && budgetMonth(v.periodStart)?.toDateExclusive === v.periodEndExclusive;
export const budgetSchema = z.object({ id: z.uuid(), spaceId: z.uuid(), categoryId: z.uuid().nullable(),
  amount: z.string().regex(/^(0|[1-9]\d{0,11})(\.\d{1,4})?$/), currencyCode: z.enum(currencies),
  periodStart: date, periodEndExclusive: date, isActive: z.boolean(), createdByUserId: z.uuid(),
  createdAtUtc: z.iso.datetime({ offset: true }), updatedAtUtc: z.iso.datetime({ offset: true }), revision: z.number().int().positive(),
  concurrencyToken: z.string().regex(/^[A-Za-z0-9+/]{11}=$/),
}).refine(period).refine(v => (v.amount.split('.')[1]?.length ?? 0) === currencyScale[v.currencyCode]);
export type Budget = z.infer<typeof budgetSchema>;
export type BudgetInput = Pick<Budget, 'categoryId' | 'amount' | 'currencyCode' | 'periodStart' | 'periodEndExclusive' | 'isActive'>;
export const budgetInputSchema = z.object({ categoryId: budgetSchema.shape.categoryId, amount: budgetSchema.shape.amount, currencyCode: budgetSchema.shape.currencyCode,
  periodStart: date, periodEndExclusive: date, isActive: z.boolean() }).refine(period).refine(v => (v.amount.split('.')[1]?.length ?? 0) === currencyScale[v.currencyCode]);
export const budgetComparisonSchema = z.object({ id: z.uuid(), categoryId: z.uuid().nullable(), categoryCode: z.string().nullable(), categoryName: z.string().nullable(),
  periodStart: date, periodEndExclusive: date, comparisonFromDate: date, comparisonToDateExclusive: date, isPartialPeriod: z.boolean(),
  amount: money, spent: money, remaining: money, overBudget: money, percentage: z.string().regex(/^-?(0|[1-9]\d{0,28})\.\d{2}$/).nullable(),
}).refine(period).refine(v => v.categoryId !== null || v.categoryCode === null && v.categoryName === null)
  .refine(v => !v.isPartialPeriod && /[1-9]/.test(v.amount) || v.percentage === null);
export type BudgetComparison = z.infer<typeof budgetComparisonSchema>;
export const budgetHistorySchema = z.object({ id: z.uuid(), entityType: z.literal('Budget'), entityId: z.uuid(), revision: z.number().int().positive(),
  actorUserId: z.uuid(), action: z.enum(['Created', 'Updated', 'VoidedOrArchived']), atUtc: z.iso.datetime({ offset: true }), correlationId: z.uuid(),
  beforeJson: z.string().max(8000).nullable(), afterJson: z.string().max(8000),
});
export type BudgetHistory = z.infer<typeof budgetHistorySchema>;
// Audit JSON is serialized with .NET property names. Never render the raw JSON.
export function budgetSnapshot(json: string | null, space: Space): { amount: string; month: string; active: boolean } | null {
  if (!json) return null;
  try {
    const parsed = z.object({ SpaceId: z.literal(space.id), CurrencyCode: z.literal(space.currencyCode), Amount: money,
      PeriodStart: date, PeriodEndExclusive: date, IsActive: z.boolean() }).safeParse(JSON.parse(json));
    if (!parsed.success || !period({ periodStart: parsed.data.PeriodStart, periodEndExclusive: parsed.data.PeriodEndExclusive })) return null;
    return { amount: parsed.data.Amount, month: parsed.data.PeriodStart.slice(0, 7), active: parsed.data.IsActive };
  } catch { return null; }
}
export const budgetFormSchema = (currency: Currency, locale: 'tr' | 'en', general: boolean) => z.object({
  amount: z.string().refine(v => budgetMoney(v, currency, locale) !== null),
  month: date.refine(v => budgetMonth(v) !== null), categoryId: general ? z.literal('') : z.uuid(), active: z.boolean(),
});
export type BudgetFormValues = z.infer<ReturnType<typeof budgetFormSchema>>;
export function budgetBar(value: BudgetComparison): number | null {
  if (value.isPartialPeriod || value.percentage === null || value.spent.startsWith('-')) return null;
  const approximate = Number(value.percentage); // Drawing only; labels retain server decimal strings.
  return Number.isFinite(approximate) ? Math.max(0, Math.min(100, approximate)) : null;
}
