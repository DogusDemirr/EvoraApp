import { create } from 'zustand';
import type { AuthState } from './types';
// Metadata only. Tokens and credentials never enter Zustand or persistence middleware.
export const useAuthStore = create<AuthState>(() => ({ status: 'restoring', user: null, message: null }));
