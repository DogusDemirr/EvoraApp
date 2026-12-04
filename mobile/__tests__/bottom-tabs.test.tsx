import { act, screen, waitFor } from 'expo-router/testing-library';
import { userEvent } from '@testing-library/react-native';
import { router } from 'expo-router';
import { authenticated, requests, testSystem } from './auth-fixture';
import { appRoutes, renderReadyRouter } from './router-fixture';
import { BackHandler, Platform } from 'react-native';
import { usePreferences } from '../src/state/preferences';
import { copy as c } from '../src/i18n';
import { uxCopy as u } from '../src/i18n/runtime';
import { householdCopy as h } from '../src/households/copy';
import { financeTr as f } from '../src/finance/copy';
import { addHouse, makeHouse, houses, houseId } from './household-fixture';
import { seedList } from './shopping-fixture';
import { financeCalls } from './finance-fixture';
import { flow } from '../src/diagnostics/flow';

const originalOS = Platform.OS;
beforeEach(() => { Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true }); });
afterEach(() => { Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true }); });
async function tab(route: string) { await userEvent.press(screen.getByTestId(`tab-${route}`)); await waitFor(() => expect(screen.getByTestId(`tab-${route}`)).toHaveProp('accessibilityState', expect.objectContaining({ selected: true }))); }

it('renders all five actual tab buttons after login, not merely route files', async () => {
  await authenticated(); await renderReadyRouter(appRoutes, { initialUrl: '/today' });
  for (const [route, label] of [['today', 'Bugün'], ['shopping', 'Alışveriş'], ['tasks', 'Görevler'], ['finance', 'Finans'], ['more', 'Diğer']]) {
    await waitFor(() => expect(screen.getByTestId(`tab-${route}`)).toHaveProp('accessibilityLabel', label));
    expect(screen.getByTestId(`tab-${route}`)).toBeOnTheScreen();
  }
  expect(screen.getAllByTestId(/^tab-/)).toHaveLength(5);
});

it('actual tab presses open shopping, tasks, finance and More while preserving the session and navigator', async () => {
  await authenticated(); const emit = jest.spyOn(flow, 'emit');
  try {
    const epoch = testSystem.session.epoch();
    const app = await renderReadyRouter(appRoutes, { initialUrl: '/today' });
    await tab('shopping'); await screen.findByRole('button', { name: 'Haftalık alışveriş: Listeyi Aç' }); expect(app.getPathname()).toBe('/shopping');
    await tab('tasks'); await screen.findAllByText('Sunucudaki görev'); expect(app.getPathname()).toBe('/tasks');
    await tab('finance'); await screen.findByText(f.summary); expect(app.getPathname()).toBe('/finance');
    await tab('more'); expect(app.getPathname()).toBe('/more');
    for (const title of [c.household, h.members, c.profile, c.settings, u.guide, u.legal, u.kvkk, u.privacy]) expect(screen.getByText(title)).toBeOnTheScreen();
    expect(testSystem.session.epoch()).toBe(epoch); expect(testSystem.session.snapshot().status).toBe('authenticated');
    expect(requests.filter(path => path === '/api/auth/login')).toHaveLength(1);
    expect(requests.filter(path => path === '/api/auth/refresh')).toHaveLength(0);
    expect(emit.mock.calls.filter(call => call[0] === 'root.unmount')).toHaveLength(0);
    expect(emit.mock.calls.filter(call => call[0] === 'navigation.tabs.ready')).toHaveLength(1);
  } finally { emit.mockRestore(); }
});

it('More reuses profile/settings, member management, guide and legal destinations with safe back history', async () => {
  await authenticated(); const app = await renderReadyRouter(appRoutes, { initialUrl: '/more' });
  await userEvent.press(screen.getByText(c.settings)); await waitFor(() => expect(app.getPathname()).toBe('/settings'));
  await act(async () => router.back()); await waitFor(() => expect(app.getPathname()).toBe('/more'));
  await userEvent.press(screen.getByText(h.members)); await waitFor(() => expect(app.getPathname()).toBe('/household'));
  await act(async () => router.back()); await waitFor(() => expect(app.getPathname()).toBe('/more'));
  await userEvent.press(screen.getByText(u.guide)); expect(await screen.findByRole('button', { name: u.close })).toBeOnTheScreen();
  await userEvent.press(screen.getByRole('button', { name: u.close }));
  await userEvent.press(screen.getByText(u.privacy)); await waitFor(() => expect(app.getPathname()).toBe('/legal/privacy'));
  await act(async () => router.back()); await waitFor(() => expect(app.getPathname()).toBe('/more'));
  expect(testSystem.session.snapshot().status).toBe('authenticated');
});

it('changes all tab labels TR/EN without changing authenticated identity or route', async () => {
  await authenticated(); const epoch = testSystem.session.epoch(); await renderReadyRouter(appRoutes, { initialUrl: '/today' });
  await act(async () => usePreferences.setState({ locale: 'en' }));
  for (const [route, label] of [['today', 'Today'], ['shopping', 'Shopping'], ['tasks', 'Tasks'], ['finance', 'Finance'], ['more', 'More']]) expect(screen.getByTestId(`tab-${route}`)).toHaveProp('accessibilityLabel', label);
  expect(screen.getAllByTestId(/^tab-/)).toHaveLength(5); expect(testSystem.session.epoch()).toBe(epoch);
});

it('switching household through Today hides the old shopping data on the actual shopping tab', async () => {
  const second = '22222222-2222-4222-8222-222222222222'; addHouse(makeHouse(second, 'İkinci hane')); seedList(second, 'İkinci hanenin listesi', '88888888-8888-4888-8888-888888888888');
  await authenticated(); await renderReadyRouter(appRoutes, { initialUrl: '/today' });
  await tab('shopping'); await screen.findByRole('button', { name: 'Haftalık alışveriş: Listeyi Aç' });
  await tab('today'); await userEvent.press(screen.getByLabelText('Haneyi seç: İkinci hane'));
  await tab('shopping'); await screen.findByRole('button', { name: 'İkinci hanenin listesi: Listeyi Aç' }); await waitFor(() => expect(screen.queryAllByText('Haftalık alışveriş')).toHaveLength(0));
  expect(testSystem.session.snapshot().status).toBe('authenticated');
});

it('finance tab isolates personal and household cache across tab switches', async () => {
  await authenticated(); await renderReadyRouter(appRoutes, { initialUrl: '/today' }); await tab('finance'); await screen.findByText(f.summary);
  expect(screen.getAllByText('17,50 TRY').length).toBeGreaterThan(0);
  await userEvent.press(screen.getByRole('radio', { name: `${f.shared} · ${houses[0].name}` }));
  await waitFor(() => expect(screen.queryAllByText('17,50 TRY')).toHaveLength(0)); await screen.findByText(f.summary);
  expect(screen.getAllByText('33,00 TRY').length).toBeGreaterThan(0);
  await tab('more'); await tab('finance'); await screen.findByText(f.summary);
  expect(screen.queryAllByText('17,50 TRY')).toHaveLength(0);
  expect(financeCalls.some(call => call.url.includes(`/households/${houseId}/finance`))).toBe(true);
});

it('no-household login still reaches create/join; anonymous finance deep links remain blocked', async () => {
  houses.splice(0); await authenticated(); const app = await renderReadyRouter(appRoutes, { initialUrl: '/today' });
  await waitFor(() => expect(app.getPathname()).toBe('/household-setup'));
  await act(async () => { await testSystem.session.logout(); router.push('/finance'); });
  await waitFor(() => expect(app.getPathname()).toBe('/sign-in'));
});

it('Android hardware back returns a noninitial tab to Today without logout or a navigation loop', async () => {
  const handlers: Parameters<typeof BackHandler.addEventListener>[1][] = [];
  const subscribe = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
    handlers.push(handler); return { remove: () => { const index = handlers.indexOf(handler); if (index >= 0) handlers.splice(index, 1); } };
  });
  try {
    await authenticated(); const app = await renderReadyRouter(appRoutes, { initialUrl: '/today' });
    await tab('more'); expect(app.getPathname()).toBe('/more');
    expect(handlers.length).toBeGreaterThan(0);
    await act(async () => { for (const handler of [...handlers].reverse()) if (handler({ type: 'hardwareBackPress', timeStamp: Date.now() })) break; });
    await waitFor(() => expect(app.getPathname()).toBe('/today'));
    expect(testSystem.session.snapshot().status).toBe('authenticated');
    expect(screen.getAllByTestId(/^tab-/)).toHaveLength(5);
  } finally { subscribe.mockRestore(); }
});
