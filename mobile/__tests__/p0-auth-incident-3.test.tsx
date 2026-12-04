import { act, screen, waitFor } from 'expo-router/testing-library';
import { fireEvent, userEvent } from '@testing-library/react-native';
import { onlineManager } from '@tanstack/react-query';
import { appRoutes, renderReadyRouter } from './router-fixture';
import { behavior, requests, testSystem, testAdapter } from './auth-fixture';
import { createAuthSystem } from '../src/auth/system';
import type { SavedSession } from '../src/auth/types';
import { authCopy as a } from '../src/auth/copy';
import { copy as c } from '../src/i18n';
import { financeBehavior } from './finance-fixture';
import { flow, createFlowDiagnostics } from '../src/diagnostics/flow';

afterEach(async () => { await act(async () => { onlineManager.setOnline(true); }); jest.restoreAllMocks(); });
async function fill() {
  await fireEvent.changeText(screen.getByLabelText(c.email), 'demo@example.test');
  await fireEvent.changeText(screen.getByLabelText(c.password), 'test-password-123');
}
it('P0: an offline Query manager must not queue interactive login forever before HTTP starts', async () => {
  await renderReadyRouter(appRoutes, { initialUrl: '/sign-in' }); behavior.offline = true;
  onlineManager.setOnline(false);
  try {
    await fill(); await userEvent.press(screen.getByRole('button', { name: a.login }));
    await waitFor(() => expect(requests).toContain('/api/auth/login'));
    expect(await screen.findByRole('alert')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: a.login })).toBeEnabled();
    expect(testSystem.session.snapshot().status).toBe('anonymous');
    behavior.offline = false;
    await act(async () => { onlineManager.setOnline(true); });
    expect(requests.filter(path => path === '/api/auth/login')).toHaveLength(1);
    await fill(); // The form intentionally clears the password after a failed attempt.
    await userEvent.press(screen.getByRole('button', { name: a.login }));
    await waitFor(() => expect(testSystem.session.snapshot().status).toBe('authenticated'));
    expect(requests.filter(path => path === '/api/auth/login')).toHaveLength(2);
  } finally {
    await act(async () => { onlineManager.setOnline(true); });
  }
});

it.each([403, 500])('finance report %i preserves authenticated Router and never replays login', async status => {
  const app = await renderReadyRouter(appRoutes, { initialUrl: '/sign-in' });
  await fill(); await userEvent.press(screen.getByRole('button', { name: a.login }));
  await waitFor(() => expect(app.getPathname()).toBe('/today'));
  financeBehavior.status = status;
  await expect(testSystem.http.get('/api/finance/reports/overview')).rejects.toMatchObject({ status });
  expect(testSystem.session.snapshot().status).toBe('authenticated');
  expect(app.getPathname()).toBe('/today');
  expect(requests.filter(path => path === '/api/auth/login')).toHaveLength(1);
});

it('finance report 401 rotates once and retries without remounting the authenticated route', async () => {
  const app = await renderReadyRouter(appRoutes, { initialUrl: '/sign-in' });
  await fill(); await userEvent.press(screen.getByRole('button', { name: a.login }));
  await waitFor(() => expect(app.getPathname()).toBe('/today'));
  let calls = 0;
  financeBehavior.delay = async () => { financeBehavior.status = ++calls === 1 ? 401 : 200; };
  await expect(testSystem.http.get('/api/finance/reports/overview')).resolves.toMatchObject({ status: 200 });
  expect(calls).toBe(2);
  expect(requests.filter(path => path === '/api/auth/refresh')).toHaveLength(1);
  expect(testSystem.session.snapshot().status).toBe('authenticated');
  expect(app.getPathname()).toBe('/today');
});

it('a fresh process model restores a stored session without repeating credential login', async () => {
  let saved: SavedSession | null = null;
  const storage = { async read() { return saved; }, async write(value: SavedSession) { saved = value; }, async clear() { saved = null; } };
  const options = { url: () => 'https://api.example.test', development: false, storage, adapter: testAdapter, notify: () => {} };
  const first = createAuthSystem(options);
  await first.session.restore();
  await first.session.login({ email: 'demo@example.test', password: 'test-password-123' });
  const second = createAuthSystem(options);
  await second.session.restore();
  expect(second.session.snapshot().status).toBe('authenticated');
  expect(requests.filter(path => path === '/api/auth/login')).toHaveLength(1);
  expect(requests.filter(path => path === '/api/auth/refresh')).toHaveLength(1);
});

it('login and me expose matched safe diagnostic boundaries', async () => {
  const emit = jest.spyOn(flow, 'emit');
  await renderReadyRouter(appRoutes, { initialUrl: '/sign-in' });
  await fill(); await userEvent.press(screen.getByRole('button', { name: a.login }));
  await waitFor(() => expect(testSystem.session.snapshot().status).toBe('authenticated'));
  for (const event of ['AUTH_REQUEST_SENT', 'AUTH_HTTP_COMPLETED', 'AUTH_ME_STARTED', 'AUTH_ME_COMPLETED', 'AUTH_SUBMIT_FINISHED']) {
    expect(emit.mock.calls.some(call => call[0] === event)).toBe(true);
  }
  const diagnostics = createFlowDiagnostics(true, () => {});
  const attempt = diagnostics.begin();
  diagnostics.emit('AUTH_SUBMIT_STARTED', {}, attempt);
  diagnostics.emit('AUTH_SUBMIT_FINISHED', { outcome: 'ok' }, attempt);
  expect(diagnostics.snapshot()).toEqual(expect.arrayContaining([
    expect.objectContaining({ event: 'AUTH_SUBMIT', correlationId: attempt }),
    expect.objectContaining({ event: 'AUTH_SUBMIT_SETTLED', correlationId: attempt, outcome: 'ok' }),
  ]));
  const quiet = createFlowDiagnostics(false, () => { throw new Error('must not execute'); });
  quiet.emit('AUTH_SUBMIT_STARTED'); expect(quiet.snapshot()).toEqual([]);
});
