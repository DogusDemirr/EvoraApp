import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { EvoraText } from '../components/ui';
import { useAppTheme } from '../theme/useAppTheme';
import { useLocale } from '../i18n/runtime';
import { financeCopy } from './copy';
import { categoryColor, donutSegments } from './donut';

export function ReportChart({ rows, totalLabel }: { rows: { id: string; colorKey?: string; label: string; value: string; exact: string }[]; totalLabel?: string }) {
  const { colors, dark } = useAppTheme(); const locale = useLocale(); const c = financeCopy();
  const segments = donutSegments(rows.map(row => row.value)); const circumference = 2 * Math.PI * 88;
  const share = (index: number) => segments.length ? (segments[index].fraction).toLocaleString(locale === 'tr' ? 'tr-TR' : 'en-US', { style: 'percent', maximumFractionDigits: 1 }) : '';
  return <View style={{ gap: 20 }}>
    {segments.length ? <View testID="finance-donut" accessible accessibilityRole="image" accessibilityLabel={`${c.distribution}: ${totalLabel ?? ''}`} style={{ width: '100%', maxWidth: 280, aspectRatio: 1, alignSelf: 'center' }}>
      <Svg width="100%" height="100%" viewBox="0 0 240 240" accessible={false}>
        <Circle cx={120} cy={120} r={88} stroke={colors.raised} strokeWidth={32} fill="none" />
        {rows.map((row, index) => segments[index].fraction > 0 ? <Circle key={row.id} cx={120} cy={120} r={88} fill="none" stroke={categoryColor(row.colorKey ?? row.id, dark)} strokeWidth={32}
          strokeDasharray={[segments[index].fraction * circumference, (1 - segments[index].fraction) * circumference]} strokeDashoffset={-segments[index].offset * circumference} rotation={-90} origin="120,120" /> : null)}
      </Svg>
      <View pointerEvents="none" style={{ position: 'absolute', inset: 0, justifyContent: 'center', alignItems: 'center' }}>
        <View style={{ width: '55%', gap: 4 }}><EvoraText variant="caption" muted style={{ textAlign: 'center' }}>{c.gross}</EvoraText>{totalLabel ? <EvoraText variant="label" style={{ textAlign: 'center' }}>{totalLabel}</EvoraText> : null}</View>
      </View>
    </View> : <EvoraText muted>{c.noDistribution}</EvoraText>}
    {rows.map((row, index) => <View key={row.id} accessible accessibilityLabel={`${row.label}: ${row.exact}${share(index) ? ' · ' + share(index) : ''}`} style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <View testID={`finance-color-${row.id}`} accessible={false} style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: categoryColor(row.colorKey ?? row.id, dark) }} />
        <EvoraText variant="label" style={{ flex: 1 }}>{row.label}</EvoraText><EvoraText variant="label">{share(index)}</EvoraText>
      </View><EvoraText>{row.exact}</EvoraText>
    </View>)}
    <EvoraText muted variant="caption">{c.distributionNote}</EvoraText>
  </View>;
}
