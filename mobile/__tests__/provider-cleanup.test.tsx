import { StrictMode } from 'react';
import { Text } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { AppProviders } from '../src/providers/AppProviders';

let client: QueryClient;
function Consumer() {
  client = useQueryClient();
  const result = useQuery({ queryKey: ['provider-cleanup-test'], queryFn: async () => 'ready' });
  return <Text>{result.data ?? 'loading'}</Text>;
}
afterEach(() => { jest.useRealTimers(); });
it('disposes owned query GC timers after child observers unsubscribe', async () => {
  jest.useFakeTimers();
  const app = await render(<AppProviders><Consumer /></AppProviders>);
  await screen.findByText('ready');
  const query = client.getQueryCache().getAll()[0];
  await app.unmount();
  await act(async () => { jest.runAllTicks(); jest.advanceTimersByTime(0); });
  expect(query.getObserversCount()).toBe(0);
  expect(client.getQueryCache().getAll()).toHaveLength(0);
  jest.runAllTicks();
  expect(jest.getTimerCount()).toBe(0);
});
it('Strict Mode re-setup keeps the live client until the final unmount', async () => {
  jest.useFakeTimers();
  const app = await render(<StrictMode><AppProviders><Consumer /></AppProviders></StrictMode>);
  await screen.findByText('ready');
  expect(client.getQueryData(['provider-cleanup-test'])).toBe('ready');
  expect(client.getQueryCache().getAll()[0].getObserversCount()).toBe(1);
  await app.unmount();
  await act(async () => { jest.runAllTicks(); jest.advanceTimersByTime(0); });
  expect(client.getQueryCache().getAll()).toHaveLength(0);
  jest.runAllTicks();
  expect(jest.getTimerCount()).toBe(0);
});
