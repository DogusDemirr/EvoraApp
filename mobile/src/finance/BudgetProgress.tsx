import { View } from 'react-native';
import { EvoraText } from '../components/ui';
import { useAppTheme } from '../theme/useAppTheme';
import { useLocale } from '../i18n/runtime';
import { categoryName, financeCopy } from './copy';
import { exactMoney } from './format';
import { budgetBar, type BudgetComparison } from './budget-types';
import { budgetCopy } from './budget-copy';

export function BudgetProgress({ value, currency }: { value: BudgetComparison; currency: string }) {
  const locale = useLocale(); const { colors } = useAppTheme(); const c = budgetCopy(); const f = financeCopy();
  const money = (v: string) => exactMoney(v, currency, locale); const bar = budgetBar(value);
  const title = `${value.categoryId === null ? f.general : categoryName(value.categoryCode!, value.categoryName)} · ${value.periodStart.slice(0, 7)}`;
  const percentage = value.percentage === null ? f.undefined : (locale === 'tr' ? value.percentage.replace('.', ',') : value.percentage) + '%';
  const description = `${title}. ${f.limit}: ${money(value.amount)}. ${f.spent}: ${money(value.spent)}. ${f.remaining}: ${money(value.remaining)}. ${f.over}: ${money(value.overBudget)}. ${f.percentage}: ${percentage}`;
  return <View style={{ gap: 8 }}>
    <EvoraText variant="label">{title}</EvoraText>
    {[[f.limit, value.amount], [f.spent, value.spent], [f.remaining, value.remaining], [f.over, value.overBudget]].map(([label, amount]) => <View key={label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}><EvoraText muted>{label}</EvoraText><EvoraText>{money(amount)}</EvoraText></View>)}
    <EvoraText>{f.percentage}: {percentage}</EvoraText>
    {bar === null ? <EvoraText accessibilityLabel={description} muted>{value.spent.startsWith('-') ? c.negative : c.unavailable}</EvoraText> :
      <View accessible accessibilityRole="progressbar" accessibilityLabel={title} accessibilityValue={{ min: 0, max: 100, now: bar, text: description }} style={{ height: 12, overflow: 'hidden', borderRadius: 6, backgroundColor: colors.raised }}>
        <View style={{ width: `${bar}%`, height: '100%', backgroundColor: Number(value.percentage) > 100 ? colors.danger : colors.accent }} />
      </View>}
    {value.isPartialPeriod ? <EvoraText muted>{f.partial}</EvoraText> : null}
  </View>;
}
