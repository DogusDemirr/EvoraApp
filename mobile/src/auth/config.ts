import { AuthError } from './errors';
export function apiOrigin(value: string | undefined, development: boolean): string {
  try {
    const url = new URL(value ?? '');
    if (url.username || url.password || url.search || url.hash || url.pathname !== '/' || url.port === '0') throw new Error();
    const privateHost = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(url.hostname);
    if (url.protocol !== 'https:' && !(development && url.protocol === 'http:' && privateHost)) throw new Error();
    return url.origin;
  } catch { throw new AuthError('config', 'API adresi eksik veya güvenli değil. Yayın sürümünde HTTPS, geliştirmede yerel ağ adresi kullanın.'); }
}
