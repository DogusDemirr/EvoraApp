import { useLocale } from '../i18n/runtime';
import { View } from 'react-native';
import { Page } from '../components/Page';
import { EvoraButton, EvoraCard, EvoraText, Icon } from '../components/ui';
import { useAppTheme } from '../theme/useAppTheme';
import { radius, spacing } from '../theme/tokens';
import { authCopy as a } from '../auth/copy';

export function RegistrationSuccess({ onSignIn }: { onSignIn: () => void }) {
  useLocale();
  const { colors } = useAppTheme();
  return <Page mode="auth">
    <EvoraCard style={{ gap: spacing.xl, paddingVertical: spacing.section }}>
      <View accessible={false} style={{ alignSelf: 'center', width: 104, height: 104, borderRadius: radius.pill, backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accent, justifyContent: 'center', alignItems: 'center' }}><Icon name="check" size={52} color={colors.accent} /></View>
      <EvoraText accessibilityRole="header" accessibilityLiveRegion="polite" variant="title" style={{ textAlign: 'center' }}>{a.registeredTitle}</EvoraText>
      <EvoraText muted style={{ textAlign: 'center' }}>{a.registeredBody}</EvoraText>
      <EvoraButton label={a.registeredLogin} onPress={onSignIn} />
    </EvoraCard>
  </Page>;
}
