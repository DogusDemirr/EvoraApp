import { act, render, waitFor, cleanup } from '@testing-library/react-native';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { AppProviders } from '../src/providers/AppProviders';
import { useLists, useShoppingContext, shoppingScope } from '../src/shopping/hooks';
import { authenticated, testSystem, testUser, behavior } from './auth-fixture';
import { houseId, secondUser } from './household-fixture';
import { useHouseholdStore } from '../src/households/store';
let client: QueryClient;
afterEach(async () => { await cleanup(); if (client) { await client.cancelQueries(); client.clear(); } });
function Probe() {
  client = useQueryClient();
  // This test owns its cache lifetime explicitly. Query-core schedules GC again in
  // fetch.finally, including queries removed during logout; avoid five-minute timers
  // after removal while still cancelling/clearing the real cache in afterEach.
  client.setDefaultOptions({ queries: { ...client.getDefaultOptions().queries, gcTime: Infinity } });
  const ctx = useShoppingContext(); useLists(ctx); return null;
}
it('query key kullanıcı, epoch ve hane ile ayrılır; logout gerçek query cache içeriğini temizler', async () => {
  await authenticated(); const epoch = testSystem.session.epoch(); await render(<AppProviders><Probe /></AppProviders>);
  const key = [...shoppingScope(testUser.id, epoch, houseId), 'lists', false];
  await waitFor(() => expect(client.getQueryData(key)).toBeDefined());
  await act(async () => testSystem.session.logout());
  expect(client.getQueryData(key)).toBeUndefined();
  expect(client.getQueryCache().getAll().filter(q => q.queryKey[0] === 'shopping' && q.queryKey[1] === testUser.id)).toHaveLength(0);
  behavior.profile = secondUser; await act(async () => testSystem.session.login({ email: secondUser.email, password: 'only-test-1234' }));
  await waitFor(() => expect(useHouseholdStore.getState().userId).toBe(secondUser.id));
  expect(client.getQueryData(key)).toBeUndefined();
});
it('aynı kullanıcının iki hane cache kaydı farklıdır; aktif hane değişikliği eski sonucu yeni anahtara taşımaz', () => {
  expect(shoppingScope(testUser.id, 1, houseId)).not.toEqual(shoppingScope(testUser.id, 1, 'other'));
  expect(shoppingScope(testUser.id, 1, houseId)).not.toEqual(shoppingScope(secondUser.id, 1, houseId));
  expect(shoppingScope(testUser.id, 1, houseId)).not.toEqual(shoppingScope(testUser.id, 2, houseId));
});
