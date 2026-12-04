import * as SecureStore from 'expo-secure-store';
import { act, fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { appRoutes, renderReadyRouter } from './router-fixture';
import { authenticated, anonymous, requests, testSystem } from './auth-fixture';
import { setLanguagePreference } from '../src/state/preferences';
import { resources, uxCopy as u } from '../src/i18n/runtime';
import { legalDocuments } from '../src/legal/documents';
import { taskId, tasks } from './task-fixture';
import { useHouseholdStore } from '../src/households/store';
import { useDemoStore } from '../src/demo/store';
import { copy } from '../src/i18n';
beforeEach(async () => { jest.mocked(SecureStore.getItemAsync).mockResolvedValue(null); await authenticated(); });
afterEach(() => { jest.mocked(SecureStore.getItemAsync).mockResolvedValue(null); });
it.each(['kvkk', 'privacy'] as const)('public %s is accessible before registration and sends no registration request', async doc => {
  await anonymous(); const app = await renderReadyRouter(appRoutes, { initialUrl: '/sign-up' });
  await userEvent.press(screen.getByRole('link', { name: doc === 'kvkk' ? u.kvkk : u.privacy }));
  await waitFor(() => expect(app.getPathname()).toBe(`/legal/${doc}`));
  expect(screen.getByRole('header', { name: legalDocuments.tr[doc].title })).toBeOnTheScreen();
  expect(screen.getAllByText(u.draft).length).toBeGreaterThan(0); expect(requests).not.toContain('/api/auth/register');
  await act(async () => router.back()); await waitFor(() => expect(app.getPathname()).toBe('/sign-up'));
  expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
});
it.each(['tr', 'en'] as const)('%s legal documents are separate drafts with matching sections and explicit unresolved identity/contact items', locale => {
  expect(legalDocuments[locale].kvkk.title).not.toBe(legalDocuments[locale].privacy.title);
  for (const doc of ['kvkk', 'privacy'] as const) {
    const text = legalDocuments[locale][doc]; expect(text.sections).toHaveLength(legalDocuments.tr[doc].sections.length);
    expect(text.sections.every(s => s.title.trim() && s.body.trim())).toBe(true);
    expect(text.sections.map(s => s.body).join(' ')).toContain('TODO');
    expect(text.sections.map(s => s.body).join(' ')).not.toMatch(/support@|mailto:/);
  }
});
it('usage guide is optional, supports next/back/close and changes language without losing its step or session', async () => {
  const app = await renderReadyRouter(appRoutes, { initialUrl: '/today' });
  await userEvent.press(screen.getByTestId('tab-more')); expect(screen.queryByLabelText(u.step(1, 8))).toBeNull();
  const epoch = testSystem.session.epoch(); const household = useHouseholdStore.getState().activeId;
  await userEvent.press(screen.getByRole('button', { name: u.guide })); expect(screen.getAllByRole('button', { name: u.previous }).at(-1)!).toBeDisabled();
  await userEvent.press(screen.getByRole('button', { name: u.next })); await userEvent.press(screen.getByRole('button', { name: u.next }));
  expect(screen.getByLabelText(u.step(3, 8))).toBeOnTheScreen();
  await act(async () => { await setLanguagePreference('en'); }); expect(screen.getByLabelText('Step 3 of 8')).toBeOnTheScreen();
  expect(screen.getByRole('header', { name: 'How to Use EVORA' })).toBeOnTheScreen();
  await userEvent.press(screen.getAllByRole('button', { name: u.previous }).at(-1)!); expect(screen.getByLabelText('Step 2 of 8')).toBeOnTheScreen();
  await userEvent.press(screen.getByRole('button', { name: u.close })); expect(screen.queryByLabelText('Step 2 of 8')).toBeNull();
  expect(testSystem.session.epoch()).toBe(epoch); expect(useHouseholdStore.getState().activeId).toBe(household); expect(app.getPathname()).toBe('/more');
});
it('guide Android back callback closes only the guide', async () => {
  const app = await renderReadyRouter(appRoutes, { initialUrl: '/more' }); await userEvent.press(screen.getByRole('button', { name: u.guide }));
  let modal = screen.getByRole('header', { name: u.guide }).parent;
  while (modal && typeof modal.props.onRequestClose !== 'function') modal = modal.parent;
  expect(modal).not.toBeNull();
  await fireEvent(modal!, 'requestClose');
  expect(screen.queryByLabelText(u.step(1, 8))).toBeNull(); expect(app.getPathname()).toBe('/more');
});
it('language switch preserves a live task form draft, auth epoch, active household and network isolation', async () => {
  await renderReadyRouter(appRoutes, { initialUrl: `/task/edit?id=${taskId}` });
  await fireEvent.changeText(await screen.findByLabelText(resources.tr.tasks.name), 'Görevler');
  const epoch = testSystem.session.epoch(); const household = useHouseholdStore.getState().activeId; const count = requests.length;
  await act(async () => { await setLanguagePreference('en'); });
  expect(screen.getByLabelText('Task name')).toHaveDisplayValue('Görevler'); expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  expect(testSystem.session.epoch()).toBe(epoch); expect(useHouseholdStore.getState().activeId).toBe(household); expect(requests.length).toBe(count);
});
it('existing sign-in failure is translated after language change without resubmitting credentials', async () => {
  await anonymous(); const fixture = require('./auth-fixture') as typeof import('./auth-fixture'); fixture.behavior.loginStatus = 401;
  await renderReadyRouter(appRoutes, { initialUrl: '/sign-in' }); await fireEvent.changeText(screen.getByLabelText(copy.email), 'demo@example.test');
  await fireEvent.changeText(screen.getByLabelText(copy.password), 'only-test-1234'); await userEvent.press(screen.getByRole('button', { name: resources.tr.auth.login }));
  await screen.findByText(resources.tr.auth.incorrectCredentials); const count = requests.filter(r => r.endsWith('/login')).length;
  await act(async () => { await setLanguagePreference('en'); }); expect(screen.getByText('Incorrect email or password.')).toBeOnTheScreen();
  expect(requests.filter(r => r.endsWith('/login'))).toHaveLength(count);
});
it.each(['/today', '/shopping', '/tasks', '/household', '/settings', '/notifications'])('%s cannot show demo records or labels in a real account', async route => {
  useDemoStore.getState().setNotice('DEMO NOTICE MUST NOT LEAK'); useDemoStore.setState({ householdName: 'FAKE HOUSE', tasks: [{ ...useDemoStore.getState().tasks[0], title: 'FAKE TASK MUST NOT LEAK' }] });
  await renderReadyRouter(appRoutes, { initialUrl: route }); expect(screen.queryByText('DEMO NOTICE MUST NOT LEAK')).toBeNull();
  expect(screen.queryByText('FAKE HOUSE')).toBeNull(); expect(screen.queryByText('FAKE TASK MUST NOT LEAK')).toBeNull();
  expect(screen.queryByText(/DEMO/)).toBeNull();
});
it.each(['/today', '/shopping', '/tasks', '/household', '/settings', '/notifications', `/task/edit?id=${taskId}`])('English %s uses English navigation, controls and errors while preserving user-authored content', async route => {
  jest.mocked(SecureStore.getItemAsync).mockResolvedValue('en'); await setLanguagePreference('en'); tasks[0].title = 'Ayarlar';
  await renderReadyRouter(appRoutes, { initialUrl: route });
  if (['/today', '/shopping', '/tasks'].includes(route)) expect(screen.getByTestId('tab-more')).toHaveProp('accessibilityLabel', 'More');
  else if (route === '/settings') expect(screen.getByRole('header', { name: resources.en.common.profile })).toBeOnTheScreen();
  else expect(screen.getByRole('header', { name: route === '/household' ? resources.en.households.title : route === '/notifications' ? resources.en.common.notifications : resources.en.tasks.details })).toBeOnTheScreen();
  if (route === '/tasks' || route.startsWith('/task/edit')) expect(await screen.findByText('Ayarlar')).toBeOnTheScreen();
  if (route === '/settings') {
    for (const name of [u.guide, u.kvkk, u.privacy]) expect(screen.queryByRole('button', { name })).toBeNull();
  }
  if (route === '/notifications') expect(screen.getByText('Coming soon')).toBeOnTheScreen();
});
