import { useLocale } from '../i18n/runtime';
import { Pressable, View } from 'react-native';
import { useAppTheme } from '../theme/useAppTheme';
import { EvoraText, styles } from './ui';

export function ChoiceChips<T extends string>({ label, options, value, onChange, disabled = false }: { label: string; options: { value: T; label: string }[]; value: T; onChange: (value: T) => void; disabled?: boolean }) {
  useLocale();
  const { colors } = useAppTheme();
  return <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.wrap}>{options.map(option => <Pressable key={option.value} accessibilityRole="radio" accessibilityLabel={option.label} accessibilityState={{ checked: value === option.value, disabled }} disabled={disabled} onPress={() => onChange(option.value)}
    style={{ paddingHorizontal: 18, paddingVertical: 14, minHeight: 48, borderRadius: 16, backgroundColor: value === option.value ? colors.accent : colors.surface, borderWidth: 1, borderColor: value === option.value ? colors.accent : colors.border }}>
    <EvoraText variant="label" style={{ color: value === option.value ? colors.onAccent : colors.secondary }}>{option.label}</EvoraText>
  </Pressable>)}</View>;
}
