import { apiOrigin } from '../src/auth/config';
import { createAuthSystem } from '../src/auth/system';
import { AxiosError, type AxiosAdapter } from 'axios';

describe('Development API origin boundaries', () => {
  it.each([undefined, '', '   '])('missing URL fails before making a request (%s)', value => {
    expect(() => apiOrigin(value, true)).toThrow();
  });
  it.each(['http://localhost:5080', 'http://127.0.0.1:5080', 'http://10.0.2.2:5080'])('supports explicit desktop/loopback/emulator origin %s in development only', value => {
    expect(apiOrigin(value, true)).toBe(value); expect(() => apiOrigin(value, false)).toThrow();
  });
  it.each(['http://192.168.1.155:5080', 'http://10.1.2.3:5080', 'http://172.16.2.3:5080', 'http://172.31.2.3:5080'])('allows RFC1918 LAN HTTP only for development (%s)', value => {
    expect(apiOrigin(value, true)).toBe(value); expect(() => apiOrigin(value, false)).toThrow();
  });
  it.each(['http://172.15.2.3:5080', 'http://172.32.2.3:5080', 'http://169.254.1.2:5080', 'http://example.com:5080'])('does not widen development HTTP to public or link-local hosts (%s)', value => {
    expect(() => apiOrigin(value, true)).toThrow();
  });
  it('requires HTTPS in production and supports a legitimate HTTPS custom port', () => {
    expect(apiOrigin('https://api.example.test', false)).toBe('https://api.example.test');
    expect(apiOrigin('https://api.example.test:8443/', false)).toBe('https://api.example.test:8443');
  });
  it.each(['http://192.168.1.155:0', 'http://192.168.1.155:65536', 'http://192.168.1.155:abc', 'http://192.168.1.155:-1'])('rejects invalid port %s', value => {
    expect(() => apiOrigin(value, true)).toThrow();
  });
  it('normalizes one trailing slash without allowing /api suffixes', () => {
    expect(apiOrigin('http://192.168.1.155:5080/', true)).toBe('http://192.168.1.155:5080');
    expect(() => apiOrigin('http://192.168.1.155:5080/api/', true)).toThrow();
  });
  it.each(['https://user:password@api.example.test', 'https://api.example.test/?key=value', 'https://api.example.test/#value'])('rejects credentials/query/fragment in an API origin (%s)', value => {
    expect(() => apiOrigin(value, false)).toThrow();
  });
  it('a syntactically valid but wrong service port produces a safe network error, not fake auth success', async () => {
    // Origin validation cannot prove which application is listening. Port 8081 is Metro, not the API.
    expect(apiOrigin('http://192.168.1.155:8081', true)).toBe('http://192.168.1.155:8081');
    const adapter: AxiosAdapter = jest.fn(async config => { throw new AxiosError('connection refused', 'ERR_NETWORK', config); });
    const { api } = createAuthSystem({ url: () => 'http://192.168.1.155:8081', development: true, adapter,
      storage: { async read() { return null; }, async write() {}, async clear() {} }, notify: () => undefined });
    await expect(api.login({ email: 'test@example.test', password: 'test-password-123' })).rejects.toMatchObject({ code: 'network' });
    expect(adapter).toHaveBeenCalledTimes(1);
  });
});
