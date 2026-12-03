import { AuthSession } from '../src/auth/session';
import { AuthError } from '../src/auth/errors';
import type { AuthApi, SavedSession, TokenPair, TokenStorage } from '../src/auth/types';
import { testUser } from './auth-fixture';

const credentials = { email: testUser.email, password: 'test-password-123' };
it('REGRESSION: a late provider restore never re-rotates a successful explicit login', async () => {
  const f = fixture(); await f.session.login(credentials); await f.session.restore();
  expect(f.api.refresh).not.toHaveBeenCalled(); expect(f.session.snapshot().status).toBe('authenticated');
});
it('pending restore cannot overwrite an explicit login after a delayed SecureStore read', async () => {
  const f = fixture(); const old = deferred<SavedSession>(); jest.mocked(f.storage.read).mockReturnValue(old.promise);
  const restoring = f.session.restore(); const login = f.session.login(credentials);
  old.resolve({ version: 1, apiOrigin: f.api.origin(), refreshToken: '7'.repeat(86) });
  await Promise.all([restoring, login]); expect(f.session.snapshot().status).toBe('authenticated'); expect(f.api.refresh).not.toHaveBeenCalled(); expect(f.saved()?.refreshToken).toBe('1'.repeat(86));
});
const pair = (index: number, until = Date.now() + 300_000): TokenPair => ({ user: testUser, accessToken: `access-${index}`, refreshToken: String(index).repeat(86), accessTokenExpiresAt: new Date(until).toISOString() });
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done; }); return { promise, resolve }; }
function fixture() {
  let saved: SavedSession | null = null;
  const storage: TokenStorage = { read: jest.fn(async () => saved), write: jest.fn(async value => { saved = value; }), clear: jest.fn(async () => { saved = null; }) };
  const api: AuthApi = { origin: () => 'https://api.example.test', register: jest.fn(async () => testUser), login: jest.fn(async () => pair(1)), refresh: jest.fn(async () => pair(2)), logout: jest.fn(async () => undefined), me: jest.fn(async () => testUser) };
  const session = new AuthSession(api, storage, jest.fn());
  return { session, api, storage, saved: () => saved };
}
describe('Güvenli oturum yaşam döngüsü', () => {
  it('kayıt → giriş → /me doğrulaması sırasını izler; yalnız refresh kalıcıdır', async () => {
    const f = fixture(); await f.session.restore(); await f.session.login(credentials, { ...credentials, displayName: 'Test Kullanıcı' });
    expect(f.api.register).toHaveBeenCalledTimes(1); expect(f.api.login).toHaveBeenCalledTimes(1); expect(f.api.me).toHaveBeenCalledWith('access-1');
    expect(f.session.snapshot()).toMatchObject({ status: 'authenticated', user: testUser });
    expect(Object.keys(f.saved()!).sort()).toEqual(['apiOrigin', 'refreshToken', 'version']);
    expect(JSON.stringify(f.session.snapshot())).not.toContain('access-1');
  });
  it('hatalı girişte demo veya korumalı oturum açmaz', async () => {
    const f = fixture(); jest.mocked(f.api.login).mockRejectedValue(new AuthError('http', 'Geçersiz', 401));
    await expect(f.session.login(credentials)).rejects.toMatchObject({ status: 401 }); expect(f.saved()).toBeNull(); expect(f.session.snapshot().status).toBe('anonymous');
  });
  it('duplicate kayıttan sonra giriş yapmaz', async () => {
    const f = fixture(); jest.mocked(f.api.register).mockRejectedValue(new AuthError('http', 'Çakışma', 409));
    await expect(f.session.login(credentials, { ...credentials, displayName: 'Test' })).rejects.toMatchObject({ status: 409 }); expect(f.api.login).not.toHaveBeenCalled();
  });
  it('/me başarısızsa aday refresh iptal edilir ve oturum açılmaz', async () => {
    const f = fixture(); jest.mocked(f.api.me).mockRejectedValue(new AuthError('http', 'Geçersiz', 401));
    await expect(f.session.login(credentials)).rejects.toBeDefined(); expect(f.api.logout).toHaveBeenCalledWith('1'.repeat(86)); expect(f.saved()).toBeNull();
  });
  it('başka kullanıcıya ait /me yanıtını reddeder', async () => {
    const f = fixture(); jest.mocked(f.api.me).mockResolvedValue({ ...testUser, id: '5736556b-ccac-440c-918c-de8f25abf2d8' });
    await expect(f.session.login(credentials)).rejects.toBeDefined(); expect(f.session.snapshot().status).toBe('anonymous');
  });
  it('birden fazla 401 için tek refresh yapar', async () => {
    const f = fixture(); await f.session.login(credentials); const token = await f.session.token();
    const pending = deferred<TokenPair>(); jest.mocked(f.api.refresh).mockReturnValue(pending.promise);
    const first = f.session.unauthorized(token.value, token.epoch); const second = f.session.unauthorized(token.value, token.epoch);
    await Promise.resolve(); pending.resolve(pair(2));
    expect(await Promise.all([first, second])).toEqual(['access-2', 'access-2']); expect(f.api.refresh).toHaveBeenCalledTimes(1);
  });
  it('geç gelen eski 401 yeni access tokenı kullanır; tekrar rotation yapmaz', async () => {
    const f = fixture(); await f.session.login(credentials); const old = await f.session.token(); await f.session.unauthorized(old.value, old.epoch);
    expect(await f.session.unauthorized(old.value, old.epoch)).toBe('access-2'); expect(f.api.refresh).toHaveBeenCalledTimes(1);
  });
  it('süresi yaklaşan access tokenı istek öncesinde yeniler', async () => {
    const f = fixture(); jest.mocked(f.api.login).mockResolvedValue(pair(1, Date.now() + 10_000)); await f.session.login(credentials);
    expect((await f.session.token()).value).toBe('access-2'); expect(f.api.refresh).toHaveBeenCalledTimes(1);
  });
  it('rotation isteğinden önce diskteki eski tokenı siler', async () => {
    const f = fixture(); await f.session.login(credentials);
    jest.mocked(f.api.refresh).mockImplementation(async () => { expect(f.saved()).toBeNull(); return pair(2); });
    const old = await f.session.token(); await f.session.unauthorized(old.value, old.epoch); expect(f.saved()?.refreshToken).toBe('2'.repeat(86));
  });
  it('yeniden açılışta refresh + /me ile doğrular ve restore yalnız bir defa çalışır', async () => {
    const f = fixture(); await f.storage.write({ version: 1, apiOrigin: f.api.origin(), refreshToken: '1'.repeat(86) });
    await Promise.all([f.session.restore(), f.session.restore()]); expect(f.api.refresh).toHaveBeenCalledTimes(1); expect(f.api.me).toHaveBeenCalledTimes(1); expect(f.session.snapshot().status).toBe('authenticated');
  });
  it('API adresi değişmişse kayıtlı tokenı başka sunucuya göndermez', async () => {
    const f = fixture(); await f.storage.write({ version: 1, apiOrigin: 'https://other.example.test', refreshToken: '1'.repeat(86) });
    await f.session.restore(); expect(f.api.refresh).not.toHaveBeenCalled(); expect(f.saved()).toBeNull();
  });
  it.each([401, 429, 500])('refresh %i hatasında tekrar denemeden güvenli çıkış yapar', async status => {
    const f = fixture(); await f.session.login(credentials); const old = await f.session.token(); jest.mocked(f.api.refresh).mockRejectedValue(new AuthError('http', 'Hata', status));
    await expect(f.session.unauthorized(old.value, old.epoch)).rejects.toBeDefined(); expect(f.api.refresh).toHaveBeenCalledTimes(1); expect(f.saved()).toBeNull(); expect(f.session.snapshot().status).toBe('anonymous');
  });
  it('refresh ağ sonucu belirsizse tüketilmiş tokenı yeniden denemez', async () => {
    const f = fixture(); await f.session.login(credentials); const old = await f.session.token(); jest.mocked(f.api.refresh).mockRejectedValue(new Error('offline'));
    await expect(f.session.unauthorized(old.value, old.epoch)).rejects.toBeDefined(); await expect(f.session.token()).rejects.toBeDefined(); expect(f.api.refresh).toHaveBeenCalledTimes(1);
  });
  it('çıkış sırasında geç gelen refresh yanıtı oturumu geri açamaz', async () => {
    const f = fixture(); await f.session.login(credentials); const old = await f.session.token(); const pending = deferred<TokenPair>(); const started = deferred<void>();
    jest.mocked(f.api.refresh).mockImplementation(() => { started.resolve(); return pending.promise; });
    const refresh = f.session.unauthorized(old.value, old.epoch); await started.promise; await f.session.logout(); pending.resolve(pair(2));
    await expect(refresh).rejects.toBeDefined(); expect(f.saved()).toBeNull(); expect(f.session.snapshot().status).toBe('anonymous');
  });
  it('çıkış sırasında geç gelen login yanıtı oturumu geri açamaz', async () => {
    const f = fixture(); const pending = deferred<TokenPair>(); const started = deferred<void>();
    jest.mocked(f.api.login).mockImplementation(() => { started.resolve(); return pending.promise; });
    const login = f.session.login(credentials); await started.promise; await f.session.logout(); pending.resolve(pair(1)); await expect(login).rejects.toBeDefined(); expect(f.saved()).toBeNull();
  });
  it('çıkış çevrimdışı olsa da yerel oturumu ve kalıcı tokenı temizler', async () => {
    const f = fixture(); await f.session.login(credentials); jest.mocked(f.api.logout).mockRejectedValue(new Error('offline')); await f.session.logout();
    await expect(f.session.token()).rejects.toBeDefined(); expect(f.saved()).toBeNull(); expect(f.session.snapshot().status).toBe('anonymous');
  });
  it('SecureStore temizlenemiyorsa normal girişe izin vermeyen hata durumunda kalır', async () => {
    const f = fixture(); await f.session.login(credentials); jest.mocked(f.storage.clear).mockRejectedValue(new Error('device error')); await f.session.logout();
    expect(f.session.snapshot().status).toBe('storage-error'); await expect(f.session.login(credentials)).rejects.toBeDefined();
    jest.mocked(f.storage.clear).mockResolvedValue(); await f.session.retryClear(); expect(f.session.snapshot().status).toBe('anonymous');
  });
  it('kalıcı yazma başarısızsa aday tokenı iptal eder ve authenticated olmaz', async () => {
    const f = fixture(); jest.mocked(f.storage.write).mockRejectedValue(new Error('device error')); await expect(f.session.login(credentials)).rejects.toBeDefined(); expect(f.session.snapshot().status).toBe('anonymous'); expect(f.api.logout).toHaveBeenCalled();
  });
  it('başarısız restore kayıtlı tokenı siler ve doğrulanmamış profil göstermez', async () => {
    const f = fixture(); await f.storage.write({ version: 1, apiOrigin: f.api.origin(), refreshToken: '1'.repeat(86) });
    jest.mocked(f.api.refresh).mockRejectedValue(new AuthError('network', 'offline')); await f.session.restore();
    expect(f.saved()).toBeNull(); expect(f.session.snapshot()).toMatchObject({ status: 'anonymous', user: null }); expect(f.api.refresh).toHaveBeenCalledTimes(1);
  });
  it('süresi dolmuş access token yanıtını kabul etmez', async () => {
    const f = fixture(); jest.mocked(f.api.login).mockResolvedValue(pair(1, Date.now() - 1000)); await expect(f.session.login(credentials)).rejects.toBeDefined(); expect(f.saved()).toBeNull();
  });
  it('eski refresh yanıtı çıkıştan sonraki yeni kullanıcı oturumunu bozamaz', async () => {
    const f = fixture(); await f.session.login(credentials); const old = await f.session.token(); const pending = deferred<TokenPair>(); const started = deferred<void>();
    jest.mocked(f.api.refresh).mockImplementation(() => { started.resolve(); return pending.promise; });
    const refresh = f.session.unauthorized(old.value, old.epoch); await started.promise; await f.session.logout();
    jest.mocked(f.api.login).mockResolvedValue(pair(3)); await f.session.login(credentials); pending.resolve(pair(2)); await expect(refresh).rejects.toBeDefined();
    expect((await f.session.token()).value).toBe('access-3'); expect(f.saved()?.refreshToken).toBe('3'.repeat(86)); expect(f.api.logout).not.toHaveBeenCalledWith('3'.repeat(86));
  });
  it('logout belleği hemen kapatır, güvenli depolama bitmeden anonim/giriş durumuna geçmez', async () => {
    const f = fixture(); await f.session.login(credentials); const pending = deferred<void>();
    const clear = jest.mocked(f.storage.clear).getMockImplementation()!;
    jest.mocked(f.storage.clear).mockImplementationOnce(async () => { await pending.promise; await clear(); });
    const logout = f.session.logout();
    expect(f.session.snapshot()).toMatchObject({ status: 'signing-out', user: null });
    await expect(f.session.token()).rejects.toBeDefined(); await expect(f.session.login(credentials)).rejects.toBeDefined();
    pending.resolve(); await logout; expect(f.session.snapshot().status).toBe('anonymous'); expect(f.saved()).toBeNull();
  });
  it('yeniden oluşturulan runtime kalıcı refresh ile restore eder; logout sonrası restart anonim kalır', async () => {
    const f = fixture(); await f.session.login(credentials);
    const restarted = new AuthSession(f.api, f.storage, jest.fn()); await restarted.restore(); expect(restarted.snapshot().status).toBe('authenticated');
    expect(f.api.refresh).toHaveBeenCalledTimes(1); expect(f.saved()?.refreshToken).toBe('2'.repeat(86));
    await restarted.logout(); const afterLogout = new AuthSession(f.api, f.storage, jest.fn()); await afterLogout.restore();
    expect(afterLogout.snapshot().status).toBe('anonymous'); expect(f.api.refresh).toHaveBeenCalledTimes(1);
  });
});
