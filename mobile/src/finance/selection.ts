import { useEffect } from 'react';
import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import { z } from 'zod';
import { session } from '../lib/http';

type Selection = { user: string | null; epoch: number; household: string | null; revision: number; failed: boolean };
export const useFinanceSelection = create<Selection>(() => ({ user: null, epoch: -1, household: null, revision: 0, failed: false }));
const key = (user: string) => 'evora.finance.scope.v1.' + user;
const savedSchema = z.object({ household: z.uuid().nullable() });
let writes: Promise<unknown> = Promise.resolve();
async function bounded<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('finance-preference')), 1500); })]); }
  finally { clearTimeout(timer); }
}
export function selectFinance(user: string, epoch: number, household: string | null) {
  if (session.epoch() !== epoch) return;
  const revision = useFinanceSelection.getState().revision + 1;
  useFinanceSelection.setState({ user, epoch, household, revision, failed: false });
  // Serialize the native writes themselves, including if UI timeout expires.
  // Neither this queue nor restore participates in authentication readiness.
  const write = writes.then(() => SecureStore.setItemAsync(key(user), JSON.stringify({ household })));
  writes = write.catch(() => undefined);
  void bounded(write).catch(() => { const now = useFinanceSelection.getState(); if (now.user === user && now.epoch === epoch && now.revision === revision) useFinanceSelection.setState({ failed: true }); });
}
export function useSelectedFinance(user: string | null, epoch: number) {
  const state = useFinanceSelection();
  useEffect(() => {
    if (!user || state.user === user && state.epoch === epoch) return;
    let active = true; const revision = useFinanceSelection.getState().revision;
    void bounded(SecureStore.getItemAsync(key(user))).then(value => {
      if (!active || session.epoch() !== epoch || useFinanceSelection.getState().revision !== revision) return;
      const parsed = value ? savedSchema.safeParse(JSON.parse(value)) : null;
      useFinanceSelection.setState({ user, epoch, household: parsed?.success ? parsed.data.household : null, failed: false });
    }).catch(() => { if (active && session.epoch() === epoch && useFinanceSelection.getState().revision === revision) useFinanceSelection.setState({ user, epoch, household: null, failed: true }); });
    return () => { active = false; };
  }, [user, epoch, state.user, state.epoch]);
  return { household: state.user === user && state.epoch === epoch ? state.household : null,
    failed: state.user === user && state.epoch === epoch && state.failed };
}
