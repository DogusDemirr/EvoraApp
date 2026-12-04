import axios, { type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';
import { apiOrigin } from './config';
import { AuthError, expired, safeError } from './errors';
import { AuthSession } from './session';
import { pairSchema, profileSchema, type AuthState, type Credentials, type Registration, type TokenStorage } from './types';
import { flow } from '../diagnostics/flow';
import type { z } from 'zod';
type Request = InternalAxiosRequestConfig & { authEpoch?: number; sentAccess?: string; authRetried?: boolean };
export function createAuthSystem(options: { url: () => string | undefined; development: boolean; storage: TokenStorage; notify: (state: AuthState) => void; adapter?: AxiosAdapter; now?: () => number }) {
  const origin = () => apiOrigin(options.url(), options.development);
  const raw = axios.create({ timeout: 10_000, adapter: options.adapter });
  raw.interceptors.request.use(config => { config.baseURL = origin(); return config; });
  raw.interceptors.response.use(value => value, error => Promise.reject(safeError(error)));
  async function observed<T>(step: 'login' | 'me' | 'refresh', work: () => Promise<{ status: number; data: unknown }>, schema: z.ZodType<T>) {
    const attempt = flow.current(); let received = false; const started = Date.now();
    if (step === 'login') flow.emit('AUTH_REQUEST_SENT', {}, attempt);
    if (step === 'me') flow.emit('AUTH_ME_STARTED', {}, attempt);
    try {
      const response = await work(); received = true; flow.emit(`${step}.http`, { status: response.status, outcome: 'ok' }, attempt);
      if (step !== 'refresh') flow.emit(step === 'login' ? 'AUTH_HTTP_RESULT' : 'ME_HTTP_RESULT', { status: response.status, durationMs: Date.now() - started, outcome: 'ok' }, attempt);
      const parsed = schema.safeParse(response.data); flow.emit(`${step}.response`, { outcome: parsed.success ? 'ok' : 'invalid' }, attempt);
      if (!parsed.success) throw new AuthError('response', 'Sunucu yanıtı doğrulanamadı. Lütfen yeniden deneyin.');
      if (step !== 'refresh') flow.emit(step === 'login' ? 'AUTH_HTTP_COMPLETED' : 'AUTH_ME_COMPLETED', { status: response.status, durationMs: Date.now() - started, outcome: 'ok' }, attempt);
      return parsed.data;
    } catch (error) {
      const failure = safeError(error);
      if (step !== 'refresh') flow.emit(step === 'login' ? 'AUTH_HTTP_FAILED' : 'AUTH_ME_FAILED', { status: failure.status, durationMs: Date.now() - started, outcome: received ? 'invalid' : failure.status ? 'failed' : 'network' }, attempt);
      if (!received) flow.emit(`${step}.http`, { status: failure.status, outcome: failure.status ? 'failed' : 'network' }, attempt);
      if (!received && step !== 'refresh') flow.emit(step === 'login' ? 'AUTH_HTTP_RESULT' : 'ME_HTTP_RESULT', { status: failure.status, durationMs: Date.now() - started, outcome: failure.status ? 'failed' : 'network' }, attempt);
      throw failure;
    }
  }
  const api = {
    origin,
    async register(value: Registration) {
      const response = await raw.post('/api/auth/register', value);
      if (response.status !== 201) throw new AuthError('response', 'Kayıt yanıtı doğrulanamadı. Tekrar kayıt denemeden önce giriş yapmayı deneyin.');
      return profileSchema.parse(response.data);
    },
    async login(value: Credentials) { return observed('login', () => raw.post('/api/auth/login', value), pairSchema); },
    async refresh(refreshToken: string) { return observed('refresh', () => raw.post('/api/auth/refresh', { refreshToken }), pairSchema); },
    async logout(refreshToken: string) { await raw.post('/api/auth/logout', { refreshToken }); },
    async me(access: string) { return observed('me', () => raw.get('/api/auth/me', { headers: { Authorization: `Bearer ${access}` } }), profileSchema); },
    async forgot(email: string) { await raw.post('/api/auth/forgot-password', { email }); },
    async reset(token: string, newPassword: string) { await raw.post('/api/auth/reset-password', { token, newPassword }); },
  };
  const session = new AuthSession(api, options.storage, options.notify, options.now);
  const http = axios.create({ timeout: 10_000, adapter: options.adapter });
  http.interceptors.request.use(async (config: Request) => {
    if (!config.url?.startsWith('/api/') || config.url.startsWith('//') || /^\/api\/auth\/(login|register|refresh|logout|forgot-password|reset-password)(\/|$)/.test(config.url)) throw new AuthError('request', 'Bu istek oturum istemcisi için uygun değil.');
    if (config.authEpoch !== undefined && config.authEpoch !== session.epoch()) throw expired();
    const token = await session.token(); config.baseURL = origin(); config.authEpoch = token.epoch; config.sentAccess = token.value;
    config.headers.set('Authorization', `Bearer ${token.value}`); return config;
  });
  http.interceptors.response.use(value => value, async (error: unknown) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const config = error.config as Request | undefined;
      if (config?.sentAccess && config.authEpoch !== undefined) {
        if (config.authRetried) { await session.reject(config.authEpoch); throw expired(); }
        config.authRetried = true; await session.unauthorized(config.sentAccess, config.authEpoch); return http.request(config);
      }
    }
    throw safeError(error);
  });
  return { session, api, http };
}
