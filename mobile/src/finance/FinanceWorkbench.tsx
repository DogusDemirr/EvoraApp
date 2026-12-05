import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { ChoiceChips } from '../components/ChoiceChips';
import { EvoraBadge, EvoraButton, EvoraCard, EvoraErrorState, EvoraLoading, EvoraModal, EvoraText, styles } from '../components/ui';
import { useLocale } from '../i18n/runtime';
import { categoryName, financeCopy } from './copy';
import { exactMoney } from './format';
import { recordCopy } from './record-copy';
import { financeRecordsApi } from './records-api';
import { editableRecord, recordDate, type FinanceRecord, type RecordKind } from './record-types';
import { FinanceRecordForm } from './FinanceRecordForm';
import { useFinanceAction, type FinanceContext } from './record-hooks';
import type { ReportRange } from './types';
import { FinanceError } from './api';

export function FinanceWorkbench({ ctx, range }: { ctx: FinanceContext; range: ReportRange }) {
  const locale = useLocale(); const c = recordCopy(); const f = financeCopy(); const space = ctx.space.data!;
  const [kind, setKind] = useState<RecordKind>('expenses'); const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<{ kind: RecordKind; initial?: FinanceRecord } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const action = useFinanceAction(ctx, 'open-detail');
  const owner = ctx.scope?.kind === 'Personal' || ctx.houses.data?.find(h => h.id === ctx.house)?.role === 'Owner';
  const label = ctx.scope?.kind === 'Personal' ? f.personal : `${f.shared} · ${ctx.houses.data?.find(h => h.id === ctx.house)?.name ?? ''}`;
  const categories = useQuery({ queryKey: [...ctx.prefix, space.id, 'categories'], queryFn: ({ signal }) => financeRecordsApi.categories(ctx.scope!, space, signal), retry: false });
  const list = useQuery({ queryKey: [...ctx.prefix, space.id, space.currencyCode, 'records', kind, range, page], queryFn: ({ signal }) => financeRecordsApi.list(ctx.scope!, space, kind, range, page, signal), retry: false, staleTime: 0 });
  const householdKey = JSON.stringify([...ctx.houses.scope, 'list']); const client = action.client; const household = ctx.house;
  useEffect(() => {
    if (household && list.error instanceof FinanceError && [403, 404].includes(list.error.status ?? 0)) void client.invalidateQueries({ queryKey: JSON.parse(householdKey) });
  }, [household, list.error, client, householdKey]);
  const add = (next: RecordKind) => { setNotice(null); setEditor({ kind: next }); };
  const close = () => {
    if (editor) { setKind(editor.kind); setPage(1); }
    setEditor(null);
    void action.client.invalidateQueries({ queryKey: ctx.prefix, predicate: q => !q.queryKey.includes('space') && !q.queryKey.includes('draft') && !q.queryKey.includes('attempt') });
  };
  return <>
    <EvoraCard><View style={styles.wrap}><EvoraButton label={c.addExpense} icon="plus" onPress={() => add('expenses')} /><EvoraButton label={c.addIncome} variant="secondary" icon="plus" onPress={() => add('incomes')} /></View></EvoraCard>
    {notice ? <EvoraText accessibilityLiveRegion="polite">{notice}</EvoraText> : null}
    <EvoraCard><EvoraText variant="heading">{c.history}</EvoraText><EvoraText muted>{label} · {space.currencyCode}</EvoraText>
      <ChoiceChips label={c.history} value={kind} onChange={value => { setKind(value); setPage(1); }} options={[{ value: 'expenses', label: c.expenses }, { value: 'incomes', label: c.incomes }]} />
      {list.isError ? <EvoraErrorState description={c.error} onRetry={() => { void list.refetch(); }} /> : list.isFetching || !list.data ? <EvoraLoading label={c.loading} /> : <>
        <EvoraText variant="caption">{c.count}: {list.data.totalCount}</EvoraText>
        {!list.data.items.length ? <><EvoraText>{c.empty}</EvoraText><EvoraButton label={kind === 'expenses' ? c.addExpense : c.addIncome} variant="ghost" onPress={() => add(kind)} /></> : null}
        {list.data.items.map(r => <EvoraCard key={r.id} tone="soft"><EvoraText variant="label">{exactMoney(r.amount, r.currencyCode, locale)}</EvoraText>
          <EvoraText>{'categoryId' in r ? categoryName(categories.data?.find(x => x.id === r.categoryId)?.code ?? '', categories.data?.find(x => x.id === r.categoryId)?.name ?? null) || f.categories : r.sourceLabel ?? '—'}</EvoraText>
          <EvoraText>{recordDate(r)} · {label}</EvoraText>{'description' in r && r.description ? <EvoraText>{r.description}</EvoraText> : null}
          <EvoraBadge label={r.status === 'Posted' ? c.posted : r.status === 'Draft' ? c.draft : c.voided} />
          {'kind' in r && r.kind === 'Refund' ? <EvoraText>{c.refund}</EvoraText> : null}
          {editableRecord(r, ctx.user!.id, owner) ? <EvoraButton label={c.edit} accessibilityLabel={`${c.edit} · ${exactMoney(r.amount, r.currencyCode, locale)} · ${recordDate(r)}`} variant="ghost" loading={action.pending} onPress={() => { void action.run(() => financeRecordsApi.detail(ctx.scope!, space, kind, r.id), initial => setEditor({ kind, initial })); }} /> : null}
        </EvoraCard>)}
        <View style={styles.wrap}><EvoraButton label={c.previous} disabled={page <= 1} variant="ghost" onPress={() => setPage(page - 1)} /><EvoraButton label={c.next} disabled={page * list.data.pageSize >= list.data.totalCount} variant="ghost" onPress={() => setPage(page + 1)} /></View>
      </>}
      {action.error ? <EvoraText accessibilityRole="alert">{c.error}</EvoraText> : null}
    </EvoraCard>
    {editor ? <EvoraModal visible title={editor.initial ? c.edit : editor.kind === 'expenses' ? c.addExpense : c.addIncome} closeLabel={c.cancel} onClose={close}>
      {editor.kind === 'expenses' && (categories.isError || !categories.data) ? categories.isError ? <EvoraErrorState description={c.noCategory} onRetry={() => { void categories.refetch(); }} /> : <EvoraLoading label={c.loading} /> :
        <FinanceRecordForm key={`${editor.kind}:${editor.initial?.id ?? 'new'}`} ctx={ctx} kind={editor.kind} initial={editor.initial} categories={categories.data ?? []} owner={owner} scopeLabel={label} onClose={close}
          onSaved={r => { const d = recordDate(r); setNotice(c.saved + (d < range.fromDate || d >= range.toDateExclusive ? ' ' + c.outside : '')); }} />}
    </EvoraModal> : null}
  </>;
}
