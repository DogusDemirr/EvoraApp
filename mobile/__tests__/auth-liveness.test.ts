import { AuthSession } from '../src/auth/session';
import type { AuthApi, SavedSession, TokenStorage } from '../src/auth/types';
import { testUser } from './auth-fixture';
const credentials = { email: testUser.email, password: 'test-password-123' };
function fixture() {
  let saved: SavedSession | null = null;
  const api: AuthApi = { origin: () => 'https://api.example.test', register: jest.fn(async () => testUser), login: jest.fn(async () => ({ accessToken: 'candidate-access', refreshToken: '1'.repeat(86), accessTokenExpiresAt: new Date(Date.now() + 300_000).toISOString(), user: testUser })), refresh: jest.fn(), logout: jest.fn(async () => {}), me: jest.fn(async () => testUser) };
  const storage: TokenStorage = { read: jest.fn(async () => saved), write: jest.fn(async v => { saved = v; }), clear: jest.fn(async () => { saved = null; }) };
  const session = new AuthSession(api, storage, jest.fn()); return { api, storage, session, saved: () => saved };
}
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });
it('P0: unresolved native clear must settle login as storage-error within its deadline', async () => {
  jest.useFakeTimers(); const f = fixture(); jest.mocked(f.storage.clear).mockImplementation(() => new Promise(() => {}));
  let settled = false; const login = f.session.login(credentials).catch(() => { settled = true; });
  await jest.advanceTimersByTimeAsync(17_000);
  expect(settled).toBe(true); expect(f.session.snapshot().status).toBe('storage-error'); expect(f.api.login).not.toHaveBeenCalled();
  await login;
});
it('P0: unresolved native write must not leave login pending or publish authenticated', async () => {
  jest.useFakeTimers(); const f = fixture(); jest.mocked(f.storage.write).mockImplementation(() => new Promise(() => {}));
  let settled = false; const login = f.session.login(credentials).catch(() => { settled = true; });
  await jest.advanceTimersByTimeAsync(17_000);
  expect(settled).toBe(true); expect(f.session.snapshot().status).toBe('storage-error'); expect(f.api.logout).toHaveBeenCalledWith('1'.repeat(86));
  await login;
});
it('timed-out native write stays serialized; a late result cannot reopen or dirty a later login', async () => {
  jest.useFakeTimers(); const f = fixture(); const write = f.storage.write; let release!: () => void;
  const gate = new Promise<void>(r => { release = r; }); jest.mocked(f.storage.write).mockImplementationOnce(async value => { await gate; await write(value); });
  const login = f.session.login(credentials).catch(() => undefined); await jest.advanceTimersByTimeAsync(17_000); await login;
  expect(f.session.snapshot().status).toBe('storage-error'); await expect(f.session.login(credentials)).rejects.toMatchObject({ code: 'busy' });
  release(); await f.session.retryClear(); expect(f.saved()).toBeNull(); expect(f.session.snapshot().status).toBe('anonymous');
  await f.session.login(credentials); expect(f.session.snapshot().status).toBe('authenticated');
});
it('a stuck cold restore read settles to a secure error, never to an invented session', async () => {
  jest.useFakeTimers(); const f = fixture(); jest.mocked(f.storage.read).mockImplementation(() => new Promise(() => {}));
  let settled = false; const restore = f.session.restore().then(() => { settled = true; }); await jest.advanceTimersByTimeAsync(17_000);
  expect(settled).toBe(true); expect(f.session.snapshot().status).toBe('storage-error'); expect(f.api.refresh).not.toHaveBeenCalled(); await restore;
});
