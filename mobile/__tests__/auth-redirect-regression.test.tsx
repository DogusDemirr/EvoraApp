import { renderReadyRouter as renderRouter } from './router-fixture';
import { getGreeting } from '../src/greeting/greeting';
import { testUser as greetingUser } from './auth-fixture';
import { act, screen, waitFor } from 'expo-router/testing-library';
import { userEvent } from '@testing-library/react-native';
import { router } from 'expo-router';
import { appRoutes } from './router-fixture';
import { authenticated, behavior, requests, testSystem } from './auth-fixture';
import { authCopy as a } from '../src/auth/copy';
import { copy as c } from '../src/i18n';
import { useAuthStore } from '../src/auth/store';
import { AuthSession } from '../src/auth/session';
import type { SavedSession } from '../src/auth/types';

// Run the real Redirect. Bound render attempts so a regression fails without exhausting Node's heap.
const mockDestinations: string[] = [];
jest.mock('expo-router/build/link/Redirect', () => {
  const actual = jest.requireActual('expo-router/build/link/Redirect');
  return { ...actual, Redirect: (props: { href: string }) => {
    mockDestinations.push(typeof props.href === 'string' ? props.href : JSON.stringify(props.href));
    if (mockDestinations.length > 16) throw new Error(`Auth redirect cycle detected: ${mockDestinations.join(' → ')}`);
    return actual.Redirect(props);
  } };
});

beforeEach(() => { mockDestinations.length = 0; });

it.each(['push', 'replace', 'navigate'] as const)('REGRESSION: logout ardından router.%s(/tasks) anonim ekranda sonlanır', async method => {
  mockDestinations.length = 0;
  await authenticated(); const app = await renderRouter(appRoutes, { initialUrl: '/settings' });
  await userEvent.press(screen.getByRole('button', { name: a.logout }));
  await waitFor(() => expect(app.getPathname()).toBe('/sign-in'));
  expect(router.canGoBack()).toBe(false);
  mockDestinations.length = 0;
  await act(async () => router[method]('/tasks'));
  expect(mockDestinations.length).toBeLessThan(8);
  expect(app.getPathname()).toBe('/sign-in');
  if (router.canGoBack()) await act(async () => router.back());
  expect(['/', '/sign-in']).toContain(app.getPathname());
  expect(router.canGoBack()).toBe(false);
});

it.each(['/(tabs)/today', '/list/weekly', '/task/edit?id=plants'])('anonim cold deep link %s tekil giriş hedefinde sonlanır', async initialUrl => {
  const app = await renderRouter(appRoutes, { initialUrl });
  expect(app.getPathname()).toBe('/sign-in'); expect(screen.getByLabelText(c.password)).toBeOnTheScreen();
  expect(mockDestinations.length).toBeLessThan(8); expect(useAuthStore.getState().user).toBeNull();
});

it('gerçek session restore tamamlanmadan deep link giriş ekranına gönderilmez; sonra ana ekrana gider', async () => {
  let release!: (value: SavedSession) => void;
  const read = new Promise<SavedSession>(resolve => { release = resolve; });
  const fresh = new AuthSession(testSystem.api, { read: () => read, async write() {}, async clear() {} }, state => useAuthStore.setState(state));
  useAuthStore.setState(fresh.snapshot());
  const restore = jest.spyOn(testSystem.session, 'restore').mockImplementation(() => fresh.restore());
  try {
    const app = await renderRouter(appRoutes, { initialUrl: '/list/weekly' });
    expect(screen.getByRole('progressbar', { name: a.restoring })).toBeOnTheScreen();
    expect(screen.queryByLabelText(c.password)).toBeNull(); expect(requests).not.toContain('/api/auth/refresh');
    await act(async () => { release({ version: 1, apiOrigin: testSystem.api.origin(), refreshToken: 'a'.repeat(86) }); await fresh.restore(); });
    await waitFor(() => expect(app.getPathname()).toBe('/today'));
    expect(useAuthStore.getState().status).toBe('authenticated'); expect(requests.filter(value => value === '/api/auth/refresh')).toHaveLength(1);
    expect(mockDestinations.length).toBeLessThan(10);
  } finally { restore.mockRestore(); await act(async () => fresh.logout()); }
});

it('offline restore sonrası yeniden bağlantı eski refresh tokenı tekrar göndermez; kullanıcı yeni giriş yapabilir', async () => {
  let stored: SavedSession | null = { version: 1, apiOrigin: testSystem.api.origin(), refreshToken: 'a'.repeat(86) };
  const fresh = new AuthSession(testSystem.api, { async read() { return stored; }, async write(value) { stored = value; }, async clear() { stored = null; } }, state => useAuthStore.setState(state));
  useAuthStore.setState(fresh.snapshot()); behavior.offline = true;
  const restore = jest.spyOn(testSystem.session, 'restore').mockImplementation(() => fresh.restore());
  try {
    const app = await renderRouter(appRoutes, { initialUrl: '/tasks' });
    await act(async () => fresh.restore()); await waitFor(() => expect(useAuthStore.getState().status).toBe('anonymous'));
    expect(stored).toBeNull(); expect(screen.queryByText(getGreeting(new Date(), greetingUser.displayName))).toBeNull();
    const attempts = requests.filter(value => value === '/api/auth/refresh').length;
    behavior.offline = false; await act(async () => fresh.restore());
    expect(requests.filter(value => value === '/api/auth/refresh')).toHaveLength(attempts);
    await act(async () => fresh.login({ email: 'demo@example.test', password: 'test-password-123' }));
    await waitFor(() => expect(app.getPathname()).toBe('/today'));
  } finally { restore.mockRestore(); await act(async () => fresh.logout()); }
});

it('aynı auth durumunda profil metadata güncellemesi yeni yönlendirme oluşturmaz', async () => {
  await authenticated(); const app = await renderRouter(appRoutes, { initialUrl: '/today' });
  const before = mockDestinations.length;
  await act(async () => { const user = useAuthStore.getState().user!; useAuthStore.setState({ user: { ...user, displayName: 'Updated test profile' } }); });
  expect(app.getPathname()).toBe('/today'); expect(mockDestinations).toHaveLength(before);
});

it('SecureStore boşsa restore bitene kadar bekler; sonra onboarding açılır ve refresh gönderilmez', async () => {
  let release!: () => void;
  const read = new Promise<null>(resolve => { release = () => resolve(null); });
  const fresh = new AuthSession(testSystem.api, { read: () => read, async write() {}, async clear() {} }, state => useAuthStore.setState(state));
  useAuthStore.setState(fresh.snapshot());
  const restore = jest.spyOn(testSystem.session, 'restore').mockImplementation(() => fresh.restore());
  try {
    const app = await renderRouter(appRoutes, { initialUrl: '/today' });
    expect(screen.getByRole('progressbar', { name: a.restoring })).toBeOnTheScreen(); expect(screen.queryByLabelText(c.password)).toBeNull();
    await act(async () => { release(); await fresh.restore(); });
    await waitFor(() => expect(app.getPathname()).toBe('/'));
    expect(screen.getByRole('button', { name: c.start })).toBeOnTheScreen(); expect(requests).not.toContain('/api/auth/refresh');
  } finally { restore.mockRestore(); await act(async () => fresh.logout()); }
});
