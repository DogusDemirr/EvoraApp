import { useLocale } from '../i18n/runtime';
import { View } from 'react-native';
import { useAppTheme } from '../theme/useAppTheme';
import { EvoraText, Icon } from './ui';
import { copy as c } from '../i18n';

export function HomeIllustration() {
  useLocale();
  const { colors } = useAppTheme();
  return <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ height: 260, alignItems: 'center', justifyContent: 'center' }}>
    <View style={{ position: 'absolute', width: 230, height: 230, borderRadius: 115, backgroundColor: colors.accentSoft }} />
    <View style={{ position: 'absolute', width: 190, height: 190, borderRadius: 95, borderWidth: 1, borderColor: colors.border }} />
    <View style={{ width: 174, height: 172, backgroundColor: colors.surface, borderRadius: 28, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', gap: 16, transform: [{ rotate: '-6deg' }] }}>
      <Icon name="home" size={60} /><View style={{ flexDirection: 'row', gap: 6 }}>{['D', 'E', 'De'].map(initial => <View key={initial} style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}><EvoraText allowFontScaling={false} variant="caption" style={{ color: colors.accent }}>{initial}</EvoraText></View>)}</View>
    </View>
    <View style={{ position: 'absolute', bottom: 10, right: 0, borderRadius: 18, backgroundColor: colors.hero, padding: 16, flexDirection: 'row', gap: 10, alignItems: 'center', transform: [{ rotate: '4deg' }] }}><Icon name="check" color={colors.onHero} size={20} /><EvoraText allowFontScaling={false} variant="label" style={{ color: colors.onHero }}>{c.tasks}</EvoraText></View>
    <View style={{ position: 'absolute', top: 8, left: 4, borderRadius: 18, backgroundColor: colors.surface, padding: 14, flexDirection: 'row', gap: 10, alignItems: 'center', borderWidth: 1, borderColor: colors.border }}><Icon name="bag" size={20} /><EvoraText allowFontScaling={false} variant="label">{c.shopping}</EvoraText></View>
  </View>;
}
