import { useState } from 'react';
import { RefreshControl, View } from 'react-native';
import { Page } from '../components/Page';
import { ChoiceChips } from '../components/ChoiceChips';
import { EvoraBadge, EvoraButton, EvoraCard, EvoraErrorState, EvoraLoading, EvoraText, styles } from '../components/ui';
import { EvoraDateTimePicker } from '../components/EvoraDateTimePicker';
import { useLocale } from '../i18n/runtime';
import { FinanceError } from './api';
import { categoryName, financeCopy } from './copy';
import { calendarRange, exactMoney, rangeValid } from './format';
import { useFinanceReports } from './hooks';
import { ReportChart } from './ReportChart';
import type { Overview } from './types';
import { FinanceWorkbench } from './FinanceWorkbench';
import { FinanceSetup } from './FinanceSetup';
import { recordCopy } from './record-copy';

export function FinanceReportsScreen({ back = true }: { back?: boolean }) {
  const locale = useLocale(); const c = financeCopy(); const [range, setRange] = useState(() => calendarRange()); const [draft, setDraft] = useState(range); const [invalid, setInvalid] = useState(false); const [page, setPage] = useState(1);
  const ctx = useFinanceReports(range, page); const data = ctx.data;
  function preset(months: number) { const next = calendarRange(months); setRange(next); setDraft(next); setPage(1); setInvalid(false); }
  const failure = ctx.space.error ?? ctx.report.error; const status = failure instanceof FinanceError ? failure.status : undefined;
  const message = status === 403 ? c.denied : status === 404 ? ctx.space.isError ? c.spaceMissing : c.unavailable : status === 502 ? c.invalidResponse : status === 400 || status === 409 ? c.limited : c.network;
  const missingSpace = ctx.space.isError && status === 404;
  function apply() {
    if (!rangeValid(draft)) { setInvalid(true); return; }
    setInvalid(false);
    if (page === 1 && draft.fromDate === range.fromDate && draft.toDateExclusive === range.toDateExclusive) ctx.refresh();
    else { setRange({ ...draft }); setPage(1); }
  }
  return <Page title={c.title} subtitle={c.subtitle} back={back} mode="app" refreshControl={<RefreshControl refreshing={ctx.space.isFetching || ctx.report.isFetching} onRefresh={ctx.refresh} />} right={<EvoraButton label={c.refresh} onPress={ctx.refresh} variant="ghost" />}>
    <EvoraCard><EvoraText variant="heading">{c.scope}</EvoraText><ChoiceChips label={c.scope} value={ctx.house ?? 'personal'} onChange={id => { ctx.select(id === 'personal' ? null : id); setPage(1); }} options={[
      { value: 'personal', label: c.personal }, ...(ctx.houses.data ?? []).map(h => ({ value: h.id, label: `${c.shared} · ${h.name}` }))]} />
      {ctx.houses.isError ? <EvoraErrorState description={c.scopeMissing} onRetry={() => { void ctx.houses.refetch(); }} /> : null}
      {ctx.space.data && !ctx.space.isError && !ctx.space.isFetching ? <><EvoraText variant="label">{c.currency}</EvoraText><EvoraBadge label={ctx.space.data.currencyCode} /><EvoraText muted variant="caption">{c.currencyNote}</EvoraText></> : null}
    </EvoraCard>
    {ctx.preferenceFailed ? <EvoraText accessibilityRole="alert">{recordCopy().selectionWarning}</EvoraText> : null}
    {missingSpace && ctx.scope ? <FinanceSetup key={JSON.stringify(ctx.prefix)} ctx={ctx} /> : null}
    <EvoraCard><EvoraText variant="heading">{c.range}</EvoraText><View style={styles.wrap}><EvoraButton label={c.month} variant="ghost" onPress={() => preset(1)} /><EvoraButton label={c.year} variant="ghost" onPress={() => preset(12)} /></View>
      <EvoraDateTimePicker dateOnly label={c.from} value={{ date: draft.fromDate, time: '12:00' }} onChange={({ date }) => setDraft(x => ({ ...x, fromDate: date }))} />
      <EvoraDateTimePicker dateOnly label={c.to} value={{ date: draft.toDateExclusive, time: '12:00' }} onChange={({ date }) => setDraft(x => ({ ...x, toDateExclusive: date }))} />
      {invalid ? <EvoraText accessibilityRole="alert">{c.invalidRange}</EvoraText> : null}
      {missingSpace ? <EvoraText accessibilityRole="alert">{c.spaceMissing}</EvoraText> : null}
      <EvoraButton label={c.apply} disabled={!ctx.available || !ctx.space.data || ctx.space.isError} loading={ctx.space.isFetching || ctx.report.isFetching} onPress={apply} />
    </EvoraCard>
    {ctx.scope && ctx.space.data && !ctx.space.isError && !ctx.space.isFetching ? <FinanceWorkbench key={JSON.stringify([...ctx.prefix, ctx.space.data.id, ctx.space.data.currencyCode])} ctx={ctx} range={range} /> : null}
    {!ctx.available ? <EvoraText accessibilityRole="alert">{c.scopeMissing}</EvoraText> : failure ? <EvoraErrorState title={missingSpace ? c.spaceNotReady : undefined} description={missingSpace ? c.shoppingNote : message} onRetry={ctx.refresh} /> : !data ? <EvoraLoading label={c.loading} /> : <ReportBody data={data} locale={locale} page={page} setPage={setPage} />}
  </Page>;
}
export function ReportBody({ data: r, locale, page, setPage }: { data: Overview; locale: 'tr' | 'en'; page: number; setPage: (page: number) => void }) {
  useLocale(); const c = financeCopy(); const money = (value: string) => exactMoney(value, r.meta.currencyCode, locale);
  const rows = (values: [string, string][]) => values.map(([label, value]) => <View key={label} accessible accessibilityLabel={`${label}: ${money(value)}`} style={{ gap: 2 }}><EvoraText muted variant="label">{label}</EvoraText><EvoraText>{money(value)}</EvoraText></View>);
  return <>
    <EvoraCard><EvoraText variant="heading">{c.summary}</EvoraText>{!r.summary.purchaseCount && !r.summary.refundCount && !r.summary.incomeCount ? <EvoraText muted>{c.noRecords}</EvoraText> : null}
      {rows([[c.gross, r.summary.grossExpenses], [c.refunds, r.summary.refunds], [c.net, r.summary.netExpenses], [c.income, r.summary.income], [c.difference, r.summary.recordedDifference]])}<EvoraText variant="caption" muted>{c.differenceNote}</EvoraText>
    </EvoraCard>
    <EvoraCard><EvoraText variant="heading">{c.trend}</EvoraText>{r.monthlyTrend.map(x => <View key={x.month} accessible accessibilityLabel={`${x.month.slice(0, 7)}: ${c.net} ${money(x.totals.netExpenses)}`} style={{ gap: 4 }}><EvoraText variant="label">{x.month.slice(0, 7)}</EvoraText><EvoraText>{c.net} {money(x.totals.netExpenses)} · {c.income} {money(x.totals.income)} · {c.refunds} {money(x.totals.refunds)}</EvoraText></View>)}</EvoraCard>
    <EvoraCard><EvoraText variant="heading">{c.budgets}</EvoraText>{!r.budgetComparison.length ? <EvoraText muted>{c.noBudgets}</EvoraText> : r.budgetComparison.map(b => <View key={b.id} style={{ gap: 8 }}>
      <EvoraText variant="label">{b.categoryId === null ? c.general : categoryName(b.categoryCode!, b.categoryName)} · {b.periodStart.slice(0, 7)}</EvoraText>{rows([[c.limit, b.amount], [c.spent, b.spent], [c.remaining, b.remaining], [c.over, b.overBudget]])}
      <EvoraText>{c.percentage}: {b.percentage === null ? c.undefined : `${locale === 'tr' ? b.percentage.replace('.', ',') : b.percentage}%`}</EvoraText>{b.isPartialPeriod ? <EvoraText muted>{c.partial}</EvoraText> : null}
    </View>)}</EvoraCard>
    <EvoraCard><EvoraText variant="heading">{c.upcoming}</EvoraText><EvoraText muted>{c.planned}</EvoraText>{rows([[c.pendingTotal, r.upcomingPayments.pendingAmount]])}
      {!r.upcomingPayments.payments.totalCount ? <EvoraText muted>{c.noPayments}</EvoraText> : r.upcomingPayments.payments.items.map(p => <View key={p.id} style={{ gap: 4 }}><EvoraText variant="label">{p.description ?? categoryName(p.categoryCode, p.categoryName)}</EvoraText><EvoraText>{p.dueOn} · {money(p.amount)}</EvoraText></View>)}
      <View style={styles.wrap}><EvoraButton label={c.previous} disabled={page <= 1} variant="ghost" onPress={() => setPage(page - 1)} /><EvoraButton label={c.next} disabled={page * r.upcomingPayments.payments.pageSize >= r.upcomingPayments.payments.totalCount} variant="ghost" onPress={() => setPage(page + 1)} /></View>
    </EvoraCard>
    <EvoraText muted variant="caption">{r.meta.reportTimeZone} · {r.meta.fromDate} — {r.meta.toDateExclusive} · {c.asOf}: {new Date(r.meta.generatedAtUtc).toLocaleString(locale === 'tr' ? 'tr-TR' : 'en-US')}</EvoraText>
    <EvoraCard><EvoraText variant="heading">{c.distribution}</EvoraText>{r.categories.length ? <ReportChart totalLabel={money(r.summary.grossExpenses)} rows={r.categories.map(x => ({ id: x.categoryId, colorKey: x.code, label: categoryName(x.code, x.name), value: x.grossExpenses, exact: `${c.net} ${money(x.netExpenses)} · ${c.gross} ${money(x.grossExpenses)} · ${c.refunds} ${money(x.refunds)}` }))} /> : <EvoraText muted>{c.noCategories}</EvoraText>}</EvoraCard>
  </>;
}
