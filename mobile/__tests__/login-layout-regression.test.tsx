import { render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { View } from 'react-native';
import MainTabs from '../src/app/(tabs)/_layout';
import { authenticated } from './auth-fixture';
import { householdApi } from '../src/households/api';

jest.mock('expo-router', () => {
  const React = jest.requireActual('react');
  const RN = jest.requireActual('react-native');
  const Tabs = Object.assign(() => React.createElement(RN.View, { testID: 'stable-tabs-navigator' }), { Screen: () => null });
  return { Tabs, Redirect: () => null, router: { push: jest.fn() } };
});
it('REGRESSION: tab layout mounts its navigator immediately while household list is unresolved', async () => {
  await authenticated();
  const pending = jest.spyOn(householdApi, 'list').mockImplementation(() => new Promise(() => {}));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  try {
    await render(<QueryClientProvider client={client}><View><MainTabs /></View></QueryClientProvider>);
    expect(screen.getByTestId('stable-tabs-navigator')).toBeOnTheScreen();
  } finally { pending.mockRestore(); client.clear(); }
});
