import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Page } from './Page';
import { EvoraButton, EvoraEmptyState, EvoraErrorState, EvoraLoading, styles } from './ui';
import { copy as c, useLocale } from '../i18n';
// Explicit development/demo route; it is no longer offered in production-facing settings.
export function DesignStatesScreen() {
  useLocale(); const [view, setView] = useState<'empty' | 'loading' | 'error'>('empty');
  return <Page mode="demo" title={c.componentStates} subtitle={c.previewStates} back>
    <View style={styles.wrap}><EvoraButton label={c.demoLoading} variant="secondary" onPress={() => setView('loading')} /><EvoraButton label={c.demoError} variant="secondary" onPress={() => setView('error')} /></View>
    {view === 'loading' ? <><EvoraLoading /><EvoraButton label={c.close} variant="ghost" onPress={() => setView('empty')} /></> : view === 'error' ? <EvoraErrorState onRetry={() => setView('empty')} /> : <EvoraEmptyState title={c.emptyPreview} description={c.emptyPreviewBody} action={c.newTask} onAction={() => router.push('/task/edit')} />}
  </Page>;
}
