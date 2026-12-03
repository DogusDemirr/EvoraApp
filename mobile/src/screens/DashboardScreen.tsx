import { useLocale, localeTag } from '../i18n/runtime';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Page } from '../components/Page';
import { EvoraAvatar, EvoraButton, EvoraCard, EvoraText, Icon, styles } from '../components/ui';
import { copy as c } from '../i18n';
import { useAppTheme } from '../theme/useAppTheme';
import { useAuthStore } from '../auth/store';
import { formatGreeting, getGreetingName } from '../greeting/greeting';
import { useGreetingPeriod } from '../greeting/useGreetingPeriod';
import { HouseholdSelector } from '../households/components';
import { DashboardShopping } from '../shopping/DashboardShopping';
import { DashboardTasks } from '../tasks/DashboardTasks';

export function DashboardScreen() {
  useLocale();
  const { colors } = useAppTheme();
  const user = useAuthStore(state => state.status === 'authenticated' ? state.user : null);
  const period = useGreetingPeriod();
  const name = getGreetingName(user?.displayName);
  const greeting = formatGreeting(period, name);
  return <Page mode="mixed" title={greeting} titleMaxLines={2} subtitle={c.dashboardBody} right={name ? <EvoraAvatar name={name} initials={Array.from(name)[0].toLocaleUpperCase(localeTag())} size={48} /> : undefined}>
    <HouseholdSelector />
    <EvoraCard tone="hero" style={{ padding: 28, gap: 20 }}>
      <View style={styles.row}><EvoraText variant="eyebrow" style={{ color: colors.heroMuted }}>{c.sharedSpace}</EvoraText><Icon name="leaf" color={colors.heroMuted} size={32} /></View>
      <EvoraText variant="title" style={{ color: colors.onHero }}>{c.heroTitle}</EvoraText><EvoraText style={{ color: colors.heroMuted }}>{c.heroBody}</EvoraText>
      <EvoraButton label={c.seeTasks} icon="arrow" onPress={() => router.navigate('/(tabs)/tasks')} style={{ alignSelf: 'flex-start' }} />
    </EvoraCard>
    <DashboardTasks />
    <DashboardShopping />
  </Page>;
}
