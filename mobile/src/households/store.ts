import { create } from 'zustand';
// No server records, tokens or persistence. Selection lives only in the current account's memory.
export const useHouseholdStore = create<{ userId: string | null; activeId: string | null; select: (userId: string, activeId: string | null) => void; reset: () => void }>(set => ({
  userId: null, activeId: null,
  select: (userId, activeId) => set({ userId, activeId }), reset: () => set({ userId: null, activeId: null }),
}));
