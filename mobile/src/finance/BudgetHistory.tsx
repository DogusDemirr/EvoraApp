import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';
import { EvoraButton, EvoraErrorState, EvoraLoading, EvoraText, styles } from '../components/ui';
import { useLocale } from '../i18n/runtime';
import { budgetApi } from './budget-api';
import { budgetCopy } from './budget-copy';
import { budgetSnapshot, type Budget } from './budget-types';
import { financeCopy } from './copy';
import { exactMoney } from './format';
import type { FinanceContext } from './record-hooks';
export function BudgetHistoryView({ ctx, budget }: { ctx: FinanceContext; budget: Budget }) {
  const locale = useLocale(); const c = budgetCopy(); const f = financeCopy(); const space = ctx.space.data!; const [page, setPage] = useState(1);
  const query = useQuery({ queryKey: [...ctx.prefix, space.id, space.currencyCode, 'budgets', 'history', budget.id, page],
    queryFn: ({ signal }) => budgetApi.history(ctx.scope!, space, budget.id, page, signal), retry: false });
  if (query.isError) return <EvoraErrorState description={c.error} onRetry={() => { void query.refetch(); }} />;
  if (!query.data || query.isFetching) return <EvoraLoading label={c.loading} />;
  return <>{!query.data.items.length ? <EvoraText>{c.noHistory}</EvoraText> : null}{query.data.items.map(h => <View key={h.id} style={{ gap: 6 }}>
    <EvoraText variant="label">{c.revision} {h.revision} · {h.action === 'Created' ? c.created : h.action === 'Updated' ? c.updated : c.deactivated}</EvoraText>
    <EvoraText>{new Date(h.atUtc).toLocaleString(locale === 'tr' ? 'tr-TR' : 'en-US')}</EvoraText>
    {[[c.before, h.beforeJson], [c.after, h.afterJson]].map(([label, json]) => { const value = budgetSnapshot(json, space); return value ? <EvoraText key={label}>{label}: {exactMoney(value.amount, space.currencyCode, locale)} · {value.month} · {value.active ? c.active : c.inactive}</EvoraText> : null; })}
  </View>)}<View style={styles.wrap}><EvoraButton label={f.previous} disabled={page <= 1} variant="ghost" onPress={() => setPage(page - 1)} /><EvoraButton label={f.next} disabled={page * query.data.pageSize >= query.data.totalCount} variant="ghost" onPress={() => setPage(page + 1)} /></View></>;
}
