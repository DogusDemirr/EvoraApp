import { useLocale } from '../i18n/runtime';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Page } from '../components/Page';
import { HomeIllustration } from '../components/HomeIllustration';
import { EvoraButton, EvoraText, Icon } from '../components/ui';
import { copy as c } from '../i18n';

export function OnboardingScreen() {
  useLocale();
  return <Page mode="auth">
    <HomeIllustration />
    <View style={{ gap: 16 }}><EvoraText variant="display" accessibilityRole="header">{c.welcomeTitle}</EvoraText><EvoraText muted>{c.welcomeBody}</EvoraText></View>
    <View style={{ gap: 16 }}>{[c.welcomeFeature1, c.welcomeFeature2, c.welcomeFeature3].map(text => <View key={text} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}><Icon name="check" size={18} /><EvoraText variant="label" style={{ flex: 1 }}>{text}</EvoraText></View>)}</View>
    <View style={{ gap: 8, marginTop: 8 }}><EvoraButton label={c.start} icon="arrow" onPress={() => router.push('/sign-up')} /><EvoraButton label={c.haveAccount} variant="ghost" onPress={() => router.push('/sign-in')} /></View>
    <EvoraText variant="caption" muted style={{ textAlign: 'center' }}>{c.welcomeFoot}</EvoraText>
  </Page>;
}
