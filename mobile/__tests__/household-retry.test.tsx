import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { fireEvent, userEvent } from '@testing-library/react-native';
import { router } from 'expo-router';
import { QueryClient } from '@tanstack/react-query';
import { appRoutes, renderReadyRouter } from './router-fixture';
import { authenticated, behavior, requests, testSystem, testUser } from './auth-fixture';
import { addHouse, houseId, houses, householdBehavior, makeHouse, memberships, secondUser } from './household-fixture';
import { householdApi, HouseholdError } from '../src/households/api';
import { useHouseholdStore } from '../src/households/store';
import { useAuthStore } from '../src/auth/store';
import { householdCopy as c } from '../src/households/copy';
import { copy as ui } from '../src/i18n';
afterEach(() => jest.restoreAllMocks());

it('REGRESSION: auth succeeds but stale backend household list404 stays an error, not an empty household', async () => {
  householdBehavior.listStatus = 404; await authenticated();
  const app = await renderReadyRouter(appRoutes, { initialUrl: '/today' });
  expect(screen.getByText(c.listUnavailable)).toBeOnTheScreen(); expect(app.getPathname()).toBe('/today');
  expect(useAuthStore.getState().status).toBe('authenticated'); expect(screen.queryByLabelText(c.name)).toBeNull();
  const count = requests.filter(p => p === '/api/households').length;
  await act(async () => Promise.resolve()); expect(requests.filter(p => p === '/api/households')).toHaveLength(count);
});
it.each([0, 1])('successful retry distinguishes authoritative empty list from one household %j', async initial => {
  if (!initial) houses.splice(0);
  householdBehavior.listStatus = 500; await authenticated(); const app = await renderReadyRouter(appRoutes, { initialUrl: '/today' });
  let release!: () => void; householdBehavior.delay = () => new Promise<void>(resolve => { release = resolve; });
  householdBehavior.listStatus = 200; const previous = requests.filter(p => p === '/api/households').length;
  const button = screen.getByRole('button', { name: ui.retry });
  await act(async () => { void fireEvent.press(button); void fireEvent.press(button); });
  expect(await screen.findByRole('progressbar', { name: c.loading })).toBeOnTheScreen(); expect(screen.queryByRole('button', { name: ui.retry })).toBeNull();
  expect(requests.filter(p => p === '/api/households')).toHaveLength(previous + 1);
  await act(async () => { householdBehavior.delay = null; release(); });
  if (!initial) await waitFor(() => expect(app.getPathname()).toBe('/household-setup'));
  else expect(await screen.findByLabelText('Haneyi seç: Gerçek test hanesi')).toBeOnTheScreen();
  expect(useAuthStore.getState().status).toBe('authenticated');
});
it('failed retry visibly loads then returns to error without redirect or automatic loop', async () => {
  householdBehavior.listStatus = 500; await authenticated(); const app = await renderReadyRouter(appRoutes, { initialUrl: '/today' });
  let release!: () => void; householdBehavior.delay = () => new Promise<void>(resolve => { release = resolve; });
  await userEvent.press(screen.getByRole('button', { name: ui.retry }));
  expect(await screen.findByRole('progressbar', { name: c.loading })).toBeOnTheScreen();
  await act(async () => { householdBehavior.delay = null; release(); });
  expect(await screen.findByText(c.errors[500])).toBeOnTheScreen(); expect(app.getPathname()).toBe('/today');
  expect(requests.filter(p => p === '/api/households')).toHaveLength(2);
});
it('network timeout retry succeeds without logging out', async () => {
  await authenticated(); behavior.timeout = true; const app = await renderReadyRouter(appRoutes, { initialUrl: '/today' });
  expect(screen.getByText(c.network)).toBeOnTheScreen(); behavior.timeout = false;
  await userEvent.press(screen.getByRole('button', { name: ui.retry }));
  expect(await screen.findByLabelText('Haneyi seç: Gerçek test hanesi')).toBeOnTheScreen(); expect(app.getPathname()).toBe('/today');
});
it('REGRESSION: cached-success background failure uses isFetching on retry, not only isPending', async () => {
  const mounted = jest.spyOn(QueryClient.prototype, 'mount');
  await authenticated(); const app = await renderReadyRouter(appRoutes, { initialUrl: '/today' });
  const client = mounted.mock.contexts[0] as QueryClient;
  householdBehavior.listStatus = 500;
  await act(async () => { await client.invalidateQueries({ queryKey: ['households'] }); });
  expect(await screen.findByText(c.errors[500])).toBeOnTheScreen(); expect(useHouseholdStore.getState().activeId).toBe(houseId);
  let release!: () => void; householdBehavior.delay = () => new Promise<void>(resolve => { release = resolve; });
  householdBehavior.listStatus = 200; houses.splice(0);
  await userEvent.press(screen.getByRole('button', { name: ui.retry }));
  expect(await screen.findByRole('progressbar', { name: c.loading })).toBeOnTheScreen(); expect(screen.queryByText(c.errors[500])).toBeNull();
  await act(async () => { householdBehavior.delay = null; release(); });
  await waitFor(() => expect(app.getPathname()).toBe('/household-setup')); expect(useHouseholdStore.getState().activeId).toBeNull();
});
it.each([false, true])('stale selected household is reconciled only against successful membership list (other account %s)', async other => {
  await authenticated(); useHouseholdStore.getState().select(other ? secondUser.id : testUser.id, 'ffffffff-ffff-4fff-8fff-ffffffffffff');
  await renderReadyRouter(appRoutes, { initialUrl: '/today' }); expect(useHouseholdStore.getState()).toMatchObject({ userId: testUser.id, activeId: houseId });
});
it('multiple households preserve an existing valid choice and do not redirect repeatedly', async () => {
  const h = makeHouse('22222222-2222-4222-8222-222222222222', 'Seçili ev'); addHouse(h); await authenticated();
  useHouseholdStore.getState().select(testUser.id, h.id); const app = await renderReadyRouter(appRoutes, { initialUrl: '/today' });
  expect(useHouseholdStore.getState().activeId).toBe(h.id); await act(async () => router.navigate('/household'));
  expect(await screen.findByText('Sunucu açıklaması')).toBeOnTheScreen(); expect(useHouseholdStore.getState().activeId).toBe(h.id);
  expect(app.getPathname()).toBe('/household');
});
it.each([403, 404])('detail %i hides protected data, refreshes membership, offers return to actual household list', async status => {
  const original = householdApi.detail; const detail = jest.spyOn(householdApi, 'detail').mockRejectedValue(new HouseholdError(status));
  await authenticated(); const app = await renderReadyRouter(appRoutes, { initialUrl: '/household' });
  expect(screen.queryByText('Sunucu açıklaması')).toBeNull(); expect(screen.queryByRole('button', { name: c.edit })).toBeNull();
  expect(screen.getByText(c.errors[status])).toBeOnTheScreen();
  await userEvent.press(screen.getByRole('button', { name: c.returnToHouses })); await waitFor(() => expect(app.getPathname()).toBe('/households'));
  expect(screen.getByRole('button', { name: 'Gerçek test hanesi' })).toBeOnTheScreen(); expect(detail).toHaveBeenCalledTimes(1);
  detail.mockImplementation(original);
});
it('detail404 re-evaluation removes a membership that ended and routes to setup', async () => {
  jest.spyOn(householdApi, 'detail').mockImplementation(async () => { memberships[houseId] = []; throw new HouseholdError(404); });
  await authenticated(); const app = await renderRouter(appRoutes, { initialUrl: '/household' });
  await waitFor(() => expect(app.getPathname()).toBe('/household-setup')); expect(useHouseholdStore.getState().activeId).toBeNull();
});
it('detail retry refetches the failed query and does not refetch successful members', async () => {
  const detail = jest.spyOn(householdApi, 'detail').mockRejectedValueOnce(new HouseholdError(500)); const members = jest.spyOn(householdApi, 'members');
  await authenticated(); await renderReadyRouter(appRoutes, { initialUrl: '/household' }); expect(members).toHaveBeenCalledTimes(1);
  await userEvent.press(screen.getByRole('button', { name: ui.retry }));
  expect(await screen.findByText('Sunucu açıklaması')).toBeOnTheScreen(); expect(detail).toHaveBeenCalledTimes(2); expect(members).toHaveBeenCalledTimes(1);
});
it('auth restore still blocks household requests and routing until authenticated', async () => {
  useAuthStore.setState({ status: 'restoring', user: null });
  const app = await renderRouter(appRoutes, { initialUrl: '/households' });
  expect(requests).not.toContain('/api/households'); expect(app.getPathname()).toBe('/session');
});
it('logout during list retry clears selection and delayed data cannot reopen private route', async () => {
  householdBehavior.listStatus = 500; await authenticated(); const app = await renderReadyRouter(appRoutes, { initialUrl: '/today' });
  let release!: () => void; householdBehavior.delay = () => new Promise<void>(resolve => { release = resolve; }); householdBehavior.listStatus = 200;
  await userEvent.press(screen.getByRole('button', { name: ui.retry }));
  await act(async () => testSystem.session.logout()); await act(async () => { householdBehavior.delay = null; release(); });
  await waitFor(() => expect(app.getPathname()).toBe('/sign-in')); expect(useHouseholdStore.getState().activeId).toBeNull();
});
it('unauthenticated household-picker deep link and back navigation cannot bypass login', async () => {
  const app = await renderRouter(appRoutes, { initialUrl: '/households' }); expect(app.getPathname()).toBe('/sign-in'); expect(router.canGoBack()).toBe(false);
});
