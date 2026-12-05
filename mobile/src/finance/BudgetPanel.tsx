import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChoiceChips } from '../components/ChoiceChips';
import { EvoraBadge, EvoraButton, EvoraCard, EvoraErrorState, EvoraLoading, EvoraModal, EvoraText, styles } from '../components/ui';
import { EvoraDateTimePicker } from '../components/EvoraDateTimePicker';
import { useLocale } from '../i18n/runtime';
import { budgetApi } from './budget-api';
import { budgetCopy } from './budget-copy';
import { budgetMonth, currentBudgetMonth, type Budget } from './budget-types';
import { BudgetForm } from './BudgetForm';
import { BudgetHistoryView } from './BudgetHistory';
import { BudgetProgress } from './BudgetProgress';
import { categoryName, financeCopy } from './copy';
import { exactMoney } from './format';
import { useFinanceAction, type FinanceContext } from './record-hooks';
import { financeRecordsApi } from './records-api';
import { FinanceError } from './api';

export function BudgetPanel({ ctx }: { ctx: FinanceContext }) {
  const locale = useLocale(); const c = budgetCopy(); const f = financeCopy(); const space = ctx.space.data!;
  const client = useQueryClient(); const base = [...ctx.prefix, space.id, space.currencyCode, 'budgets'];
  const monthKey = [...base, 'draft', 'month-selection'];
  const [month, setMonthState] = useState(() => { const stored = client.getQueryData<string>(monthKey); return stored && budgetMonth(stored) ? stored : currentBudgetMonth(); });
  useQuery({ queryKey: monthKey, queryFn: skipToken, enabled: false, gcTime: Infinity });
  const [page, setPage] = useState(1); const [includeInactive, setIncludeInactive] = useState(false);
  const [editor, setEditor] = useState<{ month: string; initial?: Budget } | null>(null);
  const [confirmation, setConfirmation] = useState<Budget | null>(null); const [history, setHistory] = useState<Budget | null>(null); const [notice, setNotice] = useState<string | null>(null);
  const owner = ctx.scope?.kind === 'Personal' || ctx.houses.data?.find(h => h.id === ctx.house)?.role === 'Owner';
  const label = ctx.scope?.kind === 'Personal' ? f.personal : `${f.shared} · ${ctx.houses.data?.find(h => h.id === ctx.house)?.name ?? ''}`;
  const action = useFinanceAction(ctx, 'budget-read'); const remove = useFinanceAction(ctx, 'budget-' + (confirmation?.id ?? 'none'));
  const range = budgetMonth(month)!;
  const setMonth = (value: string) => { if (action.current()) { client.setQueryData(monthKey, value); setMonthState(value); } };
  const list = useQuery({ queryKey: [...base, 'list', range, page, includeInactive], queryFn: ({ signal }) => budgetApi.list(ctx.scope!, space, range, page, includeInactive, signal), retry: false, staleTime: 0 });
  const comparison = useQuery({ queryKey: [...base, 'comparison', range], queryFn: ({ signal }) => budgetApi.comparison(ctx.scope!, space, range, signal), retry: false, staleTime: 0 });
  const categories = useQuery({ queryKey: [...ctx.prefix, space.id, 'categories'], queryFn: ({ signal }) => financeRecordsApi.categories(ctx.scope!, space, signal), retry: false });
  const householdKey = JSON.stringify([...ctx.houses.scope, 'list']); const house = ctx.house;
  useEffect(() => {
    if (house && [list.error, comparison.error].some(e => e instanceof FinanceError && [403, 404].includes(e.status ?? 0))) void client.invalidateQueries({ queryKey: JSON.parse(householdKey) });
  }, [house, list.error, comparison.error, client, householdKey]);
  useEffect(() => { if (!owner) { setEditor(null); setConfirmation(null); } }, [owner]);
  const name = (b: Budget) => b.categoryId === null ? f.general : categoryName(categories.data?.find(x => x.id === b.categoryId)?.code ?? '', categories.data?.find(x => x.id === b.categoryId)?.name ?? null) || c.category;
  const refresh = () => { void client.invalidateQueries({ queryKey: base, predicate: q => !q.queryKey.includes('draft') && !q.queryKey.includes('attempt') }); };
  const open = (b: Budget, mode: 'edit' | 'deactivate') => {
    if (!owner) return;
    void action.run(() => client.fetchQuery({ queryKey: [...base, 'detail', b.id], queryFn: ({ signal }) => budgetApi.detail(ctx.scope!, space, b.id, signal), staleTime: 0 }), fresh => {
      if (mode === 'edit') setEditor({ month: fresh.periodStart, initial: fresh }); else { remove.clear(); setConfirmation(fresh); }
    }, false);
  };
  return <EvoraCard>
    <EvoraText variant="heading" accessibilityRole="header">{c.title}</EvoraText><EvoraText>{label} · {space.currencyCode}</EvoraText><EvoraText muted variant="caption">{c.monthNote}</EvoraText>
    <EvoraDateTimePicker dateOnly label={c.month} value={{ date: month, time: '12:00' }} onChange={v => { const next = budgetMonth(v.date); if (next) { setMonth(next.fromDate); setPage(1); } }} />
    <ChoiceChips label={c.state} value={includeInactive ? 'all' : 'active'} options={[{ value: 'active', label: c.activeOnly }, { value: 'all', label: c.all }]} onChange={v => { setIncludeInactive(v === 'all'); setPage(1); }} />
    {owner ? <EvoraButton label={c.add} icon="plus" onPress={() => { setNotice(null); setEditor({ month }); }} /> : <EvoraText muted>{c.readonly}</EvoraText>}
    {notice ? <EvoraText accessibilityLiveRegion="polite">{notice}</EvoraText> : null}
    {categories.isError ? <EvoraErrorState description={c.noCategory} onRetry={() => { void categories.refetch(); }} /> : null}
    {list.isError ? <EvoraErrorState description={c.error} onRetry={refresh} /> : list.isFetching || !list.data ? <EvoraLoading label={c.loading} /> : <>
      {!list.data.items.length ? <EvoraText>{c.empty}</EvoraText> : null}
      {list.data.items.map(b => { const value = comparison.data?.data.find(x => x.id === b.id); return <EvoraCard key={b.id} tone="soft">
        <EvoraText variant="label">{name(b)} · {b.periodStart.slice(0, 7)}</EvoraText><EvoraText>{exactMoney(b.amount, b.currencyCode, locale)}</EvoraText><EvoraBadge label={b.isActive ? c.active : c.inactive} tone="muted" />
        {b.isActive ? comparison.isFetching ? <EvoraLoading label={c.loading} /> : comparison.isError || !value ? <EvoraErrorState description={c.comparisonError} onRetry={() => { void comparison.refetch(); }} /> : <BudgetProgress value={value} currency={space.currencyCode} /> : null}
        <View style={styles.wrap}>{owner ? <><EvoraButton label={c.edit} accessibilityLabel={`${c.edit} · ${name(b)}`} variant="ghost" loading={action.pending} onPress={() => open(b, 'edit')} /><EvoraButton label={c.deactivate} accessibilityLabel={`${c.deactivate} · ${name(b)}`} disabled={!b.isActive} variant="danger" onPress={() => open(b, 'deactivate')} /></> : null}
          <EvoraButton label={c.history} accessibilityLabel={`${c.history} · ${name(b)}`} variant="ghost" onPress={() => setHistory(b)} /></View>
      </EvoraCard>; })}
      <View style={styles.wrap}><EvoraButton label={f.previous} disabled={page <= 1} variant="ghost" onPress={() => setPage(page - 1)} /><EvoraButton label={f.next} disabled={page * list.data.pageSize >= list.data.totalCount} variant="ghost" onPress={() => setPage(page + 1)} /></View>
    </>}
    {action.error ? <EvoraText accessibilityRole="alert">{c.error}</EvoraText> : null}
    {editor && owner ? <EvoraModal visible title={editor.initial ? c.edit : c.add} closeLabel={c.cancel} onClose={() => { setEditor(null); refresh(); }}>
      {categories.isError || !categories.data ? categories.isError ? <EvoraErrorState description={c.noCategory} onRetry={() => { void categories.refetch(); }} /> : <EvoraLoading label={c.loading} /> :
        <BudgetForm key={`${editor.initial?.id ?? 'new'}:${editor.month}`} ctx={ctx} initial={editor.initial} month={editor.month} categories={categories.data} label={label}
          onSaved={b => { setMonth(b.periodStart); setPage(1); setEditor(null); setNotice(c.saved + (!b.isActive ? ' ' + c.inactive : '')); }} />}
    </EvoraModal> : null}
    {confirmation && owner ? <EvoraModal visible title={c.confirm} closeLabel={c.cancel} onClose={() => setConfirmation(null)}><EvoraText>{c.confirmNote}</EvoraText><EvoraText>{name(confirmation)} · {confirmation.periodStart.slice(0, 7)} · {exactMoney(confirmation.amount, confirmation.currencyCode, locale)}</EvoraText>
      {remove.error ? <><EvoraText accessibilityRole="alert">{remove.error.status === 409 ? c.conflict : c.error}</EvoraText><EvoraButton label={c.reload} loading={action.pending} onPress={() => open(confirmation, 'deactivate')} /></> : null}
      <EvoraButton label={c.deactivate} variant="danger" disabled={!confirmation.isActive || remove.error?.status === 409} loading={remove.pending} onPress={() => { if (owner) void remove.run(() => budgetApi.deactivate(ctx.scope!, confirmation.id, confirmation.concurrencyToken), () => { setConfirmation(null); setNotice(c.removed); }); }} />
    </EvoraModal> : null}
    {history ? <EvoraModal visible title={c.history} closeLabel={c.cancel} onClose={() => setHistory(null)}><BudgetHistoryView key={history.id} ctx={ctx} budget={history} /></EvoraModal> : null}
  </EvoraCard>;
}
