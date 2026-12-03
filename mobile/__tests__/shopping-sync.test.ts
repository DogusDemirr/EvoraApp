import { AppState, type AppStateStatus } from 'react-native';
import { QueryClient, QueryObserver, type QueryKey } from '@tanstack/react-query';
import { ShoppingSync } from '../src/shopping/sync';
import { ShoppingError } from '../src/shopping/api';
import { AxiosError, type AxiosAdapter } from 'axios';
import { createAuthSystem } from '../src/auth/system';
import { testUser } from './auth-fixture';
let change: (state: AppStateStatus) => void;
let disposals: (() => void)[] = [];
const originalState = AppState.currentState;
beforeEach(() => { jest.useFakeTimers(); AppState.currentState = 'active'; jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => { change = listener; return { remove: jest.fn() }; }); });
afterEach(() => { for (const dispose of disposals.reverse()) dispose(); disposals = []; AppState.currentState = originalState; jest.restoreAllMocks(); jest.useRealTimers(); });
function fixture(work: () => Promise<unknown> = async () => 1, key: QueryKey = ['shopping', 'user', 1, 'house', 'items', 'list']) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const fetch = jest.fn(work); const observer = new QueryObserver(client, { queryKey: key, queryFn: fetch, initialData: 0 as unknown, staleTime: Infinity });
  const unsubscribe = observer.subscribe(() => {}); const sync = new ShoppingSync(client); const notify = jest.fn(); const lease = sync.watch({ keys: [key], paused: false }, notify);
  disposals.push(() => { lease.release(); unsubscribe(); client.clear(); }); return { client, sync, key, lease, fetch, notify };
}
it('10 saniyede bir refetch eder; aynı key için iki lease tek HTTP işi üretir', async () => {
  const f = fixture(); const second = f.sync.watch({ keys: [f.key], paused: false }, jest.fn()); disposals.push(second.release);
  await jest.advanceTimersByTimeAsync(30_000); expect(f.fetch).toHaveBeenCalledTimes(3);
});
it('background durur, active dönüşü hemen yeniler; son lease kaldırılınca durur', async () => {
  const f = fixture(); await jest.advanceTimersByTimeAsync(10_000); expect(f.fetch).toHaveBeenCalledTimes(1);
  change('background'); await jest.advanceTimersByTimeAsync(60_000); expect(f.fetch).toHaveBeenCalledTimes(1);
  change('active'); await jest.advanceTimersByTimeAsync(0); expect(f.fetch).toHaveBeenCalledTimes(2);
  f.lease.release(); await jest.advanceTimersByTimeAsync(60_000); expect(f.fetch).toHaveBeenCalledTimes(2);
});
it('uzun HTTP isteği sırasında paralel polling başlatmaz', async () => {
  let release!: () => void; const gate = new Promise<void>(r => { release = r; }); const f = fixture(async () => { await gate; return 1; });
  await jest.advanceTimersByTimeAsync(60_000); expect(f.fetch).toHaveBeenCalledTimes(1);
  release(); await jest.advanceTimersByTimeAsync(10_001); expect(f.fetch).toHaveBeenCalledTimes(2);
});
it('save pause sırasında polling durur; yeniden açılınca tek timer devam eder', async () => {
  const f = fixture(); f.lease.update({ keys: [f.key], paused: true }); await jest.advanceTimersByTimeAsync(60_000); expect(f.fetch).not.toHaveBeenCalled();
  f.lease.update({ keys: [f.key], paused: false }); await jest.advanceTimersByTimeAsync(10_000); expect(f.fetch).toHaveBeenCalledTimes(1);
});
it('offline hatalarında 20/40/60 sn backoff; beş dakikada altı istek, retry fırtınası yok', async () => {
  const f = fixture(async () => { throw new ShoppingError(); }); await jest.advanceTimersByTimeAsync(300_000);
  expect(f.fetch).toHaveBeenCalledTimes(6); expect(f.notify).toHaveBeenLastCalledWith('stale'); expect(f.client.getQueryData(f.key)).toBe(0);
});
it('sağlıklı beş dakikada 30 round; başarılı yeniden bağlantı base intervali geri getirir', async () => {
  const f = fixture(); await jest.advanceTimersByTimeAsync(300_000); expect(f.fetch).toHaveBeenCalledTimes(30);
});
it('ağ geri geldiğinde active refetch toparlar ve 10 saniyelik normal ritme döner', async () => {
  let offline = true; const f = fixture(async () => { if (offline) throw new ShoppingError(); return 9; });
  await jest.advanceTimersByTimeAsync(10_000); expect(f.notify).toHaveBeenLastCalledWith('stale');
  change('background'); offline = false; change('active'); await jest.advanceTimersByTimeAsync(0);
  expect(f.client.getQueryData(f.key)).toBe(9); expect(f.notify).toHaveBeenLastCalledWith('idle');
  await jest.advanceTimersByTimeAsync(10_000); expect(f.fetch).toHaveBeenCalledTimes(3);
});
it('değişmeyen parent için ürünleri her tur tekrar indirmez; version değişince okur', async () => {
  const f = fixture(); const detailKey = [...f.key.slice(0, 4), 'detail', 'list']; let version = 'first';
  const metadata = jest.fn(async () => ({ concurrencyToken: version }));
  const observer = new QueryObserver(f.client, { queryKey: detailKey, queryFn: metadata, initialData: { concurrencyToken: version }, staleTime: Infinity });
  const stop = observer.subscribe(() => {}); disposals.push(stop); f.lease.update({ keys: [f.key, detailKey], paused: false });
  await jest.advanceTimersByTimeAsync(300_000); expect(metadata).toHaveBeenCalledTimes(30); expect(f.fetch).toHaveBeenCalledTimes(1);
  version = 'second'; await jest.advanceTimersByTimeAsync(10_000); expect(f.fetch).toHaveBeenCalledTimes(2);
  let release!: () => void; const gate = new Promise<void>(r => { release = r; });
  f.fetch.mockImplementationOnce(async () => { await gate; return 'older snapshot'; });
  const manual = f.client.refetchQueries({ queryKey: f.key, exact: true }); version = 'third';
  await jest.advanceTimersByTimeAsync(10_000); expect(f.fetch).toHaveBeenCalledTimes(3);
  release(); await manual; await jest.advanceTimersByTimeAsync(0);
  await jest.advanceTimersByTimeAsync(10_000); expect(f.fetch).toHaveBeenCalledTimes(4);
});
it.each([403, 404])('%i erişim kaybını otomatik tekrar sorgulamaz', async status => {
  const f = fixture(async () => { throw new ShoppingError(status); }); await jest.advanceTimersByTimeAsync(120_000); expect(f.fetch).toHaveBeenCalledTimes(1);
});
it('hane değişiminde retained eski sorgunun gecikmiş verisi yeni keyi bozamaz', async () => {
  let release!: () => void; const gate = new Promise<void>(r => { release = r; }); const f = fixture(async () => { await gate; return 'old'; });
  await jest.advanceTimersByTimeAsync(10_000); const next = ['shopping', 'user', 1, 'new-house', 'items', 'list']; f.client.setQueryData(next, 'new');
  f.lease.update({ keys: [next], paused: false }); release(); await jest.advanceTimersByTimeAsync(0);
  expect(f.client.getQueryData(next)).toBe('new'); expect(f.client.getQueryData(f.key)).toBe('old');
});
it('yanlış polling konfigürasyonunu reddeder', () => { const client = new QueryClient(); for (const intervalMs of [0, NaN, Infinity]) expect(() => new ShoppingSync(client, { intervalMs, maxBackoffMs: 60_000 })).toThrow(); client.clear(); });
it('liste → detay odak devrinde ortak ürün sorgusunu iptal edip pending bırakmaz', async () => {
  let release!: () => void; const gate = new Promise<void>(r => { release = r; }); const f = fixture(async () => { await gate; return 7; });
  await jest.advanceTimersByTimeAsync(10_000); f.lease.release();
  const detailLease = f.sync.watch({ keys: [f.key], paused: false }, jest.fn()); disposals.push(detailLease.release);
  release(); await jest.advanceTimersByTimeAsync(0); expect(f.client.getQueryData(f.key)).toBe(7);
});
it('odak kaybı primary GET sırasında olursa sonradan items GET başlatmaz', async () => {
  const f = fixture(); let release!: () => void; const gate = new Promise<void>(r => { release = r; });
  const key = [...f.key.slice(0, 4), 'detail', 'list'];
  const observer = new QueryObserver(f.client, { queryKey: key, queryFn: async () => { await gate; return { concurrencyToken: 'next' }; }, initialData: { concurrencyToken: 'first' }, staleTime: Infinity });
  const stop = observer.subscribe(() => {}); disposals.push(stop); f.lease.update({ keys: [f.key, key], paused: false });
  await jest.advanceTimersByTimeAsync(10_000); f.lease.release(); release(); await jest.advanceTimersByTimeAsync(0); expect(f.fetch).not.toHaveBeenCalled();
});
it('polling iki eşzamanlı 401 alırsa yalnız bir refresh ve sınırlı retry yapar', async () => {
  let refreshes = 0; let logouts = 0;
  const pair = (accessToken: string) => ({ accessToken, refreshToken: '1'.repeat(86), accessTokenExpiresAt: new Date(Date.now() + 300_000).toISOString(), user: testUser });
  const adapter: AxiosAdapter = async config => {
    let status = 200; let data: unknown = 1;
    if (config.url?.endsWith('/login')) data = pair('access-1');
    else if (config.url?.endsWith('/refresh')) { refreshes++; data = pair('access-2'); }
    else if (config.url?.endsWith('/me')) data = testUser;
    else if (config.url?.endsWith('/logout')) { logouts++; status = 204; }
    else if (config.headers.get('Authorization') === 'Bearer access-1') status = 401;
    const response = { config, data, status, headers: {}, statusText: '' };
    if (status === 401) throw new AxiosError('unauthorized fixture', 'ERR_BAD_RESPONSE', config, undefined, response); return response;
  };
  const system = createAuthSystem({ url: () => 'https://api.example.test', development: false, adapter, storage: { async read() { return null; }, async write() {}, async clear() {} }, notify: () => {} });
  await system.session.login({ email: testUser.email, password: 'test-password-123' });
  const f = fixture(async () => (await system.http.get('/api/households/test/shopping-lists')).data);
  const key = [...f.key, 'second']; const observer = new QueryObserver(f.client, { queryKey: key, queryFn: async () => (await system.http.get('/api/households/test/shopping-lists/list/items')).data, initialData: 0, staleTime: Infinity });
  const stop = observer.subscribe(() => {}); disposals.push(stop); f.lease.update({ keys: [f.key, key], paused: false });
  await jest.advanceTimersByTimeAsync(10_000); expect(refreshes).toBe(1); expect(logouts).toBe(0); expect(system.session.snapshot().status).toBe('authenticated'); expect(f.client.getQueryData(key)).toBe(1);
});
