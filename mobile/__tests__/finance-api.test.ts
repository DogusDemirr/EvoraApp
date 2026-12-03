import { createFinanceApi, FinanceError } from '../src/finance/api';
import { authenticated, testAdapter, testStorage, testSystem, testUser } from './auth-fixture';
import { createAuthSystem } from '../src/auth/system';
import { financeBehavior, financeCalls, personalSpaceId } from './finance-fixture';
const scope = { kind: 'Personal' as const, userId: testUser.id }; const range = { fromDate: '2026-01-01', toDateExclusive: '2027-01-01' };
beforeEach(authenticated);
it('uses existing HTTP, exact DTO values, date filter and AbortSignal without writes', async () => {
  const api = createFinanceApi(testSystem.http, testSystem.session.epoch); const signal = new AbortController().signal;
  const space = await api.space(scope, signal); const r = await api.overview(scope, space.id, space.currencyCode, range, 1, signal);
  expect(r.summary.netExpenses).toBe('17.50'); expect(financeCalls.every(x => x.method === 'get' && !!x.signal)).toBe(true);
  expect(financeCalls.at(-1)?.params).toMatchObject({ ...range, currencyCode: 'TRY', upcomingPage: 1 });
});
it.each(['wrong-user', 'wrong-space', 'wrong-currency', 'numeric-money', 'wrong-range'] as const)('rejects %s response without caching a plausible value', async fault => {
  financeBehavior.override = r => fault === 'wrong-user' ? { ...r, meta: { ...r.meta, userId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' } } : fault === 'wrong-space' ? { ...r, meta: { ...r.meta, spaceId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' } } : fault === 'wrong-currency' ? { ...r, meta: { ...r.meta, currencyCode: 'EUR' } } : fault === 'numeric-money' ? { ...r, summary: { ...r.summary, netExpenses: 17.5 } } : { ...r, meta: { ...r.meta, fromDate: '2025-01-01' } };
  await expect(createFinanceApi(testSystem.http, testSystem.session.epoch).overview(scope, personalSpaceId, 'TRY', range)).rejects.toMatchObject({ status: 502 });
});
it.each([403, 404, 409, 500])('domain %s does not log out the auth session or retry writes', async status => {
  financeBehavior.status = status; await expect(createFinanceApi(testSystem.http, testSystem.session.epoch).overview(scope, personalSpaceId, 'TRY', range)).rejects.toBeInstanceOf(FinanceError);
  expect(testSystem.session.snapshot().status).toBe('authenticated'); expect(financeCalls).toHaveLength(1);
});
it('rejects an old account response after epoch change', async () => {
  let epoch = 1; financeBehavior.delay = async () => { epoch = 2; };
  await expect(createFinanceApi(testSystem.http, () => epoch).overview(scope, personalSpaceId, 'TRY', range)).rejects.toMatchObject({ stale: true });
});
it('a fresh application session restores storage before finance uses the restored user and token', async () => {
  let stored = await testStorage.read(); let release!: () => void; const block = new Promise<void>(r => { release = r; });
  const fresh = createAuthSystem({ url: () => 'https://api.example.test', development: false, adapter: testAdapter,
    storage: { async read() { await block; return stored; }, async write(value) { stored = value; }, async clear() { stored = null; } }, notify: () => undefined });
  const restoring = fresh.session.restore(); expect(fresh.session.snapshot().status).toBe('restoring'); expect(financeCalls).toHaveLength(0);
  release(); await restoring; expect(fresh.session.snapshot().user?.id).toBe(testUser.id);
  const api = createFinanceApi(fresh.http, fresh.session.epoch); const space = await api.space(scope); const report = await api.overview(scope, space.id, space.currencyCode, range);
  expect(report.meta.userId).toBe(testUser.id); expect(report.summary.netExpenses).toBe('17.50'); await fresh.session.logout();
});
