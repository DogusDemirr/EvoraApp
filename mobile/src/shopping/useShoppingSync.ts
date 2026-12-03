import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { shoppingSync, type SyncState } from './sync';
export function useShoppingSync(keys: readonly QueryKey[], paused = false) {
  const client = useQueryClient(); const manager = shoppingSync(client);
  const latest = useRef({ keys, paused }); latest.current = { keys, paused };
  const lease = useRef<ReturnType<typeof manager.watch> | null>(null); const seen = useRef(false);
  const [state, setState] = useState<SyncState>('idle');
  useFocusEffect(useCallback(() => {
    const current = manager.watch(latest.current, setState); lease.current = current;
    if (seen.current) void manager.refresh(); seen.current = true;
    return () => { current.release(); if (lease.current === current) lease.current = null; };
  }, [manager]));
  const signature = JSON.stringify(keys);
  useEffect(() => { lease.current?.update(latest.current); }, [signature, paused]);
  return state;
}
