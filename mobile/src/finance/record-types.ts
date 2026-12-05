import { z } from 'zod';
import { currencies } from './types';
import { dateValid } from './format';

export const currencyScale = { TRY: 2, EUR: 2, USD: 2, GBP: 2, CHF: 2, JPY: 0, KWD: 3, BHD: 3, CLF: 4 } as const;
export type Currency = keyof typeof currencyScale;
export type RecordKind = 'expenses' | 'incomes';
const date = z.iso.date().refine(dateValid);
const version = z.string().regex(/^[A-Za-z0-9+/]{11}=$/);
const amount = z.string().regex(/^(0|[1-9]\d{0,11})(\.\d{1,4})?$/).refine(v => /[1-9]/.test(v));
const common = { id: z.uuid(), spaceId: z.uuid(), amount, currencyCode: z.enum(currencies),
  status: z.enum(['Draft', 'Posted', 'Voided']), createdByUserId: z.uuid(), concurrencyToken: version,
  createdAtUtc: z.iso.datetime({ offset: true }), updatedAtUtc: z.iso.datetime({ offset: true }), revision: z.number().int().positive() };
const precise = (r: { amount: string; currencyCode: Currency }) => (r.amount.split('.')[1]?.length ?? 0) === currencyScale[r.currencyCode];
export const expenseSchema = z.object({ ...common, categoryId: z.uuid(), occurredOn: date,
  kind: z.enum(['Purchase', 'Refund']), refundOfExpenseId: z.uuid().nullable(), description: z.string().max(1000).nullable() }).refine(precise);
export const incomeSchema = z.object({ ...common, receivedOn: date, sourceLabel: z.string().max(160).nullable() }).refine(precise);
export const categorySchema = z.object({ id: z.uuid(), spaceId: z.uuid(), code: z.string(), name: z.string().nullable(), isArchived: z.boolean() });
export const pageSchema = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item).max(100), page: z.number().int().min(1), pageSize: z.number().int().min(1).max(100), totalCount: z.number().int().nonnegative() });
export type Expense = z.infer<typeof expenseSchema>;
export type Income = z.infer<typeof incomeSchema>;
export type FinanceRecord = Expense | Income;
export type Category = z.infer<typeof categorySchema>;
export type RecordPage = { items: FinanceRecord[]; page: number; pageSize: number; totalCount: number };
export type ExpenseInput = { categoryId: string; amount: string; currencyCode: Currency; occurredOn: string; kind: 'Purchase'; refundOfExpenseId: null; status: 'Posted'; description: string | null };
export type IncomeInput = { amount: string; currencyCode: Currency; receivedOn: string; status: 'Posted'; sourceLabel: string | null };
export type RecordInput = ExpenseInput | IncomeInput;
export const recordDate = (r: FinanceRecord) => 'occurredOn' in r ? r.occurredOn : r.receivedOn;
export const editableRecord = (r: FinanceRecord, user: string, owner: boolean) => r.status === 'Posted' && (!('kind' in r) || r.kind === 'Purchase') && (owner || r.createdByUserId === user);

// No grouping, exponent, Number/parseFloat or silent rounding. Locale determines
// the only accepted decimal separator; ambiguous grouping-like input is rejected.
export function parseMoneyInput(input: string, currency: Currency, locale: 'tr' | 'en'): string | null {
  const value = input.trim();
  if (!(locale === 'tr' ? /^(0|[1-9]\d{0,11})(,\d{1,4})?$/ : /^(0|[1-9]\d{0,11})(\.\d{1,4})?$/).test(value)) return null;
  const [integer, fraction = ''] = value.replace(',', '.').split('.'); const scale = currencyScale[currency];
  if (fraction.length > scale || !/[1-9]/.test(integer + fraction)) return null;
  return integer + (scale ? '.' + fraction.padEnd(scale, '0') : '');
}
export const formSchema = (currency: Currency, locale: 'tr' | 'en', expense: boolean) => z.object({
  amount: z.string().refine(v => parseMoneyInput(v, currency, locale) !== null),
  date: date, categoryId: expense ? z.uuid() : z.string(),
  note: z.string().max(expense ? 1000 : 160).refine(v => Array.from(v).every(c => { const n = c.charCodeAt(0); return n >= 32 && n !== 127 && (n < 128 || n > 159) || [9, 10, 13].includes(n); })),
});
export type RecordFormValues = z.infer<ReturnType<typeof formSchema>>;
