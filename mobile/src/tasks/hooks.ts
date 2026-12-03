import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useFocusEffect } from 'expo-router';
import { QueryClient, useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useHouseholds } from '../households/hooks';
import { useHouseholdStore } from '../households/store';
import { session } from '../lib/http';
import { taskApi, TaskError } from './api';
import type { HouseholdTask, TaskFilter } from './types';
export const taskScope = (user: string | null, epoch: number, household: string | null) => ['tasks', user, epoch, household] as const;
export function useTaskContext() {
  const houses = useHouseholds();
  const scope = useMemo(() => taskScope(houses.user?.id ?? null, houses.scope[2], houses.activeId), [houses.user?.id, houses.scope, houses.activeId]);
  return { ...houses, scope, owner: houses.data?.find(h => h.id === houses.activeId)?.role === 'Owner' };
}
export type TaskContext = ReturnType<typeof useTaskContext>;
export function useTaskFocus(ctx: TaskContext) {
  const client = useQueryClient();
  useFocusEffect(useCallback(() => { void client.refetchQueries({ queryKey: ctx.scope, type: 'active' }); }, [client, ctx.scope]));
}
const options = { retry: false as const, staleTime: 0, refetchOnWindowFocus: true, refetchOnReconnect: true };
export function useTasks(ctx: TaskContext, filter: TaskFilter = {}) {
  return useInfiniteQuery({ ...options, queryKey: [...ctx.scope, 'list', filter], enabled: !!ctx.user && !!ctx.activeId,
    initialPageParam: 1, queryFn: ({ pageParam, signal }) => taskApi.list(ctx.activeId!, pageParam, filter, signal),
    getNextPageParam: last => last.page * last.pageSize < last.totalCount ? last.page + 1 : undefined });
}
export function useTaskDetail(ctx: TaskContext, id: string) {
  return useQuery({ ...options, queryKey: [...ctx.scope, 'detail', id], enabled: !!ctx.user && !!ctx.activeId && !!id,
    queryFn: ({ signal }) => taskApi.detail(ctx.activeId!, id, signal) });
}
export function useTaskHistory(ctx: TaskContext, id: string) {
  return useInfiniteQuery({ ...options, queryKey: [...ctx.scope, 'history', id], enabled: !!ctx.user && !!ctx.activeId && !!id,
    initialPageParam: 1, queryFn: ({ pageParam, signal }) => taskApi.history(ctx.activeId!, id, pageParam, signal),
    getNextPageParam: last => last.page * last.pageSize < last.totalCount ? last.page + 1 : undefined });
}
export const canEditTask = (task: HouseholdTask, userId: string | undefined, owner: boolean) => owner || task.createdByUserId === userId;
// Shared in-flight locks survive screen remounts, but are scoped to one QueryClient and identity.
const registries = new WeakMap<QueryClient, { keys: Set<string>; listeners: Set<() => void> }>();
function registry(client: QueryClient) { let value = registries.get(client); if (!value) { value = { keys: new Set(), listeners: new Set() }; registries.set(client, value); } return value; }
export function useTaskAction(ctx: TaskContext, resource = 'new') {
  const client = useQueryClient(); const state = registry(client); const key = JSON.stringify([...ctx.scope, 'write', resource]);
  const subscribe = useMemo(() => (fn: () => void) => { state.listeners.add(fn); return () => { state.listeners.delete(fn); }; }, [state]);
  const pending = useSyncExternalStore(subscribe, () => state.keys.has(key), () => false);
  const mounted = useRef(true); const [error, setError] = useState<TaskError | null>(null); const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const current = () => ctx.scope[2] === session.epoch() && ctx.activeId === useHouseholdStore.getState().activeId && ctx.user?.id === useHouseholdStore.getState().userId;
  async function run<T>(work: () => Promise<T>, success?: (value: T) => void, message?: string) {
    if (state.keys.has(key) || !current()) return;
    state.keys.add(key); state.listeners.forEach(fn => fn()); setError(null); setNotice(null);
    try {
      const value = await work();
      if (current()) {
        void client.invalidateQueries({ queryKey: ctx.scope });
        if (mounted.current) { if (message) setNotice(message); success?.(value); }
      }
    } catch (e) { if (current() && mounted.current) setError(e instanceof TaskError ? e : new TaskError()); }
    finally { state.keys.delete(key); state.listeners.forEach(fn => fn()); }
  }
  return { pending, error, notice, run, clear: () => setError(null), client };
}
