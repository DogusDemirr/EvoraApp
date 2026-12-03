import { useLocale } from '../i18n/runtime';
import { AuthNavigator } from '../auth/AuthNavigator';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProviders } from '../providers/AppProviders';
import { useAppTheme } from '../theme/useAppTheme';
import { useEffect, useRef, useState } from 'react';
import type { ErrorBoundaryProps } from 'expo-router';
import { flow } from '../diagnostics/flow';
import { Page } from '../components/Page';
import { EvoraButton, EvoraLoading, EvoraText } from '../components/ui';
import { authCopy as a } from '../auth/copy';
import { copy as c } from '../i18n';
import { AppState, Appearance, Platform } from 'react-native';
import { loadLanguagePreference, refreshDeviceLocale, usePreferences } from '../state/preferences';

export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  useLocale();
  const locked = useRef(false); const [busy, setBusy] = useState(false);
  useEffect(() => { flow.emit('runtime.error'); }, []);
  return <SafeAreaProvider><Page mode="auth" title={a.runtimeTitle}><EvoraText accessibilityRole="alert">{a.runtimeError}</EvoraText>
    {busy ? <EvoraLoading /> : <EvoraButton label={c.retry} onPress={() => {
      if (locked.current) return;
      locked.current = true; setBusy(true); flow.emit('runtime.retry');
      void Promise.resolve().then(retry).catch(() => { flow.emit('runtime.error'); }).finally(() => { locked.current = false; setBusy(false); });
    }} />}
  </Page></SafeAreaProvider>;
}

export default function RootLayout() {
  useLocale();
  useEffect(() => { flow.emit('root.mount'); return () => { flow.emit('root.unmount'); }; }, []);
  const theme = usePreferences(state => state.theme);
  useEffect(() => {
    void loadLanguagePreference();
    const listener = AppState.addEventListener('change', state => { if (state === 'active') refreshDeviceLocale(); });
    return () => listener.remove();
  }, []);
  useEffect(() => { if (Platform.OS !== 'web') Appearance.setColorScheme(theme === 'system' ? 'unspecified' : theme); }, [theme]);
  const { dark } = useAppTheme();
  return (
    <SafeAreaProvider>
      <AppProviders>
        <StatusBar style={dark ? 'light' : 'dark'} />
        <AuthNavigator />
      </AppProviders>
    </SafeAreaProvider>
  );
}
