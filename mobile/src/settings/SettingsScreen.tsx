import { View } from 'react-native';
import { router } from 'expo-router';
import { Page } from '../components/Page';
import { ChoiceChips } from '../components/ChoiceChips';
import { EvoraAvatar, EvoraBadge, EvoraCard, EvoraErrorState, EvoraListItem, EvoraText, styles } from '../components/ui';
import { setLanguagePreference, usePreferences } from '../state/preferences';
import { useLocale, uxCopy as u } from '../i18n/runtime';
import { copy as c } from '../i18n';
import { useProfile } from '../auth/hooks';
import { useAuthStore } from '../auth/store';
import { authCopy as a } from '../auth/copy';
import { financeCopy } from '../finance/copy';
export function SettingsScreen() {
  const locale = useLocale(); const profile = useProfile(); const currentUser = useAuthStore(state => state.user); const user = profile.data ?? currentUser;
  const theme = usePreferences(state => state.theme); const setTheme = usePreferences(state => state.setTheme); const languageError = usePreferences(state => state.languageError);
  return <Page mode="app" title={c.profile} subtitle={c.profileBody} back>
    <EvoraText variant="heading" accessibilityRole="header">{u.account}</EvoraText>
    <EvoraCard><View style={styles.row}><EvoraAvatar name={user?.displayName ?? a.account} initials={user?.displayName.slice(0, 1) ?? '?'} size={64} /><View style={{ flex: 1, gap: 5 }}><EvoraText variant="label">{user?.displayName}</EvoraText><EvoraText muted>{user?.email}</EvoraText></View></View>
      <EvoraListItem title={c.household} icon="people" onPress={() => router.push('/household')} />
      <EvoraListItem title={financeCopy().title} icon="chart" onPress={() => router.navigate('/finance')} />
    </EvoraCard>
    {profile.isError ? <EvoraErrorState description={a.profileError} onRetry={() => { void profile.refetch(); }} /> : null}
    <EvoraText variant="heading" accessibilityRole="header">{u.application}</EvoraText>
    <EvoraCard><EvoraText variant="label">{c.language}</EvoraText><ChoiceChips label={c.language} value={locale} onChange={value => { void setLanguagePreference(value); }} options={[{ value: 'tr', label: c.turkish }, { value: 'en', label: u.english }]} />
      <EvoraText muted variant="caption">{u.languageNote}</EvoraText>{languageError ? <EvoraText accessibilityRole="alert">{u.languageSaveError}</EvoraText> : null}
      <EvoraText variant="label">{c.appearance}</EvoraText><ChoiceChips label={c.appearance} value={theme} onChange={setTheme} options={[{ value: 'system', label: c.systemTheme }, { value: 'light', label: c.lightTheme }, { value: 'dark', label: c.darkTheme }]} />
      <EvoraListItem title={c.notifications} icon="bell" onPress={() => router.push('/notifications')} right={<EvoraBadge label={u.comingSoon} tone="muted" />} />
    </EvoraCard>
  </Page>;
}
export function NotificationsScreen() {
  useLocale();
  return <Page mode="app" title={c.notifications} back><EvoraCard><EvoraBadge label={u.comingSoon} /><EvoraText>{u.notificationsSoon}</EvoraText></EvoraCard></Page>;
}
