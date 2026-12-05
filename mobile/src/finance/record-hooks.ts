import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { QueryClient, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../auth/store';
import { session } from '../lib/http';
import { FinanceError } from './api';
import { useFinanceSelection } from './selection';
import type { useFinanceReports } from './hooks';
import type { Household } from '../households/types';
import type { Space } from './types';
export type FinanceContext = ReturnType<typeof useFinanceReports>;
const registries = new WeakMap<QueryClient, { keys: Set<string>; listeners: Set<() => void> }>();
export function useFinanceAction(ctx: FinanceContext, resource: string) {
  const client = useQueryClient(); let registry = registries.get(client);
  if (!registry) { registry = { keys: new Set(), listeners: new Set() }; registries.set(client, registry); }
  const state = registry; const key = JSON.stringify([...ctx.prefix, ctx.space.data?.id, ctx.space.data?.currencyCode, 'write', resource]);
  const subscribe = useMemo(() => (fn: () => void) => { state.listeners.add(fn); return () => { state.listeners.delete(fn); }; }, [state]);
  const pending = useSyncExternalStore(subscribe, () => state.keys.has(key), () => false);
  const mounted = useRef(true); const [error, setError] = useState<FinanceError | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const user = ctx.user?.id; const epoch = ctx.prefix[2]; const household = ctx.scope?.kind === 'Household' ? ctx.scope.householdId : null;
  const householdKey = JSON.stringify([...ctx.houses.scope, 'list']);
  const spaceKey = JSON.stringify([...ctx.prefix, 'space']); const spaceId = ctx.space.data?.id; const currency = ctx.space.data?.currencyCode;
  const current = useCallback(() => {
    const auth = useAuthStore.getState(); const selection = useFinanceSelection.getState();
    const selected = selection.user === user && selection.epoch === epoch ? selection.household : null;
    const selectedSpace = client.getQueryData<Space>(JSON.parse(spaceKey));
    return auth.status === 'authenticated' && auth.user?.id === user && session.epoch() === epoch && selected === household &&
      (!spaceId || selectedSpace?.id === spaceId && selectedSpace.currencyCode === currency) &&
      (!household || !!client.getQueryData<Household[]>(JSON.parse(householdKey))?.some(h => h.id === household));
  }, [client, user, epoch, household, householdKey, spaceKey, spaceId, currency]);
  async function run<T>(work: () => Promise<T>, success: (value: T) => void, invalidate = true) {
    if (state.keys.has(key) || !current()) return;
    state.keys.add(key); state.listeners.forEach(fn => fn()); if (mounted.current) setError(null);
    try {
      const result = await work();
      if (current()) {
        if (invalidate) void client.invalidateQueries({ queryKey: ctx.prefix, predicate: q => !q.queryKey.includes('space') && !q.queryKey.includes('draft') && !q.queryKey.includes('attempt') });
        if (mounted.current) success(result);
      }
    } catch (e) {
      if (current()) {
        if (household && e instanceof FinanceError && [403, 404].includes(e.status ?? 0)) void client.invalidateQueries({ queryKey: JSON.parse(householdKey) });
        if (mounted.current) setError(e instanceof FinanceError ? e : new FinanceError());
      }
    }
    finally { state.keys.delete(key); state.listeners.forEach(fn => fn()); }
  }
  return { client, pending, error, current, run, clear: () => setError(null) };
}
