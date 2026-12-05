import { AxiosError, type AxiosAdapter } from 'axios';
import { createAuthSystem } from '../src/auth/system';
import { useAuthStore } from '../src/auth/store';
import type { SavedSession } from '../src/auth/types';
import { householdResponse, resetHouseholds } from './household-fixture';
import { shoppingResponse, resetShopping } from './shopping-fixture';
import { taskResponse, resetTasks } from './task-fixture';
import { financeResponse, resetFinance } from './finance-fixture';
import { avatarResponse, resetAvatar } from './avatar-fixture';

export const testUser = { id: 'cfbcd339-ef9a-43dc-9a0f-81e754fb5eb1', email: 'demo@example.test', displayName: 'Test Kullanıcı' };
export let saved: SavedSession | null = null;
export const requests: string[] = [];
export const behavior = { loginStatus: 200, registerStatus: 201, forgotStatus: 202, refreshStatus: 200, meStatus: 200, offline: false, timeout: false, profile: testUser };
let sequence = 0;
export const testAdapter: AxiosAdapter = async config => {
  const url = config.url ?? ''; requests.push(url);
  if (behavior.offline) throw new AxiosError('offline', 'ERR_NETWORK', config);
  if (behavior.timeout) throw new AxiosError('timeout', 'ECONNABORTED', config);
  if (url === '/api/users/me/avatar') return avatarResponse(config, behavior.profile.id);
  if (url.includes('/finance')) return financeResponse(config, behavior.profile);
  if (url.includes('/shopping-lists')) return shoppingResponse(config, behavior.profile);
  if (url.includes('/tasks')) return taskResponse(config, behavior.profile);
  if (url.startsWith('/api/households')) return householdResponse(config, behavior.profile);
  let status = 200; let data: unknown = behavior.profile;
  if (url.endsWith('/login') || url.endsWith('/refresh')) {
    status = url.endsWith('/login') ? behavior.loginStatus : behavior.refreshStatus;
    sequence++;
    data = { accessToken: `test-access-${sequence}`, refreshToken: String(sequence % 10).repeat(86), accessTokenExpiresAt: new Date(Date.now() + 300_000).toISOString(), user: behavior.profile };
  } else if (url.endsWith('/register')) status = behavior.registerStatus;
  else if (url.endsWith('/forgot-password')) status = behavior.forgotStatus;
  else if (url.endsWith('/logout') || url.endsWith('/reset-password')) { status = 204; data = undefined; }
  else if (url.endsWith('/me')) status = behavior.meStatus;
  const response = { data, status, statusText: '', headers: {}, config };
  if (status >= 400) throw new AxiosError('test HTTP error', 'ERR_BAD_RESPONSE', config, undefined, response);
  return response;
};
export const testStorage = { async read() { return saved; }, async write(value: SavedSession) { saved = value; }, async clear() { saved = null; } };
export const testSystem = createAuthSystem({ url: () => 'https://api.example.test', development: false, adapter: testAdapter,
  storage: testStorage,
  notify: state => useAuthStore.setState(state),
});
export async function anonymous() { await testSystem.session.logout(); }
export async function authenticated() { await anonymous(); await testSystem.session.login({ email: testUser.email, password: 'only-test-1234' }); }
export function resetBehavior() { Object.assign(behavior, { loginStatus: 200, registerStatus: 201, forgotStatus: 202, refreshStatus: 200, meStatus: 200, offline: false, timeout: false, profile: testUser }); requests.length = 0; resetHouseholds(); resetShopping(); resetTasks(); resetFinance(); resetAvatar(); }
