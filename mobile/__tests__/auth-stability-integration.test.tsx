import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { fireEvent, userEvent } from '@testing-library/react-native';
import { appRoutes } from './router-fixture';
import { behavior, requests, testStorage, testSystem } from './auth-fixture';
import { houses, householdBehavior } from './household-fixture';
import { shoppingBehavior } from './shopping-fixture';
import { householdApi, HouseholdError } from '../src/households/api';
import { shoppingApi, ShoppingError } from '../src/shopping/api';
import { useAuthStore } from '../src/auth/store';
import { flow, createFlowDiagnostics } from '../src/diagnostics/flow';
import { copy as c } from '../src/i18n';
import { authCopy as a } from '../src/auth/copy';
import { householdCopy as h } from '../src/households/copy';
import { shoppingCopy as s } from '../src/shopping/copy';
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });
async function submit() {
  await fireEvent.changeText(screen.getByLabelText(c.email), 'demo@example.test');
  await fireEvent.changeText(screen.getByLabelText(c.password), 'test-password-123');
  await userEvent.press(screen.getByRole('button', { name: a.login }));
}
it('auth submit finishes before an unresolved household query; root guard has a bounded transition count', async () => {
  const events = jest.spyOn(flow, 'emit'); let release!: () => void;
  const gate = new Promise<void>(r => { release = r; }); householdBehavior.delay = () => gate;
  try {
    await renderRouter(appRoutes, { initialUrl: '/sign-in' }); await submit();
    expect(await screen.findByRole('progressbar', { name: h.loading })).toBeOnTheScreen();
    await waitFor(() => expect(events).toHaveBeenCalledWith('AUTH_SUBMIT_FINISHED', expect.objectContaining({ state: 'authenticated', outcome: 'ok' }), expect.any(String)));
    expect(useAuthStore.getState().status).toBe('authenticated'); expect(screen.queryByLabelText(c.password)).toBeNull();
    expect(events.mock.calls.filter(call => call[0] === 'NAVIGATION_TARGET').length).toBeLessThan(10);
    expect(requests.filter(url => url === '/api/auth/login')).toHaveLength(1);
  } finally { householdBehavior.delay = null; await act(async () => release()); }
});
it('login with no households reaches create/join and never starts shopping', async () => {
  houses.splice(0); const app = await renderRouter(appRoutes, { initialUrl: '/sign-in' }); await submit();
  await waitFor(() => expect(app.getPathname()).toBe('/household-setup'));
  expect(requests.some(p => p.includes('/shopping-lists'))).toBe(false); expect(useAuthStore.getState().status).toBe('authenticated');
});
it('household timeout becomes authenticated error/retry, not an auth spinner', async () => {
  let fail!: (error: Error) => void; const gate = new Promise<never>((_, reject) => { fail = reject; });
  const list = householdApi.list; const mock = jest.spyOn(householdApi, 'list').mockReturnValue(gate);
  await renderRouter(appRoutes, { initialUrl: '/sign-in' }); await submit();
  expect(await screen.findByRole('progressbar', { name: h.loading })).toBeOnTheScreen();
  expect(useAuthStore.getState().status).toBe('authenticated'); expect(screen.queryByLabelText(c.password)).toBeNull();
  await act(async () => { setTimeout(() => fail(new HouseholdError()), 10_000); await jest.advanceTimersByTimeAsync(10_001); });
  expect(await screen.findByText(h.network)).toBeOnTheScreen();
  mock.mockImplementation(list); await userEvent.press(screen.getByRole('button', { name: c.retry }));
  expect(await screen.findByLabelText('Haneyi seç: Gerçek test hanesi')).toBeOnTheScreen();
});
it.each([404, 500])('household %i preserves auth and an explicit retry succeeds', async status => {
  householdBehavior.listStatus = status; const app = await renderRouter(appRoutes, { initialUrl: '/sign-in' }); await submit();
  expect(await screen.findByText(status === 404 ? h.listUnavailable : h.errors[500])).toBeOnTheScreen();
  expect(useAuthStore.getState().status).toBe('authenticated'); householdBehavior.listStatus = 200;
  await userEvent.press(screen.getByRole('button', { name: c.retry })); expect(await screen.findByLabelText('Haneyi seç: Gerçek test hanesi')).toBeOnTheScreen(); expect(app.getPathname()).toBe('/today');
});
it.each([500, 503])('shopping %i never blocks login or logs the user out', async status => {
  shoppingBehavior.status = status; const events = jest.spyOn(flow, 'emit'); const app = await renderRouter(appRoutes, { initialUrl: '/sign-in' }); await submit();
  expect(await screen.findByText(s.errors[status])).toBeOnTheScreen(); expect(app.getPathname()).toBe('/today'); expect(useAuthStore.getState().status).toBe('authenticated');
  expect(events).toHaveBeenCalledWith('AUTH_SUBMIT_FINISHED', expect.objectContaining({ outcome: 'ok' }), expect.any(String));
});
it('shopping timeout is a domain failure while auth submit has already settled', async () => {
  let reject!: (error: Error) => void; const gate = new Promise<never>((_, fail) => { reject = fail; });
  jest.spyOn(shoppingApi, 'lists').mockReturnValue(gate); const events = jest.spyOn(flow, 'emit');
  await renderRouter(appRoutes, { initialUrl: '/sign-in' }); await submit();
  await waitFor(() => expect(events).toHaveBeenCalledWith('AUTH_SUBMIT_FINISHED', expect.objectContaining({ state: 'authenticated' }), expect.any(String)));
  await act(async () => reject(new ShoppingError())); expect(await screen.findByText(s.network)).toBeOnTheScreen(); expect(useAuthStore.getState().status).toBe('authenticated');
});
it('a stuck native clear becomes a finite blocking storage error in the complete router tree', async () => {
  let release!: () => void; const gate = new Promise<void>(r => { release = r; }); const clear = testStorage.clear;
  await renderRouter(appRoutes, { initialUrl: '/sign-in' });
  jest.spyOn(testStorage, 'clear').mockImplementationOnce(async () => { await gate; await clear(); });
  try {
    await fireEvent.changeText(screen.getByLabelText(c.email), 'demo@example.test'); await fireEvent.changeText(screen.getByLabelText(c.password), 'test-password-123');
    await act(async () => { void fireEvent.press(screen.getByRole('button', { name: a.login })); });
    await act(async () => { await jest.advanceTimersByTimeAsync(8_001); });
    expect(useAuthStore.getState().status).toBe('storage-error'); expect(screen.queryByRole('progressbar')).toBeNull(); expect(screen.getByRole('button', { name: c.retry })).toBeOnTheScreen();
    expect(requests).not.toContain('/api/auth/login');
  } finally { await act(async () => { release(); await testSystem.session.retryClear(); }); }
});
it('offline login settles and can be explicitly retried after connectivity returns', async () => {
  behavior.offline = true; const app = await renderRouter(appRoutes, { initialUrl: '/sign-in' }); await submit();
  expect(await screen.findByRole('alert')).toBeOnTheScreen(); expect(screen.getByRole('button', { name: a.login })).toBeEnabled();
  behavior.offline = false; await submit(); await waitFor(() => expect(app.getPathname()).toBe('/today'));
});
it('diagnostics keep randomized correlation and duration only within an allowlist; production stays silent', () => {
  const sink = jest.fn(); const trace = createFlowDiagnostics(true, sink); const first = trace.begin(); const second = trace.begin(); expect(first).not.toBe(second);
  trace.emit('AUTH_HTTP_RESULT', { status: 200, durationMs: 23.4, email: 'private@example.test', password: 'private', body: 'private' } as never, first);
  expect(trace.snapshot().at(-1)).toMatchObject({ attempt: first, durationMs: 23, status: 200 }); expect(JSON.stringify(trace.snapshot())).not.toMatch(/private|password|email|body/);
  const quiet = createFlowDiagnostics(false, sink); sink.mockClear(); quiet.emit('AUTH_SUBMIT_STARTED', { durationMs: 1 }); expect(sink).not.toHaveBeenCalled(); expect(quiet.snapshot()).toEqual([]);
});
