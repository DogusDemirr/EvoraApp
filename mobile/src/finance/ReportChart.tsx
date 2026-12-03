import { View } from 'react-native';
import { EvoraText } from '../components/ui';
import { useAppTheme } from '../theme/useAppTheme';
import { barFraction } from './format';

export function ReportChart({ rows }: { rows: { id: string; label: string; value: string; exact: string }[] }) {
  const { colors } = useAppTheme(); const maximum = Math.max(0, ...rows.map(x => Math.abs(Number(x.value))));
  return <View style={{ gap: 16 }}>{rows.map(row => <View key={row.id} accessible accessibilityLabel={`${row.label}: ${row.exact}`} style={{ gap: 6 }}>
    <EvoraText variant="label">{row.label}</EvoraText><EvoraText>{row.exact}</EvoraText>
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ height: 10, flexDirection: 'row', backgroundColor: colors.raised, borderRadius: 5 }}>
      <View style={{ width: '50%', alignItems: 'flex-end', borderEndWidth: 1, borderColor: colors.controlBorder }}><View style={{ height: 10, width: `${row.value.startsWith('-') ? barFraction(row.value, maximum) * 100 : 0}%`, backgroundColor: colors.danger }} /></View>
      <View style={{ width: '50%' }}><View style={{ height: 10, width: `${!row.value.startsWith('-') ? barFraction(row.value, maximum) * 100 : 0}%`, backgroundColor: colors.accent }} /></View>
    </View>
  </View>)}</View>;
}
