import { useEffect, useRef, useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useHouseholds } from '../households/hooks';
import { useHouseholdStore } from '../households/store';
import { session } from '../lib/http';
import { shoppingApi, ShoppingError } from './api';
export const shoppingScope = (user: string | null, epoch: number, household: string | null) => ['shopping', user, epoch, household] as const;
export function useShoppingContext() {
  const houses = useHouseholds();
  return { ...houses, scope: shoppingScope(houses.user?.id ?? null, houses.scope[2], houses.activeId) };
}
export type ShoppingContext = ReturnType<typeof useShoppingContext>;
export function useLists(ctx: ShoppingContext, archived = false) {
  const query = useInfiniteQuery({ queryKey: [...ctx.scope, 'lists', archived], enabled: !!ctx.activeId && !!ctx.user,
    queryFn: ({ pageParam, signal }) => shoppingApi.lists(ctx.activeId!, pageParam, archived, signal), initialPageParam: 1,
    getNextPageParam: last => last.page * last.pageSize < last.totalCount ? last.page + 1 : undefined, retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false, staleTime: 0 });
  useAccessRecovery(query.error, ctx);
  return query;
}
export function useShoppingDetail(ctx: ShoppingContext, id: string) {
  const q = useQuery({ queryKey: [...ctx.scope, 'detail', id], enabled: !!ctx.activeId && !!ctx.user, queryFn: ({ signal }) => shoppingApi.detail(ctx.activeId!, id, signal), retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false, staleTime: 0 });
  useAccessRecovery(q.error, ctx); return q;
}
export function useItems(ctx: ShoppingContext, id: string) {
  const q = useQuery({ queryKey: [...ctx.scope, 'items', id], enabled: !!ctx.activeId && !!ctx.user && !!id, queryFn: ({ signal }) => shoppingApi.allItems(ctx.activeId!, id, signal), retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false, refetchOnMount: 'always', staleTime: 30_000 });
  useAccessRecovery(q.error, ctx); return q;
}
function useAccessRecovery(error: unknown, ctx: ShoppingContext) {
  const client = useQueryClient();
  const userId = ctx.user?.id; const epoch = ctx.scope[2];
  useEffect(() => {
    if (error instanceof ShoppingError && [403, 404].includes(error.status ?? 0)) void client.invalidateQueries({ queryKey: ['households', userId, epoch, 'list'] });
  }, [error, client, userId, epoch]);
}
// Synchronous lock, no mutation retry, server-confirmed UI, stale session/household suppression.
export function useShoppingAction(ctx: ShoppingContext) {
  const client = useQueryClient(); const lock = useRef(false); const mounted = useRef(true);
  const [pending, setPending] = useState(false); const [error, setError] = useState<ShoppingError | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const current = () => mounted.current && ctx.scope[2] === session.epoch() && ctx.activeId === useHouseholdStore.getState().activeId;
  async function run<T>(work: () => Promise<T>, success?: (value: T) => void) {
    if (lock.current || error) return; lock.current = true; setPending(true);
    try { const result = await work(); if (current()) { await client.invalidateQueries({ queryKey: ctx.scope }); if (current()) success?.(result); } }
    catch (failure) { if (current()) { const e = failure instanceof ShoppingError ? failure : new ShoppingError(); setError(e); if ([403, 404].includes(e.status ?? 0)) void client.invalidateQueries({ queryKey: ['households'] }); } }
    finally { lock.current = false; if (mounted.current) setPending(false); }
  }
  async function reload() {
    if (lock.current) return false; lock.current = true; setPending(true);
    try { await client.refetchQueries({ queryKey: ctx.scope, type: 'active' }, { throwOnError: true }); if (current()) setError(null); return current(); }
    catch { if (current()) setError(new ShoppingError()); return false; }
    finally { lock.current = false; if (mounted.current) setPending(false); }
  }
  return { pending, error, run, reload, clear: () => setError(null), client };
}
