import { useEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { randomUUID } from 'expo-crypto';
import { skipToken, useQuery } from '@tanstack/react-query';
import { ChoiceChips } from '../components/ChoiceChips';
import { EvoraButton, EvoraCard, EvoraText, EvoraTextInput } from '../components/ui';
import { EvoraDateTimePicker } from '../components/EvoraDateTimePicker';
import { useLocale } from '../i18n/runtime';
import { budgetCopy } from './budget-copy';
import { budgetApi } from './budget-api';
import { budgetFormSchema, budgetMoney, budgetMonth, type Budget, type BudgetInput, type BudgetFormValues } from './budget-types';
import { useFinanceAction, type FinanceContext } from './record-hooks';
import { categoryName, financeCopy } from './copy';
import { exactMoney } from './format';
import type { Category, Currency } from './record-types';
type Attempt = { input: BudgetInput; request: string };
type Draft = { values: BudgetFormValues; version?: string };
export function BudgetForm({ ctx, initial, month, categories, label, onSaved }: {
  ctx: FinanceContext; initial?: Budget; month: string; categories: Category[]; label: string; onSaved: (b: Budget) => void;
}) {
  const locale = useLocale(); const c = budgetCopy(); const f = financeCopy(); const space = ctx.space.data!;
  const action = useFinanceAction(ctx, initial ? 'budget-' + initial.id : 'budget-new-' + month);
  const base = [...ctx.prefix, space.id, space.currencyCode, 'budgets'];
  const draftKey = [...base, 'draft', initial?.id ?? 'new', month]; const attemptKey = [...base, 'attempt', month];
  useQuery({ queryKey: draftKey, queryFn: skipToken, enabled: false, gcTime: Infinity });
  useQuery({ queryKey: attemptKey, queryFn: skipToken, enabled: false, gcTime: Infinity });
  const cached = action.client.getQueryData<Draft>(draftKey);
  const [version, setVersion] = useState(cached?.version ?? initial?.concurrencyToken);
  const [attempt, setAttempt] = useState<Attempt | null>(() => initial ? null : action.client.getQueryData<Attempt>(attemptKey) ?? null);
  const [review, setReview] = useState<Budget | null>(null); const [reading, setReading] = useState(false); const [readError, setReadError] = useState(false);
  const mounted = useRef(true); useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const general = initial?.categoryId === null;
  const { control, handleSubmit, watch, getValues, setError, formState: { errors } } = useForm<BudgetFormValues>({ resolver: zodResolver(budgetFormSchema(space.currencyCode as Currency, locale, general)),
    defaultValues: cached?.values ?? { amount: initial ? initial.amount.replace('.', locale === 'tr' ? ',' : '.') : '', month: initial?.periodStart ?? month, categoryId: initial?.categoryId ?? '', active: initial?.isActive ?? true } });
  const identity = JSON.stringify(draftKey); const client = action.client; const current = action.current;
  useEffect(() => { const sub = watch(values => { if (current()) client.setQueryData(JSON.parse(identity), { values, version }); }); return () => sub.unsubscribe(); }, [watch, current, client, identity, version]);
  const owner = ctx.scope?.kind === 'Personal' || ctx.houses.data?.find(h => h.id === ctx.house)?.role === 'Owner';
  function success(b: Budget) {
    client.removeQueries({ queryKey: draftKey, exact: true }); if (!initial) client.removeQueries({ queryKey: attemptKey, exact: true }); onSaved(b);
  }
  const save = handleSubmit(values => {
    if (!owner || action.pending || reading || attempt || review || action.error?.status === 409) return;
    if (!general && !categories.some(x => x.id === values.categoryId && (!x.isArchived || x.id === initial?.categoryId))) { setError('categoryId', { message: c.invalid }); return; }
    const range = budgetMonth(values.month)!;
    const input: BudgetInput = { categoryId: general ? null : values.categoryId, amount: budgetMoney(values.amount, space.currencyCode as Currency, locale)!, currencyCode: space.currencyCode as Currency,
      periodStart: range.fromDate, periodEndExclusive: range.toDateExclusive, isActive: values.active };
    if (initial && version) void action.run(() => budgetApi.update(ctx.scope!, space, initial.id, input, version), success);
    else void action.run(async () => {
      const next = { input, request: randomUUID() }; client.setQueryData(attemptKey, next); client.setQueryData(draftKey, { values }); setAttempt(next);
      return budgetApi.create(ctx.scope!, space, next.input, next.request);
    }, success);
  });
  async function reload() {
    if (!initial || reading || action.pending) return; setReading(true); setReadError(false);
    try { const fresh = await budgetApi.detail(ctx.scope!, space, initial.id); if (mounted.current && current()) { setReview(fresh); client.setQueryData([...base, 'detail', initial.id], fresh); } }
    catch { if (mounted.current && current()) setReadError(true); }
    finally { if (mounted.current && current()) setReading(false); }
  }
  const blocked = action.pending || reading || !!attempt || !!review;
  const rejected = [400, 403, 404].includes(action.error?.status ?? 0);
  return <>
    <EvoraText variant="label">{label} · {space.currencyCode}</EvoraText>
    <Controller control={control} name="month" render={({ field }) => <EvoraDateTimePicker dateOnly disabled={blocked} label={c.month} value={{ date: field.value, time: '12:00' }} onChange={v => field.onChange(budgetMonth(v.date)?.fromDate ?? '')} error={errors.month ? c.invalid : undefined} />} />
    {general ? <EvoraText>{f.general}</EvoraText> : <Controller control={control} name="categoryId" render={({ field }) => <><EvoraText variant="label">{c.category}</EvoraText><ChoiceChips label={c.category} value={field.value} onChange={v => { if (!blocked) field.onChange(v); }} options={categories.filter(x => !x.isArchived || x.id === initial?.categoryId).map(x => ({ value: x.id, label: categoryName(x.code, x.name) }))} />{errors.categoryId ? <EvoraText accessibilityRole="alert">{c.invalid}</EvoraText> : null}</>} />}
    <Controller control={control} name="amount" render={({ field }) => <EvoraTextInput label={c.amount} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} editable={!blocked} keyboardType="decimal-pad" hint={c.zero + ' ' + c.moneyHint} error={errors.amount ? c.invalid : undefined} />} />
    <Controller control={control} name="active" render={({ field }) => <ChoiceChips label={c.state} value={field.value ? 'active' : 'inactive'} options={[{ value: 'active', label: c.active }, { value: 'inactive', label: c.inactive }]} onChange={v => { if (!blocked) field.onChange(v === 'active'); }} />} />
    {action.error ? <EvoraText accessibilityRole="alert">{action.error.status === 409 ? initial ? c.conflict : c.duplicate : c.error}</EvoraText> : null}
    {attempt && !action.pending ? <EvoraCard><EvoraText>{rejected ? c.rejected : c.unknown}</EvoraText>{!rejected ? <EvoraButton label={c.retrySame} onPress={() => { void action.run(() => budgetApi.create(ctx.scope!, space, attempt.input, attempt.request), success); }} /> : null}
      <EvoraButton label={rejected ? c.correct : c.newOperation} variant="ghost" onPress={() => { client.removeQueries({ queryKey: attemptKey, exact: true }); setAttempt(null); action.clear(); }} /></EvoraCard> : null}
    {initial && action.error?.status === 409 ? <EvoraButton label={c.reload} loading={reading} onPress={() => { void reload(); }} /> : null}
    {readError ? <EvoraText accessibilityRole="alert">{c.error}</EvoraText> : null}
    {review ? <EvoraCard><EvoraText variant="heading">{c.current}</EvoraText><EvoraText>{exactMoney(review.amount, review.currencyCode, locale)} · {review.periodStart.slice(0, 7)} · {review.isActive ? c.active : c.inactive}</EvoraText><EvoraText>{review.categoryId === null ? f.general : categoryName(categories.find(x => x.id === review.categoryId)?.code ?? '', categories.find(x => x.id === review.categoryId)?.name ?? null) || review.categoryId}</EvoraText>
      <EvoraButton label={c.accept} onPress={() => { setVersion(review.concurrencyToken); client.setQueryData(draftKey, { values: getValues(), version: review.concurrencyToken }); setReview(null); action.clear(); }} /><EvoraText>{c.review}</EvoraText></EvoraCard> : null}
    <EvoraButton label={c.save} loading={action.pending} disabled={!owner || blocked || action.error?.status === 409} onPress={() => { void save(); }} />
  </>;
}
