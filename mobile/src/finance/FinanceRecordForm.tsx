import { useEffect, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { randomUUID } from 'expo-crypto';
import { skipToken, useQuery } from '@tanstack/react-query';
import { ChoiceChips } from '../components/ChoiceChips';
import { EvoraButton, EvoraCard, EvoraText, EvoraTextInput } from '../components/ui';
import { EvoraDateTimePicker } from '../components/EvoraDateTimePicker';
import { useLocale } from '../i18n/runtime';
import { categoryName, financeCopy } from './copy';
import { exactMoney } from './format';
import { recordCopy } from './record-copy';
import { editableRecord, formSchema, parseMoneyInput, recordDate, type Category, type Currency, type FinanceRecord, type RecordFormValues, type RecordInput, type RecordKind } from './record-types';
import { financeRecordsApi } from './records-api';
import { useFinanceAction, type FinanceContext } from './record-hooks';
type Attempt = { input: RecordInput; clientRequestId: string };
type Draft = { values: RecordFormValues; version?: string };
export function FinanceRecordForm({ ctx, kind, initial, categories, owner, scopeLabel, onClose, onSaved }: {
  ctx: FinanceContext; kind: RecordKind; initial?: FinanceRecord; categories: Category[]; owner: boolean; scopeLabel: string;
  onClose: () => void; onSaved: (record: FinanceRecord) => void;
}) {
  const locale = useLocale(); const c = recordCopy(); const expense = kind === 'expenses'; const space = ctx.space.data!;
  const action = useFinanceAction(ctx, initial?.id ?? 'new-' + kind);
  const draftKey = [...ctx.prefix, space.id, space.currencyCode, 'draft', kind, initial?.id ?? 'new'];
  const attemptKey = [...ctx.prefix, space.id, space.currencyCode, 'attempt', kind]; const identity = JSON.stringify(draftKey);
  useQuery({ queryKey: draftKey, queryFn: skipToken, enabled: false, gcTime: Infinity });
  useQuery({ queryKey: attemptKey, queryFn: skipToken, enabled: false, gcTime: Infinity });
  const saved = action.client.getQueryData<Draft>(draftKey); const now = new Date();
  const [version, setVersion] = useState(saved?.version ?? initial?.concurrencyToken);
  const [attempt, setAttempt] = useState<Attempt | null>(() => initial ? null : action.client.getQueryData<Attempt>(attemptKey) ?? null);
  const [review, setReview] = useState<FinanceRecord | null>(null); const [confirmed, setConfirmed] = useState<FinanceRecord | null>(null);
  const { control, handleSubmit, watch, getValues, formState: { errors } } = useForm<RecordFormValues>({ resolver: zodResolver(formSchema(space.currencyCode as Currency, locale, expense)),
    defaultValues: saved?.values ?? { amount: initial ? initial.amount.replace('.', locale === 'tr' ? ',' : '.') : '',
      date: initial ? recordDate(initial) : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
      categoryId: initial && 'categoryId' in initial ? initial.categoryId : '', note: initial ? 'description' in initial ? initial.description ?? '' : initial.sourceLabel ?? '' : '' } });
  const [date, categoryId] = useWatch({ control, name: ['date', 'categoryId'] });
  const client = action.client; const current = action.current;
  useEffect(() => { const sub = watch(values => { if (current()) client.setQueryData(JSON.parse(identity), { values, version }); }); return () => sub.unsubscribe(); }, [watch, client, identity, version, current]);
  const available = !initial || editableRecord(initial, ctx.user!.id, owner);
  const input = (values: RecordFormValues): RecordInput => expense ? {
    amount: parseMoneyInput(values.amount, space.currencyCode as Currency, locale)!, currencyCode: space.currencyCode as Currency,
    categoryId: values.categoryId, occurredOn: values.date, kind: 'Purchase', refundOfExpenseId: null, status: 'Posted', description: values.note.trim() || null,
  } : { amount: parseMoneyInput(values.amount, space.currencyCode as Currency, locale)!, currencyCode: space.currencyCode as Currency, receivedOn: values.date, status: 'Posted', sourceLabel: values.note.trim() || null };
  function success(result: FinanceRecord) {
    client.removeQueries({ queryKey: draftKey, exact: true }); if (!initial) client.removeQueries({ queryKey: attemptKey, exact: true });
    setAttempt(null); setConfirmed(result); onSaved(result);
  }
  const save = handleSubmit(values => {
    if (!available || action.pending || action.error?.status === 409 || review || confirmed) return;
    const payload = input(values);
    if (initial) { if (version) void action.run(() => financeRecordsApi.update(ctx.scope!, space, kind, initial.id, payload, version), success); }
    else if (!attempt) {
      void action.run(async () => {
        const next = { input: payload, clientRequestId: randomUUID() };
        client.setQueryData(attemptKey, next); client.setQueryData(draftKey, { values }); setAttempt(next);
        return financeRecordsApi.create(ctx.scope!, space, kind, next.input, next.clientRequestId);
      }, success);
    }
  });
  async function reload() { if (initial) void action.run(() => financeRecordsApi.detail(ctx.scope!, space, kind, initial.id), setReview); }
  const blocked = action.pending || !!attempt || !!review || !!confirmed;
  const rejected = [400, 403, 404].includes(action.error?.status ?? 0);
  if (confirmed) return <EvoraCard><EvoraText accessibilityLiveRegion="polite">{c.saved}</EvoraText><EvoraText>{exactMoney(confirmed.amount, confirmed.currencyCode, locale)}</EvoraText><EvoraButton label={c.done} onPress={onClose} /></EvoraCard>;
  return <>
    <EvoraText variant="label">{scopeLabel} · {space.currencyCode}</EvoraText>
    <Controller control={control} name="amount" render={({ field }) => <EvoraTextInput label={c.amount} keyboardType="decimal-pad" value={field.value} editable={!blocked} onChangeText={field.onChange} onBlur={field.onBlur} error={errors.amount ? c.invalid : undefined} hint={c.moneyHint} />} />
    {expense ? <><EvoraText variant="label">{c.category}</EvoraText><Controller control={control} name="categoryId" render={({ field }) => <ChoiceChips label={c.category} value={categoryId} onChange={value => { if (!blocked) field.onChange(value); }} options={categories.filter(x => !x.isArchived || initial && 'categoryId' in initial && initial.categoryId === x.id).map(x => ({ value: x.id, label: categoryName(x.code, x.name) }))} />} />{errors.categoryId ? <EvoraText accessibilityRole="alert">{c.invalid}</EvoraText> : null}{!categories.some(x => !x.isArchived) ? <EvoraText>{c.noCategory}</EvoraText> : null}</> : null}
    <Controller control={control} name="date" render={({ field }) => <EvoraDateTimePicker dateOnly label={c.date} disabled={blocked} value={{ date, time: '12:00' }} onChange={next => field.onChange(next.date)} error={errors.date ? c.invalid : undefined} />} />
    <Controller control={control} name="note" render={({ field }) => <EvoraTextInput label={expense ? c.note : c.source} value={field.value} editable={!blocked} multiline={expense} onChangeText={field.onChange} onBlur={field.onBlur} error={errors.note ? c.invalid : undefined} />} />
    {action.error ? <EvoraText accessibilityRole="alert">{action.error.status === 409 ? c.conflict : c.error}</EvoraText> : null}
    {attempt && !action.pending ? <EvoraCard><EvoraText>{rejected ? c.rejected : c.unknown}</EvoraText>{!rejected ? <EvoraButton label={c.retry} onPress={() => { void action.run(() => financeRecordsApi.create(ctx.scope!, space, kind, attempt.input, attempt.clientRequestId), success); }} /> : null}<EvoraButton label={rejected ? c.correct : c.newOperation} variant="ghost" onPress={() => { client.removeQueries({ queryKey: attemptKey, exact: true }); setAttempt(null); action.clear(); }} /></EvoraCard> : null}
    {initial && action.error?.status === 409 ? <EvoraButton label={c.reload} loading={action.pending} onPress={() => { void reload(); }} /> : null}
    {review ? <EvoraCard><EvoraText variant="heading">{c.current}</EvoraText><EvoraText>{exactMoney(review.amount, review.currencyCode, locale)} · {recordDate(review)}</EvoraText><EvoraText>{review.status === 'Posted' ? c.posted : review.status === 'Draft' ? c.draft : c.voided}</EvoraText>{'categoryId' in review ? <EvoraText>{c.category}: {categoryName(categories.find(x => x.id === review.categoryId)?.code ?? '', categories.find(x => x.id === review.categoryId)?.name ?? null) || review.categoryId}</EvoraText> : null}<EvoraText>{'description' in review ? review.description : review.sourceLabel}</EvoraText>
      <EvoraButton label={c.acceptVersion} disabled={!editableRecord(review, ctx.user!.id, owner)} onPress={() => { setVersion(review.concurrencyToken); client.setQueryData(draftKey, { values: getValues(), version: review.concurrencyToken }); setReview(null); action.clear(); }} /><EvoraText>{c.review}</EvoraText></EvoraCard> : null}
    <EvoraButton label={c.save} disabled={!available || blocked || action.error?.status === 409} loading={action.pending} onPress={() => { void save(); }} />
    {attempt ? <EvoraButton label={c.closeUnknown} variant="ghost" onPress={onClose} /> : null}
    <EvoraText variant="caption" muted>{financeCopy().currencyNote}</EvoraText>
  </>;
}
