import { useLocale } from '../i18n/runtime';
import { Stack, usePathname } from 'expo-router';
import { useEffect } from 'react';
import { flow } from '../diagnostics/flow';
import { useAppTheme } from '../theme/useAppTheme';
import { useAuthStore } from './store';
import { getAuthenticatedDestination } from './navigation';
export function AuthNavigator() {
  useLocale();
  const { colors } = useAppTheme();
  const status = useAuthStore(state => state.status);
  const entry = useAuthStore(state => state.entry);
  const destination = getAuthenticatedDestination();
  const pathname = usePathname();
  useEffect(() => { flow.emit('NAVIGATION_TARGET', { target: status === 'authenticated' ? destination : status === 'restoring' ? '/session' : '/sign-in', state: status }); }, [status, destination]);
  useEffect(() => { flow.emit('navigation.path', { target: pathname }); }, [pathname]);
  useEffect(() => { flow.emit('navigation.target', { target: status === 'authenticated' ? destination : status === 'restoring' ? '/session' : '/sign-in', state: status }); }, [status, destination]);
  const blocking = status === 'restoring' || status === 'signing-out' || status === 'storage-error';
  const authenticated = status === 'authenticated';
  // Explicit targets keep restore, failed forms and real logout separate. Today is
  // the tab anchor; no private '/' alias or extra index redirect is needed.
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
    <Stack.Protected guard={blocking} redirectTo={authenticated ? destination : entry === 'sign-in' ? '/sign-in' : '/'}><Stack.Screen name="session" /></Stack.Protected>
    <Stack.Protected guard={!authenticated && !blocking} redirectTo={blocking ? '/session' : destination}>
      <Stack.Screen name="index" /><Stack.Screen name="sign-in" /><Stack.Screen name="sign-up" /><Stack.Screen name="forgot-password" /><Stack.Screen name="reset-password" />
    </Stack.Protected>
    <Stack.Protected guard={authenticated} redirectTo={blocking ? '/session' : '/sign-in'}>
      <Stack.Screen name="(tabs)" /><Stack.Screen name="settings" /><Stack.Screen name="household-setup" /><Stack.Screen name="households" /><Stack.Screen name="list/[id]" /><Stack.Screen name="task/edit" /><Stack.Screen name="household" /><Stack.Screen name="notifications" /><Stack.Screen name="design-states" /><Stack.Screen name="finance-reports" />
    </Stack.Protected>
    <Stack.Screen name="invite" />
    <Stack.Screen name="legal/kvkk" /><Stack.Screen name="legal/privacy" />
    <Stack.Screen name="+not-found" />
  </Stack>;
}
