import { useLocale, uxCopy } from '../i18n/runtime';
import type { PropsWithChildren, ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View, useWindowDimensions, type RefreshControlProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useDemoStore } from '../demo/store';
import { copy as c } from '../i18n';
import { useAppTheme } from '../theme/useAppTheme';
import { spacing } from '../theme/tokens';
import { EvoraBadge, EvoraButton, EvoraHeader, EvoraText, Icon, styles } from './ui';
import { authCopy as a } from '../auth/copy';
import { householdCopy as h } from '../households/copy';
import { shoppingCopy as shopping } from '../shopping/copy';
import { taskCopy as task } from '../tasks/copy';

export function Page({ title, subtitle, back = false, right, children, mode = 'app', titleMaxLines, refreshControl }: PropsWithChildren<{ title?: string; subtitle?: string; back?: boolean; right?: ReactNode; mode?: 'demo' | 'auth' | 'household' | 'shopping' | 'tasks' | 'mixed' | 'app' | 'legal'; titleMaxLines?: number; refreshControl?: React.ReactElement<RefreshControlProps> }>) {
  useLocale();
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const notice = useDemoStore(state => state.notice);
  const setNotice = useDemoStore(state => state.setNotice);
  return <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <ScrollView refreshControl={refreshControl} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, padding: width < 380 ? 20 : spacing.xl, paddingBottom: 40, gap: spacing.xl, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <View style={[styles.row, { flexWrap: 'wrap' }]}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name="leaf" size={20} /><EvoraText variant="label" style={{ letterSpacing: 3 }}>{c.appName}</EvoraText></View><EvoraBadge label={mode === 'legal' ? uxCopy.draft : mode === 'app' ? uxCopy.application : mode === 'mixed' ? task.mixed : mode === 'tasks' ? task.real : mode === 'shopping' ? shopping.real : mode === 'household' ? h.real : mode === 'demo' ? `${c.demo} · ${c.demoCaption}` : a.account} tone="muted" /></View>
        {title ? <EvoraHeader title={title} subtitle={subtitle} titleMaxLines={titleMaxLines} right={right} onBack={back ? () => { if (router.canGoBack()) router.back(); else router.replace(mode === 'auth' || mode === 'legal' ? '/' : '/(tabs)/today'); } : undefined} /> : null}
        {mode === 'demo' && notice ? <View style={{ backgroundColor: colors.accentSoft, borderRadius: 16, padding: 14, gap: 4 }}>
          <EvoraText accessibilityLiveRegion="polite" variant="caption" style={{ color: colors.accent }}>{notice}</EvoraText><EvoraButton label={c.close} accessibilityLabel={c.noticeClose} onPress={() => setNotice(null)} variant="ghost" />
        </View> : null}
        {children}
        <EvoraText variant="caption" muted style={{ paddingTop: 8 }}>{mode === 'mixed' ? task.mixedNote : mode === 'tasks' ? task.note : mode === 'shopping' ? shopping.note : mode === 'household' ? h.note : mode === 'demo' ? c.demoNote : a.note}</EvoraText>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
