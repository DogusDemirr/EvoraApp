import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../auth/store';
import { session } from '../lib/http';
import { householdApi, HouseholdError, householdMessage } from './api';
import { useHouseholdStore } from './store';
import type { Household, Member } from './types';
import { flow } from '../diagnostics/flow';

export function useHouseholds() {
  const user = useAuthStore(s => s.status === 'authenticated' ? s.user : null);
  const selected = useHouseholdStore();
  const epoch = session.epoch();
  const scope = useMemo(() => ['households', user?.id ?? null, epoch] as const, [user?.id, epoch]);
  const query = useQuery({ queryKey: [...scope, 'list'], enabled: !!user, queryFn: ({ signal }) => householdApi.list(signal), retry: false, staleTime: 30_000, refetchOnWindowFocus: 'always' });
  const activeId = user && query.data ? query.data.find(h => selected.userId === user.id && h.id === selected.activeId)?.id ?? query.data[0]?.id ?? null : null;
  useEffect(() => {
    if (user && query.data && (selected.userId !== user.id || selected.activeId !== activeId)) {
      flow.emit('households.selection', { count: query.data.length, outcome: activeId ? 'ok' : 'skipped' }); selected.select(user.id, activeId);
    }
  }, [user, query.data, selected, activeId]);
  return { ...query, scope, user, activeId, select: (id: string) => { if (user && query.data?.some(h => h.id === id)) { flow.emit('households.selection', { count: query.data.length, outcome: 'ok' }); selected.select(user.id, id); } } };
}
function useHouseholdResource<T>(id: string | null, part: string, fetch: (id: string, signal?: AbortSignal) => Promise<T>) {
  const houses = useHouseholds(); const client = useQueryClient();
  const detail = useQuery({ queryKey: [...houses.scope, part, id], enabled: !!houses.user && !!id, retry: false, staleTime: 0,
    queryFn: ({ signal }) => fetch(id!, signal) });
  useEffect(() => { if (detail.error instanceof HouseholdError && [403, 404].includes(detail.error.status ?? 0)) void client.invalidateQueries({ queryKey: [...houses.scope, 'list'] }); }, [detail.error, client, houses.scope]);
  return detail;
}
export const useHouseholdDetail = (id: string | null) => useHouseholdResource<Household>(id, 'detail', householdApi.detail);
export const useHouseholdMembers = (id: string | null) => useHouseholdResource<Member[]>(id, 'members', householdApi.members);
// Token-bearing mutations bypass the mutation cache; a synchronous lock also blocks double taps.
export function useHouseholdAction(householdScoped = true) {
  const client = useQueryClient();
  const busy = useRef(false); const mounted = useRef(true);
  const [pending, setPending] = useState(false); const [error, setError] = useState<string | null>(null);
  const clearError = useCallback(() => setError(null), []);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function run<T>(work: () => Promise<T>, success: (value: T) => void | Promise<void>, invitation = false) {
    if (busy.current) return;
    busy.current = true; setPending(true); setError(null);
    const epoch = session.epoch(); const active = useHouseholdStore.getState().activeId;
    try {
      const value = await work();
      if (mounted.current && epoch === session.epoch() && (!householdScoped || active === useHouseholdStore.getState().activeId)) await success(value);
    } catch (failure) {
      if (mounted.current && epoch === session.epoch()) {
        setError(householdMessage(failure, invitation));
        if (failure instanceof HouseholdError && [403, 404, 409].includes(failure.status ?? 0)) void client.invalidateQueries({ queryKey: ['households'] });
      }
    }
    finally { busy.current = false; if (mounted.current) setPending(false); }
  }
  return { pending, error, run, clearError };
}
