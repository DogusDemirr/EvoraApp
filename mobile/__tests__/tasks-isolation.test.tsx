import { act, cleanup, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider, useQueryClient, type Query } from '@tanstack/react-query';
import type { PropsWithChildren } from 'react';
import { AppProviders } from '../src/providers/AppProviders';
import { useTaskAction, useTaskContext, useTasks, taskScope } from '../src/tasks/hooks';
import { useHouseholdStore } from '../src/households/store';
import { authenticated, behavior, testSystem } from './auth-fixture';
import { addHouse, houseId, makeHouse, memberships, ownerId, secondUser } from './household-fixture';
import { seedTask, taskBehavior } from './task-fixture';
beforeEach(async () => { await authenticated(); });
const clients = new Set<QueryClient>();
const ownedQueries = new Set<Query>();
const subscriptions: (() => void)[] = [];
afterEach(async () => {
  // Detach observers before disposing test-owned clients; clearing while mounted
  // lets later observer unsubscription create a fresh five-minute GC timer.
  await cleanup();
  for (const client of clients) { await client.cancelQueries(); client.clear(); }
  // Identity-switch tests deliberately remove observed queries from the cache.
  // Retain their test-owned handles until teardown so late unsubscription cannot
  // leave an orphan GC timer outside QueryClient.clear()'s current cache.
  for (const query of ownedQueries) query.destroy();
  for (const unsubscribe of subscriptions) unsubscribe();
  ownedQueries.clear(); subscriptions.length = 0;
  clients.clear();
});
function useProbe() {
  const ctx = useTaskContext(); const query = useTasks(ctx); const action = useTaskAction(ctx, 'same-task'); const client = useQueryClient();
  if (!clients.has(client)) {
    clients.add(client);
    for (const query of client.getQueryCache().getAll()) ownedQueries.add(query);
    subscriptions.push(client.getQueryCache().subscribe(event => { if (event.type === 'added') ownedQueries.add(event.query); }));
  }
  return { ctx, query, action, client };
}
it('query scopes include account, session epoch and household independently', () => {
  expect(taskScope(ownerId, 1, houseId)).not.toEqual(taskScope(ownerId, 2, houseId));
  expect(taskScope(ownerId, 1, houseId)).not.toEqual(taskScope(secondUser.id, 1, houseId));
  expect(taskScope(ownerId, 1, houseId)).not.toEqual(taskScope(ownerId, 1, 'other-house'));
});
it('switching households immediately stops displaying old records and ignores a delayed old response', async () => {
  const other = '22222222-2222-4222-8222-222222222222'; addHouse(makeHouse(other)); seedTask(other, 'İkinci hanenin görevi', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd');
  const hook = await renderHook(useProbe, { wrapper: AppProviders }); await waitFor(() => expect(hook.result.current.query.data?.pages[0].items[0].title).toBe('Sunucudaki görev'));
  let release!: () => void; const deferred = new Promise<void>(r => { release = r; });
  taskBehavior.delay = async config => { if (config.url?.includes(houseId)) await deferred; };
  let refetch!: Promise<unknown>; await act(async () => { refetch = hook.result.current.query.refetch(); });
  await act(async () => useHouseholdStore.getState().select(ownerId, other));
  expect(hook.result.current.query.data?.pages[0].items.some(t => t.householdId === houseId) ?? false).toBe(false);
  await waitFor(() => expect(hook.result.current.query.data?.pages[0].items[0].title).toBe('İkinci hanenin görevi'));
  await act(async () => { release(); await refetch; }); expect(hook.result.current.ctx.activeId).toBe(other);
  expect(hook.result.current.query.data?.pages[0].items.every(t => t.householdId === other)).toBe(true);
});
it('logout clears task drafts/data and another account cannot see the old household', async () => {
  const hook = await renderHook(useProbe, { wrapper: AppProviders }); await waitFor(() => expect(hook.result.current.query.data).toBeDefined());
  const oldScope = hook.result.current.ctx.scope; const client = hook.result.current.client;
  client.setQueryData([...oldScope, 'draft', 'new'], { title: 'Private draft' });
  await act(async () => { await testSystem.session.logout(); }); expect(client.getQueriesData({ queryKey: oldScope })).toHaveLength(0);
  const other = '22222222-2222-4222-8222-222222222222'; addHouse(makeHouse(other)); memberships[other] = [{ ...memberships[other][0], userId: secondUser.id, displayName: secondUser.displayName }];
  seedTask(other, 'B hesabının görevi', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'); behavior.profile = secondUser;
  await act(async () => { await testSystem.session.login({ email: secondUser.email, password: 'only-test-1234' }); });
  await waitFor(() => expect(hook.result.current.query.data?.pages[0].items[0].title).toBe('B hesabının görevi'));
  expect(client.getQueriesData({ queryKey: oldScope })).toHaveLength(0);
});
it('shared write lock survives screen remount and suppresses an old completion callback', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const first = await renderHook(useProbe, { wrapper }); await waitFor(() => expect(first.result.current.ctx.activeId).toBe(houseId));
  let release!: () => void; const deferred = new Promise<string>(r => { release = () => r('ok'); }); const success = jest.fn(); let running!: Promise<void>;
  await act(async () => { running = first.result.current.action.run(() => deferred, success); });
  await first.unmount(); const second = await renderHook(useProbe, { wrapper }); await waitFor(() => expect(second.result.current.action.pending).toBe(true));
  const duplicate = jest.fn(async () => 'duplicate'); await act(async () => { await second.result.current.action.run(duplicate); }); expect(duplicate).not.toHaveBeenCalled();
  await act(async () => { release(); await running; }); expect(second.result.current.action.pending).toBe(false); expect(success).not.toHaveBeenCalled();
});
it('a late write after household switch cannot publish a notice or invoke navigation', async () => {
  const other = '22222222-2222-4222-8222-222222222222'; addHouse(makeHouse(other));
  const hook = await renderHook(useProbe, { wrapper: AppProviders }); await waitFor(() => expect(hook.result.current.ctx.activeId).toBe(houseId));
  let release!: () => void; const wait = new Promise<void>(r => { release = r; }); const success = jest.fn(); let run!: Promise<void>;
  await act(async () => { run = hook.result.current.action.run(() => wait, success, 'old success'); });
  await act(async () => useHouseholdStore.getState().select(ownerId, other));
  await act(async () => { release(); await run; }); expect(success).not.toHaveBeenCalled(); expect(hook.result.current.action.notice).toBeNull();
});
