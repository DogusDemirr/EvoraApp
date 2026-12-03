import { createAuthSystem } from '../auth/system';
import { secureTokens } from '../auth/storage';
import { useAuthStore } from '../auth/store';
export const { session, api: authApi, http } = createAuthSystem({
  url: () => process.env.EXPO_PUBLIC_API_URL, development: __DEV__, storage: secureTokens,
  notify: state => useAuthStore.setState(state),
});
