import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { fireEvent, userEvent, render } from '@testing-library/react-native';
import { router } from 'expo-router';
import { appRoutes } from './router-fixture';
import { behavior, requests, testStorage, testSystem } from './auth-fixture';
import { houses, addHouse, makeHouse, householdBehavior } from './household-fixture';
import { useAuthStore } from '../src/auth/store';
import { useHouseholdStore } from '../src/households/store';
import { authCopy as a } from '../src/auth/copy';
import { copy as c } from '../src/i18n';
import { householdCopy as h } from '../src/households/copy';
import { ErrorBoundary } from '../src/app/_layout';
import { createFlowDiagnostics } from '../src/diagnostics/flow';

afterEach(() => jest.restoreAllMocks());
async function fill() {
  await fireEvent.changeText(screen.getByLabelText(c.email), 'demo@example.test');
  await fireEvent.changeText(screen.getByLabelText(c.password), 'test-password-123');
}
it.each([0, 1, 2])('login200/me200 with delayed household count %i keeps navigation stable and resolves correctly', async count => {
  if (count === 0) houses.splice(0);
  if (count === 2) addHouse(makeHouse('22222222-2222-4222-8222-222222222222', 'Diğer hane'));
  let release!: () => void;
  householdBehavior.delay = () => new Promise<void>(resolve => { release = resolve; });
  const app = await renderRouter(appRoutes, { initialUrl: '/sign-in' }); await fill();
  await userEvent.press(screen.getByRole('button', { name: a.login }));
  expect(await screen.findByRole('progressbar', { name: h.loading })).toBeOnTheScreen();
  expect(useAuthStore.getState().status).toBe('authenticated'); expect(screen.queryByLabelText(c.password)).toBeNull();
  const paths = requests.filter(p => ['/api/auth/login', '/api/auth/me', '/api/households'].includes(p));
  expect(paths.slice(0, 3)).toEqual(['/api/auth/login', '/api/auth/me', '/api/households']);
  await act(async () => { householdBehavior.delay = null; release(); });
  if (!count) await waitFor(() => expect(app.getPathname()).toBe('/household-setup'));
  else {
    expect(await screen.findByLabelText('Haneyi seç: Gerçek test hanesi')).toBeOnTheScreen(); expect(app.getPathname()).toBe('/today');
    if (count === 2) { await userEvent.press(screen.getByLabelText('Haneyi seç: Diğer hane')); expect(useHouseholdStore.getState().activeId).toBe(houses[1].id); }
  }
  expect(requests.filter(p => p === '/api/auth/login')).toHaveLength(1); expect(router.canGoBack()).toBe(false);
});
it.each([401, 429, 500])('failed login %i keeps form mounted with a safe error and no household request', async status => {
  behavior.loginStatus = status; const app = await renderRouter(appRoutes, { initialUrl: '/sign-in' }); await fill();
  await userEvent.press(screen.getByRole('button', { name: a.login }));
  expect(await screen.findByRole('alert')).toHaveTextContent(status === 401 ? a.incorrectCredentials : status === 429 ? a.loginRateLimit : a.serverError);
  expect(app.getPathname()).toBe('/sign-in'); expect(screen.getByRole('button', { name: a.login })).not.toHaveProp('accessibilityState', expect.objectContaining({ busy: true }));
  expect(requests).not.toContain('/api/households');
});
it('me401 after login200 never authenticates, refreshes or silently reloads the login screen', async () => {
  behavior.meStatus = 401; const app = await renderRouter(appRoutes, { initialUrl: '/sign-in' }); await fill();
  await userEvent.press(screen.getByRole('button', { name: a.login }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/profil doğrulanamadı/); expect(app.getPathname()).toBe('/sign-in');
  expect(useAuthStore.getState().user).toBeNull(); expect(requests).not.toContain('/api/auth/refresh'); expect(requests).not.toContain('/api/households');
});
it.each([404, 500])('household %i after successful login preserves auth and retry reaches setup', async status => {
  houses.splice(0); householdBehavior.listStatus = status;
  const app = await renderRouter(appRoutes, { initialUrl: '/sign-in' }); await fill(); await userEvent.press(screen.getByRole('button', { name: a.login }));
  expect(await screen.findByText(status === 404 ? h.listUnavailable : h.errors[500])).toBeOnTheScreen();
  expect(useAuthStore.getState().status).toBe('authenticated'); expect(screen.queryByLabelText(c.password)).toBeNull();
  householdBehavior.listStatus = 200; await userEvent.press(screen.getByRole('button', { name: c.retry }));
  await waitFor(() => expect(app.getPathname()).toBe('/household-setup')); expect(requests.filter(p => p === '/api/auth/login')).toHaveLength(1);
});
it('SecureStore write failure shows the storage stage and never issues a household request', async () => {
  jest.spyOn(testStorage, 'write').mockRejectedValue(new Error('secret internal details'));
  const app = await renderRouter(appRoutes, { initialUrl: '/sign-in' }); await fill(); await userEvent.press(screen.getByRole('button', { name: a.login }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/güvenli depolamaya kaydedilemedi/); expect(screen.queryByText('secret internal details')).toBeNull();
  expect(app.getPathname()).toBe('/sign-in'); expect(requests).not.toContain('/api/households');
});
it('double login submit waits for me and sends only one request', async () => {
  let release!: () => void; const original = testSystem.api.me;
  jest.spyOn(testSystem.api, 'me').mockImplementation(async access => { await new Promise<void>(resolve => { release = resolve; }); return original(access); });
  await renderRouter(appRoutes, { initialUrl: '/sign-in' }); await fill();
  const button = screen.getByRole('button', { name: a.login });
  await act(async () => { void fireEvent.press(button); void fireEvent.press(button); });
  await waitFor(() => expect(screen.getByRole('button', { name: a.login })).toHaveProp('accessibilityState', expect.objectContaining({ busy: true })));
  expect(requests.filter(p => p === '/api/auth/login')).toHaveLength(1); expect(requests).not.toContain('/api/households');
  await act(async () => release()); expect(await screen.findByLabelText('Haneyi seç: Gerçek test hanesi')).toBeOnTheScreen();
});
it('login error does not emit an unhandled promise rejection', async () => {
  const unhandled = jest.fn(); process.on('unhandledRejection', unhandled);
  try {
    behavior.loginStatus = 500; await renderRouter(appRoutes, { initialUrl: '/sign-in' }); await fill(); await userEvent.press(screen.getByRole('button', { name: a.login }));
    expect(await screen.findByRole('alert')).toBeOnTheScreen(); await act(async () => { await Promise.resolve(); await Promise.resolve(); }); expect(unhandled).not.toHaveBeenCalled();
  } finally { process.removeListener('unhandledRejection', unhandled); }
});
it('runtime fallback never renders raw exception details and retry is explicit', async () => {
  const retry = jest.fn(async () => {});
  const view = await render(<ErrorBoundary error={new Error('private@example.test token password')} retry={retry} />);
  expect(view.queryByText('private@example.test token password')).toBeNull(); expect(view.getByRole('alert')).toHaveTextContent(a.runtimeError);
  await userEvent.press(view.getByRole('button', { name: c.retry })); await waitFor(() => expect(retry).toHaveBeenCalledTimes(1));
});
it('development diagnostics redact unknown fields, paths and metadata and correlate an attempt', () => {
  const sink = jest.fn(); const trace = createFlowDiagnostics(true, sink); const attempt = trace.begin();
  trace.emit('login.http', { status: 200, email: 'private@example.test', token: 'token-secret', target: '/invite#token=token-secret', state: 'private state' } as never, attempt);
  const record = trace.snapshot().at(-1)!;
  expect(record).toMatchObject({ attempt, event: 'login.http', status: 200, target: 'other' });
  expect(JSON.stringify(trace.snapshot())).not.toMatch(/private@example|token-secret|private state/);
  for (let i = 0; i < 140; i++) trace.emit('auth.state', { state: 'authenticated' }); expect(trace.snapshot()).toHaveLength(120);
});
it('production diagnostics retain nothing and call no logger', () => {
  const sink = jest.fn(); const trace = createFlowDiagnostics(false, sink); trace.begin(); trace.emit('login.http', { status: 200 }); expect(trace.snapshot()).toEqual([]); expect(sink).not.toHaveBeenCalled();
});
