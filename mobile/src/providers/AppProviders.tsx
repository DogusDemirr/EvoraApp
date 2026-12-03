import { useRef, useState, type PropsWithChildren } from 'react';
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import { AppState, Platform } from 'react-native';
import { useEffect } from 'react';
import { session } from '../lib/http';
import { useAuthStore } from '../auth/store';
import { useDemoStore } from '../demo/store';
import { useHouseholdStore } from '../households/store';
import { clearInvitation } from '../households/invitation';

export function AppProviders({ children }: PropsWithChildren) {
  const ownership = useRef(0);
  const [client] = useState(() => new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000, retry: 1 }, mutations: { retry: false } },
  }));

  useEffect(() => {
    const owner = ++ownership.current;
    const stillOwnsClient = () => ownership.current === owner;
    let identity = useAuthStore.getState().user?.id;
    const unsubscribe = useAuthStore.subscribe(state => {
      if (identity !== state.user?.id) {
        if (identity) clearInvitation();
        identity = state.user?.id;
        void client.cancelQueries(); client.clear(); useHouseholdStore.getState().reset();
        useDemoStore.getState().reset(); useDemoStore.getState().setNotice(null);
      }
    });
    void session.restore();
    return () => {
      unsubscribe();
      // Child observers unsubscribe after this parent effect cleanup and may
      // schedule GC, as can a pending fetch's cancellation finalizer. Wait for
      // both before clearing. A Strict Mode re-setup retains ownership and must
      // not have its live client cleared by an older cleanup.
      void client.cancelQueries().finally(() => {
        queueMicrotask(() => { if (stillOwnsClient()) client.clear(); });
      });
    };
  }, [client]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const subscription = AppState.addEventListener('change', (state) => {
      focusManager.setFocused(state === 'active');
      if (state === 'active' && useAuthStore.getState().status === 'authenticated') void session.token().catch(() => undefined);
    });
    return () => subscription.remove();
  }, []);

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
