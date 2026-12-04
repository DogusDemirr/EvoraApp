import { useMutation, useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { authApi, http, session } from '../lib/http';
import { profileSchema, type Credentials, type Registration } from './types';
import { useAuthStore } from './store';
import { AuthError } from './errors';
export function useLogin() {
  // No credentials, tokens, or closures containing them in mutation variables/cache.
  const action = useRef<(() => Promise<void>) | null>(null);
  // Interactive credentials must not wait in Query's offline mutation queue.
  // Let the existing HTTP transport report failure; reconnect never replays login.
  const mutation = useMutation({ mutationFn: async () => { await action.current?.(); }, networkMode: 'always', retry: false, gcTime: 0 });
  return { reset: mutation.reset, async mutateAsync(work: () => Promise<void>) {
    if (action.current) throw new AuthError('busy', 'Devam eden işlem tamamlanana kadar bekleyin.');
    action.current = work;
    try { await mutation.mutateAsync(); } finally { action.current = null; }
  } };
}
export const login = (value: Credentials) => session.login(value);
export const register = async (value: Registration) => { await authApi.register(value); };
export function useProfile() {
  const user = useAuthStore(state => state.user);
  return useQuery({ queryKey: ['auth', 'me', user?.id], enabled: !!user, retry: false, queryFn: async () => profileSchema.parse((await http.get('/api/auth/me')).data), initialData: user ?? undefined });
}
export { authApi, session };
