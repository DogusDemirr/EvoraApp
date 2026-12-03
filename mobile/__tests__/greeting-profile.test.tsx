import { renderReadyRouter as renderRouter } from './router-fixture';
import { act, screen, waitFor } from 'expo-router/testing-library';
import { fireEvent, userEvent } from '@testing-library/react-native';
import { router } from 'expo-router';
import { appRoutes } from './router-fixture';
import { authenticated, testSystem, testUser } from './auth-fixture';
import { copy as c } from '../src/i18n';
import { authCopy as a } from '../src/auth/copy';
import { getGreeting } from '../src/greeting/greeting';
import { useAuthStore } from '../src/auth/store';
import { usePreferences } from '../src/state/preferences';
import { AuthSession } from '../src/auth/session';
import { behavior } from './auth-fixture';
import { houseId, memberships } from './household-fixture';

afterEach(() => { jest.restoreAllMocks(); });
async function fillLogin(email = testUser.email) {
  await fireEvent.changeText(screen.getByLabelText(c.email), email);
  await fireEvent.changeText(screen.getByLabelText(c.password), 'test-password-123');
  await userEvent.press(screen.getByRole('button', { name: a.login }));
}
it('login sonrası /me displayName başlığa ve gerçek avatara yansır', async () => {
  jest.spyOn(testSystem.api, 'me').mockResolvedValue({ ...testUser, displayName: '  Doğuş   Yılmaz ' });
  const app = await renderRouter(appRoutes, { initialUrl: '/sign-in' }); await fillLogin();
  await waitFor(() => expect(app.getPathname()).toBe('/today'));
  const expected = getGreeting(new Date(), 'Doğuş');
  expect(screen.getByRole('header', { name: expected })).toHaveProp('accessibilityLabel', expected);
  expect(screen.getByLabelText('Doğuş')).toBeOnTheScreen();
  expect(screen.queryByRole('header', { name: /Defne/ })).toBeNull();
});
it('logout eski adı gizli ekranlarda da temizler; ikinci hesap kendi adını gösterir', async () => {
  const me = jest.spyOn(testSystem.api, 'me').mockResolvedValue({ ...testUser, displayName: 'Doğuş Yılmaz' });
  await authenticated(); const app = await renderRouter(appRoutes, { initialUrl: '/today' });
  const oldGreeting = getGreeting(new Date(), 'Doğuş'); expect(screen.getByRole('header', { name: oldGreeting })).toBeOnTheScreen();
  await act(async () => router.navigate('/settings'));
  await userEvent.press(screen.getByRole('button', { name: a.logout })); await waitFor(() => expect(app.getPathname()).toBe('/sign-in'));
  expect(screen.queryByRole('header', { name: oldGreeting, includeHiddenElements: true })).toBeNull();
  const other = { id: '06cf677e-a356-4d3e-b3e4-60510a8127b1', email: 'second@example.test', displayName: 'İpek Şen' };
  behavior.profile = other;
  memberships[houseId].push({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', userId: other.id, displayName: other.displayName, role: 'Member', joinedAtUtc: '2026-11-27T10:00:00Z' });
  const actualLogin = testSystem.api.login;
  jest.spyOn(testSystem.api, 'login').mockImplementation(async value => ({ ...await actualLogin(value), user: other }));
  me.mockResolvedValue(other); await fillLogin(other.email);
  await waitFor(() => expect(app.getPathname()).toBe('/today'));
  expect(screen.getByRole('header', { name: getGreeting(new Date(), 'İpek') })).toBeOnTheScreen();
  expect(screen.queryByRole('header', { name: oldGreeting, includeHiddenElements: true })).toBeNull();
});
it('session restore bitmeden isim göstermez; /me sonrası restore edilen profil görünür', async () => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const profile = { ...testUser, displayName: 'Çağrı Ak' };
  jest.spyOn(testSystem.api, 'me').mockImplementation(async () => { await gate; return profile; });
  const fresh = new AuthSession(testSystem.api, { async read() { return { version: 1, apiOrigin: testSystem.api.origin(), refreshToken: 'a'.repeat(86) }; }, async write() {}, async clear() {} }, value => useAuthStore.setState(value));
  useAuthStore.setState(fresh.snapshot());
  const restore = jest.spyOn(testSystem.session, 'restore').mockImplementation(() => fresh.restore());
  jest.spyOn(testSystem.session, 'token').mockImplementation(() => fresh.token());
  jest.spyOn(testSystem.session, 'epoch').mockImplementation(() => fresh.epoch());
  try {
    const app = await renderRouter(appRoutes, { initialUrl: '/today' });
    expect(screen.getByRole('progressbar', { name: a.restoring })).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: /Çağrı|Defne/ })).toBeNull();
    await act(async () => { release(); await fresh.restore(); });
    await waitFor(() => expect(app.getPathname()).toBe('/today'));
    expect(await screen.findByRole('header', { name: getGreeting(new Date(), profile.displayName) })).toBeOnTheScreen();
  } finally { release(); restore.mockRestore(); await act(async () => fresh.logout()); }
});
it('boş görünen ad için e-posta veya sahte isim kullanmaz', async () => {
  await authenticated(); useAuthStore.setState({ user: { ...testUser, displayName: ' \t ' } });
  await renderRouter(appRoutes, { initialUrl: '/today' });
  expect(screen.getByRole('header', { name: 'Merhaba!' })).toBeOnTheScreen();
  expect(screen.queryByRole('header', { name: /Defne|Kullanıcı|@/ })).toBeNull();
});
it.each(['light', 'dark'] as const)('%s tema uzun adı iki satırla sınırlar, tam karşılama erişilebilir kalır', async theme => {
  usePreferences.setState({ theme });
  const name = 'Ö'.repeat(100);
  jest.spyOn(testSystem.api, 'me').mockResolvedValue({ ...testUser, displayName: name }); await authenticated();
  await renderRouter(appRoutes, { initialUrl: '/today' });
  const text = getGreeting(new Date(), name); const heading = screen.getByRole('header', { name: text });
  expect(heading).toHaveProp('numberOfLines', 2); expect(heading).toHaveProp('ellipsizeMode', 'tail'); expect(heading).toHaveProp('accessibilityLabel', text);
  expect(heading.props.allowFontScaling).not.toBe(false);
});
