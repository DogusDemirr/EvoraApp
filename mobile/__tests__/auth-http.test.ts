import { AxiosError, type AxiosAdapter } from 'axios';
import { createAuthSystem } from '../src/auth/system';
import { apiOrigin } from '../src/auth/config';
import { safeError } from '../src/auth/errors';
import { testUser } from './auth-fixture';
import type { SavedSession } from '../src/auth/types';

function httpFixture(always401 = false) {
  let rotations = 0; let protectedCalls = 0; let refresh = 0; let saved: SavedSession | null = null;
  const adapter: AxiosAdapter = async config => {
    let status = 200; let data: unknown = testUser;
    if (config.url?.endsWith('/login') || config.url?.endsWith('/refresh')) {
      if (config.url.endsWith('/refresh')) { rotations++; refresh++; }
      data = { accessToken: `access-${refresh}`, refreshToken: String(refresh).repeat(86), accessTokenExpiresAt: new Date(Date.now() + 300_000).toISOString(), user: testUser };
    } else if (config.url === '/api/protected') {
      protectedCalls++; status = always401 || config.headers.get('Authorization') === 'Bearer access-0' ? 401 : 200;
    } else if (config.url?.endsWith('/logout')) status = 204;
    const response = { data, status, statusText: '', config, headers: {} };
    if (status >= 400) throw new AxiosError('HTTP failure', 'ERR_BAD_RESPONSE', config, undefined, response);
    return response;
  };
  const system = createAuthSystem({ adapter, url: () => 'https://api.example.test', development: false, storage: { async read() { return saved; }, async write(value) { saved = value; }, async clear() { saved = null; } }, notify: () => undefined });
  return { ...system, counts: () => ({ rotations, protectedCalls }) };
}
describe('Merkezi Axios oturum istemcisi', () => {
  it('eşzamanlı 401 yanıtlarını tek refresh ve birer retry ile tamamlar', async () => {
    const f = httpFixture(); await f.session.login({ email: testUser.email, password: 'test-password-123' });
    const responses = await Promise.all([f.http.get('/api/protected'), f.http.get('/api/protected')]);
    expect(responses.map(value => value.status)).toEqual([200, 200]); expect(f.counts()).toEqual({ rotations: 1, protectedCalls: 4 });
  });
  it('ikinci 401 sonrası döngüye girmez ve oturumu kapatır', async () => {
    const f = httpFixture(true); await f.session.login({ email: testUser.email, password: 'test-password-123' });
    await expect(f.http.get('/api/protected')).rejects.toBeDefined(); expect(f.counts()).toEqual({ rotations: 1, protectedCalls: 2 }); expect(f.session.snapshot().status).toBe('anonymous');
  });
  it.each(['/api/auth/login', '/api/auth/register', '/api/auth/refresh', 'https://other.example.test/api/profile', '//other.example.test/api/profile'])('%s adresine Bearer gönderilmesini engeller', async path => {
    const f = httpFixture(); await f.session.login({ email: testUser.email, password: 'test-password-123' }); await expect(f.http.get(path)).rejects.toMatchObject({ code: 'request' }); expect(f.counts().rotations).toBe(0);
  });
  it('Axios hata nesnesindeki şifre/token/config alanlarını dışarı taşımaz', () => {
    const error = new AxiosError('secret-password', 'ECONNABORTED'); error.config = { headers: {} } as never;
    const safe = safeError(error); expect(safe.message).toContain('zaman aşımına'); expect(safe).not.toHaveProperty('config'); expect(safe.message).not.toContain('secret-password');
  });
  it.each([undefined, 'http://api.example.test', 'https://name:password@api.example.test', 'https://api.example.test/api', 'https://api.example.test?key=secret'])('yayında güvensiz/yapılandırılmamış adresi reddeder: %s', value => {
    expect(() => apiOrigin(value, false)).toThrow();
  });
  it('yalnız geliştirmede özel ağ HTTP adresini kabul eder', () => {
    expect(apiOrigin('http://192.168.1.20:5080', true)).toBe('http://192.168.1.20:5080'); expect(() => apiOrigin('http://192.168.1.20:5080', false)).toThrow(); expect(() => apiOrigin('http://public.example.test', true)).toThrow();
  });
});
