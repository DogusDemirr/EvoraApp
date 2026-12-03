import { AuthError, expired, safeError } from './errors';
import type { AuthApi, AuthState, Credentials, Registration, TokenPair, TokenStorage, UserProfile } from './types';
import { flow } from '../diagnostics/flow';
import { storageDeadline } from './storageDeadline';
export class AuthSession {
  private state: AuthState = { status: 'restoring', user: null, message: null, entry: undefined };
  private access: string | null = null;
  private refresh: string | null = null;
  private expires = 0;
  private generation = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private rotation: Promise<string> | null = null;
  private rotationEpoch = -1;
  private boot: Promise<void> | null = null;
  constructor(private api: AuthApi, private storage: TokenStorage, private notify: (state: AuthState) => void, private now = Date.now) {}
  snapshot = () => this.state;
  epoch = () => this.generation;
  private publish(status: AuthState['status'], user: UserProfile | null = null, message: string | null = null, entry?: 'sign-in') { this.state = { status, user, message, entry }; flow.emit('auth.state', { state: status }); this.notify(this.state); }
  private serialized<T>(action: () => Promise<T>): Promise<T> { const result = this.queue.then(action); this.queue = result.catch(() => undefined); return result; }
  private check(epoch: number) { if (epoch !== this.generation) throw expired(); }
  private revoke(token: string | null) { if (token) void this.api.logout(token).catch(() => undefined); }
  private async clear(epoch: number) {
    const attempt = flow.current();
    try { await storageDeadline('storage-clear', this.serialized(() => { flow.emit('SECURE_STORE_NATIVE_STARTED', { state: 'storage-clear' }, attempt); return this.storage.clear(); }), attempt); }
    catch { if (epoch === this.generation) this.publish('storage-error', null, 'Güvenli depolama temizlenemedi. Tekrar deneyin; gerekirse uygulama verilerini cihaz ayarlarından silin.'); throw new AuthError('storage', 'Güvenli depolama kullanılamıyor.'); }
  }
  private async accept(pair: TokenPair, epoch: number) {
    const attempt = flow.current();
    try {
      this.check(epoch);
      let user: UserProfile;
      try { user = await this.api.me(pair.accessToken); }
      catch (error) { const failure = safeError(error); throw new AuthError('profile', 'Giriş yanıtı alındı ancak profil doğrulanamadı. Bağlantınızı kontrol edip yeniden giriş yapın.', failure.status); }
      this.check(epoch);
      if (user.id !== pair.user.id || Date.parse(pair.accessTokenExpiresAt) <= this.now()) throw expired();
      await storageDeadline('storage-write', this.serialized(async () => {
        this.check(epoch);
        flow.emit('SECURE_STORE_NATIVE_STARTED', { state: 'storage-write' }, attempt);
        try { await this.storage.write({ version: 1, apiOrigin: this.api.origin(), refreshToken: pair.refreshToken }); flow.emit('storage.write', { outcome: 'ok' }, attempt); }
        catch { flow.emit('storage.write', { outcome: 'failed' }, attempt); throw new AuthError('storage', 'Oturum güvenli depolamaya kaydedilemedi. Cihaz ayarlarını kontrol edip yeniden deneyin.'); }
        this.check(epoch);
      }), attempt);
      this.access = pair.accessToken; this.refresh = pair.refreshToken; this.expires = Date.parse(pair.accessTokenExpiresAt);
      this.publish('authenticated', user); return pair.accessToken;
    } catch (error) { this.revoke(pair.refreshToken); throw error; }
  }
  restore(): Promise<void> {
    if (this.boot) return this.boot;
    // A provider remount/late effect must not consume a freshly logged-in session again.
    if (this.state.status !== 'restoring') { flow.emit('restore.skip', { state: this.state.status }); return Promise.resolve(); }
    const attempt = flow.begin(); flow.emit('restore.start', {}, attempt);
    const epoch = this.generation;
    this.boot = (async () => {
      try {
        const saved = await storageDeadline('storage-read', this.serialized(() => { flow.emit('SECURE_STORE_NATIVE_STARTED', { state: 'storage-read' }, attempt); return this.storage.read(); }), attempt).catch(error => { flow.emit('storage.read', { outcome: 'failed' }, attempt); throw error; }); flow.emit('storage.read', { outcome: 'ok', count: saved ? 1 : 0 }, attempt); this.check(epoch);
        if (!saved) { this.publish('anonymous'); return; }
        if (saved.apiOrigin !== this.api.origin()) { await this.clear(epoch); this.check(epoch); this.publish('anonymous'); return; }
        this.refresh = saved.refreshToken; await this.rotate(epoch);
      } catch (error) { if (epoch === this.generation) await this.end(safeError(error).message); }
    })(); return this.boot;
  }
  async login(value: Credentials, registration?: Registration) {
    if (['authenticating', 'signing-out', 'storage-error'].includes(this.state.status)) throw new AuthError('busy', 'Önce devam eden oturum işlemini tamamlayın.');
    const attempt = flow.begin(); flow.emit('login.submit', {}, attempt); flow.emit('login.start', {}, attempt);
    const started = Date.now(); let success = false; flow.emit('AUTH_SUBMIT_STARTED', {}, attempt);
    const epoch = ++this.generation;
    this.revoke(this.refresh);
    this.access = null; this.refresh = null; this.publish('authenticating');
    try {
      await this.clear(epoch); this.check(epoch);
      if (registration) { await this.api.register(registration); this.check(epoch); }
      const pair = await this.api.login(value); await this.accept(pair, epoch);
      success = true;
      flow.emit('AUTH_STATE_AUTHENTICATED', { state: 'authenticated', durationMs: Date.now() - started }, attempt);
    } catch (error) {
      const failure = safeError(error);
      flow.emit('login.failure', { status: failure.status, outcome: 'failed' }, attempt);
      flow.emit('AUTH_STATE_FAILED', { status: failure.status, state: this.state.status, outcome: 'failed', durationMs: Date.now() - started }, attempt);
      if (epoch === this.generation) {
        // A failed public form is not logout: keep the form mounted during cleanup.
        this.access = null; this.refresh = null; this.expires = 0;
        try { if (this.state.status !== 'storage-error') { await this.clear(epoch); if (epoch === this.generation) this.publish('anonymous', null, failure.message, 'sign-in'); } }
        catch { /* Preserve blocking storage-error if neither cleanup method works. */ }
      }
      throw failure;
    }
    finally { flow.emit('AUTH_SUBMIT_FINISHED', { state: this.state.status, durationMs: Date.now() - started, outcome: success ? 'ok' : 'failed' }, attempt); }
  }
  private async rotate(epoch: number): Promise<string> {
    if (this.rotation && this.rotationEpoch === epoch) return this.rotation;
    const old = this.refresh; if (!old) throw expired();
    const work = (async () => {
      try {
        // Clear before consuming: a crash must never replay a rotated token on restart.
        await this.clear(epoch); this.check(epoch);
        const pair = await this.api.refresh(old); return await this.accept(pair, epoch);
      } catch (error) { this.revoke(old); if (epoch === this.generation) await this.end('Oturum yenilenemedi. Lütfen yeniden giriş yapın.'); throw safeError(error); }
    })();
    this.rotation = work; this.rotationEpoch = epoch;
    try { return await work; } finally { if (this.rotation === work) this.rotation = null; }
  }
  async token(): Promise<{ value: string; epoch: number }> {
    const epoch = this.generation; if (this.state.status !== 'authenticated' || !this.access) throw expired();
    const value = this.expires <= this.now() + 30_000 ? await this.rotate(epoch) : this.access;
    this.check(epoch); return { value, epoch };
  }
  async unauthorized(sent: string, epoch: number): Promise<string> {
    this.check(epoch); if (!this.access || this.state.status !== 'authenticated') throw expired();
    if (this.access !== sent) return this.access; return this.rotate(epoch);
  }
  async reject(epoch: number) { if (epoch === this.generation) await this.end('Oturum doğrulanamadı. Yeniden giriş yapın.'); }
  private async end(message: string | null = null) {
    const token = this.refresh; const epoch = ++this.generation;
    this.access = null; this.refresh = null; this.expires = 0; this.publish('signing-out'); this.revoke(token);
    try { await this.clear(epoch); if (epoch === this.generation) this.publish('anonymous', null, message, 'sign-in'); } catch { /* Keep blocking storage-error. */ }
  }
  logout = () => this.end();
  retryClear = () => this.end();
}
