import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { userEvent } from '@testing-library/react-native';
import { router } from 'expo-router';
import { appRoutes } from './router-fixture';
import { authenticated, behavior, testSystem } from './auth-fixture';
import { houseId, houses, memberships, secondUser, invitationTokenValue } from './household-fixture';
import { holdInvitation, invitationLink, redirectInvitationPath } from '../src/households/invitation';
import { householdCopy as c } from '../src/households/copy';
import { useHouseholdStore } from '../src/households/store';
import { householdApi, HouseholdError } from '../src/households/api';
import { invitationSnapshot, peekInvitation } from '../src/households/invitation';
import { useAuthStore } from '../src/auth/store';

afterEach(() => jest.restoreAllMocks());

it('REGRESSION: a second warm invitation reopens acceptance while the same invite route shows previous success', async () => {
  await authenticated(); holdInvitation(invitationTokenValue);
  await renderRouter(appRoutes, { initialUrl: '/invite' });
  await userEvent.press(await screen.findByRole('button', { name: c.accept }));
  expect(await screen.findByText(c.joined)).toBeOnTheScreen();
  await act(async () => { redirectInvitationPath(invitationLink('y'.repeat(86))); router.navigate('/invite'); });
  expect(await screen.findByRole('button', { name: c.accept })).toBeOnTheScreen();
  expect(screen.queryByText(c.joined)).toBeNull();
});
it('authenticated second user joins the same household and sees actual members with Member permissions', async () => {
  behavior.profile = secondUser;
  await testSystem.session.login({ email: secondUser.email, password: 'test-password-123' });
  holdInvitation(invitationTokenValue); const app = await renderRouter(appRoutes, { initialUrl: '/invite' });
  await userEvent.press(await screen.findByRole('button', { name: c.accept }));
  expect(await screen.findByText(c.joined)).toBeOnTheScreen();
  expect(useHouseholdStore.getState()).toMatchObject({ userId: secondUser.id, activeId: houseId });
  expect(memberships[houseId]).toHaveLength(2);
  await userEvent.press(screen.getByRole('button', { name: c.continue }));
  await waitFor(() => expect(app.getPathname()).toBe('/today'));
  await act(async () => router.navigate('/household'));
  expect(await screen.findByText(secondUser.displayName)).toBeOnTheScreen(); expect(screen.getByText('Test Kullanıcı')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: c.edit })).toBeNull(); expect(screen.getByRole('button', { name: c.leave })).toBeOnTheScreen();
  expect(houses[0].id).toBe(houseId);
});
it.each(['success', 'failure'] as const)('new invite survives the older pending acceptance %s without false success or stale error', async outcome => {
  await authenticated(); holdInvitation(invitationTokenValue);
  let resolve!: (value: typeof houses[0]) => void; let reject!: (error: HouseholdError) => void;
  const waiting = new Promise<typeof houses[0]>((yes, no) => { resolve = yes; reject = no; });
  jest.spyOn(householdApi, 'accept').mockImplementationOnce(() => waiting);
  await renderRouter(appRoutes, { initialUrl: '/invite' }); await userEvent.press(await screen.findByRole('button', { name: c.accept }));
  const next = 'y'.repeat(86);
  await act(async () => { redirectInvitationPath(invitationLink(next)); });
  await act(async () => { if (outcome === 'success') resolve(houses[0]); else reject(new HouseholdError(404)); });
  await waitFor(() => expect(screen.getByRole('button', { name: c.accept })).not.toHaveProp('accessibilityState', expect.objectContaining({ busy: true })));
  expect(peekInvitation()).toBe(next); expect(screen.queryByText(c.joined)).toBeNull(); expect(screen.queryByRole('alert')).toBeNull();
});
it('replacing an invalid invite clears old error and requires fresh explicit acceptance', async () => {
  await authenticated(); holdInvitation('z'.repeat(86)); await renderRouter(appRoutes, { initialUrl: '/invite' });
  await userEvent.press(await screen.findByRole('button', { name: c.accept })); expect(await screen.findByText(c.unavailable)).toBeOnTheScreen();
  await act(async () => { holdInvitation(invitationTokenValue); });
  await waitFor(() => expect(screen.queryByText(c.unavailable)).toBeNull());
  expect(screen.queryByText(c.joined)).toBeNull(); await userEvent.press(screen.getByRole('button', { name: c.accept }));
  expect(await screen.findByText(c.joined)).toBeOnTheScreen();
});
it('invitation subscribers expose only revision metadata and never persist a link', () => {
  holdInvitation(invitationTokenValue);
  expect(Object.keys(invitationSnapshot()).sort()).toEqual(['intent', 'revision']);
  expect(JSON.stringify(invitationSnapshot())).not.toContain(invitationTokenValue);
});
it('a removed active household falls back to another verified membership without ending auth', async () => {
  const { addHouse, makeHouse } = jest.requireActual('./household-fixture') as typeof import('./household-fixture');
  addHouse(makeHouse('22222222-2222-4222-8222-222222222222', 'Yedek hane'));
  await authenticated(); await renderRouter(appRoutes, { initialUrl: '/household' });
  expect(await screen.findByText('Sunucu açıklaması')).toBeOnTheScreen();
  memberships[houseId] = []; await userEvent.press(screen.getByRole('button', { name: c.refresh }));
  await waitFor(() => expect(useHouseholdStore.getState().activeId).toBe(houses[1].id));
  expect(useAuthStore.getState().status).toBe('authenticated');
});
