import { useState } from 'react';
import { router } from 'expo-router';
import { Page } from '../components/Page';
import { UsageGuide } from '../components/UsageGuide';
import { EvoraButton, EvoraCard, EvoraListItem, EvoraText } from '../components/ui';
import { session } from '../auth/hooks';
import { authCopy as a } from '../auth/copy';
import { copy as c } from '../i18n';
import { useLocale, uxCopy as u } from '../i18n/runtime';
import { householdCopy as h } from '../households/copy';

export function MoreScreen() {
  useLocale(); const [guide, setGuide] = useState(false);
  return <Page title={c.more} mode="app">
    <EvoraCard>
      <EvoraListItem title={c.household} icon="people" onPress={() => router.push('/household')} />
      <EvoraListItem title={h.members} icon="people" onPress={() => router.push('/household')} />
      <EvoraListItem title={c.profile} icon="people" onPress={() => router.push('/settings')} />
      <EvoraListItem title={c.settings} icon="settings" onPress={() => router.push('/settings')} />
      <EvoraListItem title={u.guide} icon="leaf" onPress={() => setGuide(true)} />
    </EvoraCard>
    <EvoraText variant="heading">{u.legal}</EvoraText>
    <EvoraCard><EvoraListItem title={u.kvkk} icon="leaf" onPress={() => router.push('/legal/kvkk')} /><EvoraListItem title={u.privacy} icon="leaf" onPress={() => router.push('/legal/privacy')} /></EvoraCard>
    <EvoraButton label={a.logout} variant="ghost" onPress={() => { void session.logout(); }} />
    {guide ? <UsageGuide visible onClose={() => setGuide(false)} /> : null}
  </Page>;
}
