import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { fireEvent, userEvent } from '@testing-library/react-native';
import { appRoutes } from './router-fixture';
import { router } from 'expo-router';
import { behavior, requests, testStorage, testSystem } from './auth-fixture';
import { useAuthStore } from '../src/auth/store';
import { AuthError } from '../src/auth/errors';
import { authCopy as a } from '../src/auth/copy';
import { copy as c } from '../src/i18n';
import { usePreferences } from '../src/state/preferences';

async function fillLogin() {
  await fireEvent.changeText(screen.getByLabelText(c.email), 'demo@example.test');
  await fireEvent.changeText(screen.getByLabelText(c.password), 'test-password-123');
}

it('REGRESSION: login401 sonrası yavaş SecureStore temizliği formu remount etmez ve hata girişte kalır', async () => {
  const app = await renderRouter(appRoutes, { initialUrl: '/sign-in' }); await fillLogin();
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const clearImpl = testStorage.clear;
  const cleanup = jest.spyOn(testStorage, 'clear').mockImplementationOnce(clearImpl).mockImplementationOnce(async () => { await pending; await clearImpl(); });
  behavior.loginStatus = 401;
  try {
    const press = userEvent.press(screen.getByRole('button', { name: a.login }));
    await waitFor(() => expect(cleanup).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText(c.email)).toBeOnTheScreen();
    await act(async () => { release(); await press; });
    expect(await screen.findByText('E-posta adresi veya şifre hatalı.')).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/sign-in'); expect(requests).not.toContain('/api/auth/refresh');
    expect(useAuthStore.getState().status).toBe('anonymous');
  } finally { release(); cleanup.mockRestore(); }
});

it('REGRESSION: kayıt201 yalnız başarı deneyimi gösterir; otomatik login göndermez', async () => {
  const app = await renderRouter(appRoutes, { initialUrl: '/sign-up' });
  await fireEvent.changeText(screen.getByLabelText(c.name), 'Test Kullanıcı'); await fillLogin();
  await fireEvent.changeText(screen.getByLabelText(c.confirmPassword), 'test-password-123');
  await userEvent.press(screen.getByRole('button', { name: a.register }));
  expect(await screen.findByText('Hesabın başarıyla oluşturuldu!')).toBeOnTheScreen();
  expect(requests).not.toContain('/api/auth/login'); expect(useAuthStore.getState().status).toBe('anonymous');
  expect(app.getPathname()).toBe('/sign-up');
});

it('başarı Giriş Yap butonu yalnız girişe geçer; parola otomatik doldurulmaz ve geri başarıya dönmez', async () => {
  const app = await renderRouter(appRoutes, { initialUrl: '/sign-up' });
  await fireEvent.changeText(screen.getByLabelText(c.name), 'Test Kullanıcı'); await fillLogin();
  await fireEvent.changeText(screen.getByLabelText(c.confirmPassword), 'test-password-123');
  await userEvent.press(screen.getByRole('button', { name: a.register }));
  await userEvent.press(await screen.findByRole('button', { name: a.registeredLogin }));
  expect(app.getPathname()).toBe('/sign-in'); expect(screen.getByLabelText(c.password)).toHaveProp('value', '');
  expect(screen.queryByText(a.registeredTitle)).toBeNull(); expect(router.canGoBack()).toBe(false);
});

it.each([400, 409, 429, 500])('kayıt%i başarısı taklit edilmez ve kayıt formunda kalır', async status => {
  behavior.registerStatus = status;
  const app = await renderRouter(appRoutes, { initialUrl: '/sign-up' });
  await fireEvent.changeText(screen.getByLabelText(c.name), 'Test Kullanıcı'); await fillLogin();
  await fireEvent.changeText(screen.getByLabelText(c.confirmPassword), 'test-password-123');
  await userEvent.press(screen.getByRole('button', { name: a.register }));
  expect(screen.queryByText(a.registeredTitle)).toBeNull(); expect(screen.getByLabelText(c.email)).toBeOnTheScreen();
  expect(app.getPathname()).toBe('/sign-up'); expect(requests).not.toContain('/api/auth/login');
});

it('kayıt timeout sonucu belirsizken başarı ekranı açılmaz', async () => {
  const app = await renderRouter(appRoutes, { initialUrl: '/sign-up' });
  await fireEvent.changeText(screen.getByLabelText(c.name), 'Test Kullanıcı'); await fillLogin();
  await fireEvent.changeText(screen.getByLabelText(c.confirmPassword), 'test-password-123'); behavior.timeout = true;
  await userEvent.press(screen.getByRole('button', { name: a.register }));
  expect(await screen.findByText(/zaman aşımına/)).toBeOnTheScreen(); expect(app.getPathname()).toBe('/sign-up'); expect(screen.queryByText(a.registeredTitle)).toBeNull();
});

it.each([['', a.passwordRule], ['short', a.passwordRule]])('boş/eksik parola %s Zod tarafından reddedilir; login gönderilmez', async (password, message) => {
  const app = await renderRouter(appRoutes, { initialUrl: '/sign-in' });
  await fireEvent.changeText(screen.getByLabelText(c.email), 'demo@example.test'); await fireEvent.changeText(screen.getByLabelText(c.password), password);
  await userEvent.press(screen.getByRole('button', { name: a.login }));
  expect(await screen.findByText(message)).toBeOnTheScreen(); expect(app.getPathname()).toBe('/sign-in'); expect(requests).not.toContain('/api/auth/login');
});

it.each([[401, a.incorrectCredentials], [403, a.forbidden], [429, a.loginRateLimit], [500, a.serverError], [503, a.serverError]])('login%i doğru mesajı gösterir; formda kalır ve refresh göndermez', async (status, message) => {
  behavior.loginStatus = Number(status); const app = await renderRouter(appRoutes, { initialUrl: '/sign-in' }); await fillLogin();
  await userEvent.press(screen.getByRole('button', { name: a.login }));
  expect(await screen.findByText(message)).toBeOnTheScreen(); expect(app.getPathname()).toBe('/sign-in');
  expect(screen.getByLabelText(c.email)).toHaveProp('value', 'demo@example.test'); expect(screen.getByLabelText(c.password)).toHaveProp('value', ''); expect(requests).not.toContain('/api/auth/refresh');
});

it('login400 güvenli alan inceleme hatalarını mevcut inputlarda gösterir', async () => {
  behavior.loginStatus = 400; const app = await renderRouter(appRoutes, { initialUrl: '/sign-in' }); await fillLogin();
  await userEvent.press(screen.getByRole('button', { name: a.login }));
  expect(await screen.findByText(a.reviewEmail)).toBeOnTheScreen(); expect(screen.getByText(a.reviewPassword)).toBeOnTheScreen(); expect(app.getPathname()).toBe('/sign-in');
});

it('login timeout formda kalır ve tekrar giriş mümkün olur', async () => {
  const app = await renderRouter(appRoutes, { initialUrl: '/sign-in' }); await fillLogin(); behavior.timeout = true;
  await userEvent.press(screen.getByRole('button', { name: a.login })); expect(await screen.findByText(/zaman aşımına/)).toBeOnTheScreen(); expect(app.getPathname()).toBe('/sign-in');
  behavior.timeout = false; await fireEvent.changeText(screen.getByLabelText(c.password), 'test-password-123');
  await userEvent.press(screen.getByRole('button', { name: a.login })); await waitFor(() => expect(app.getPathname()).toBe('/today'));
  expect(router.canGoBack()).toBe(false);
});

it('/me401 geçerli login sonrasında profil hatası olarak formda kalır; yanlış parola denmez', async () => {
  behavior.meStatus = 401; const app = await renderRouter(appRoutes, { initialUrl: '/sign-in' }); await fillLogin();
  await userEvent.press(screen.getByRole('button', { name: a.login }));
  expect(await screen.findByText(/profil doğrulanamadı/)).toBeOnTheScreen(); expect(screen.queryByText(a.incorrectCredentials)).toBeNull(); expect(app.getPathname()).toBe('/sign-in'); expect(useAuthStore.getState().user).toBeNull();
});

it('geciktirilmiş login200 → /me → SecureStore sırası tamamlanmadan rota açılmaz', async () => {
  const app = await renderRouter(appRoutes, { initialUrl: '/sign-in' }); await fillLogin();
  let releaseMe!: () => void; let releaseWrite!: () => void;
  const meGate = new Promise<void>(resolve => { releaseMe = resolve; }); const writeGate = new Promise<void>(resolve => { releaseWrite = resolve; });
  const meImpl = testSystem.api.me; const writeImpl = testStorage.write;
  const me = jest.spyOn(testSystem.api, 'me').mockImplementation(async token => { await meGate; return meImpl(token); });
  const write = jest.spyOn(testStorage, 'write').mockImplementation(async value => { await writeGate; await writeImpl(value); });
  try {
    const press = userEvent.press(screen.getByRole('button', { name: a.login }));
    await waitFor(() => expect(me).toHaveBeenCalledTimes(1)); expect(app.getPathname()).toBe('/sign-in'); expect(useAuthStore.getState().status).toBe('authenticating');
    await act(async () => { releaseMe(); }); await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
    expect(app.getPathname()).toBe('/sign-in'); expect(useAuthStore.getState().status).toBe('authenticating');
    await act(async () => { releaseWrite(); await press; }); await waitFor(() => expect(app.getPathname()).toBe('/today')); expect(useAuthStore.getState().status).toBe('authenticated');
    expect(screen.queryByText(c.welcomeTitle)).toBeNull(); expect(router.canGoBack()).toBe(false);
  } finally { releaseMe(); releaseWrite(); me.mockRestore(); write.mockRestore(); }
});

it('kayıtta hızlı çift submit tek register gönderir', async () => {
  await renderRouter(appRoutes, { initialUrl: '/sign-up' }); await fireEvent.changeText(screen.getByLabelText(c.name), 'Test Kullanıcı'); await fillLogin(); await fireEvent.changeText(screen.getByLabelText(c.confirmPassword), 'test-password-123');
  const button = screen.getByRole('button', { name: a.register });
  await act(async () => { await Promise.all([fireEvent.press(button), fireEvent.press(button)]); });
  expect(await screen.findByText(a.registeredTitle)).toBeOnTheScreen(); expect(requests.filter(path => path === '/api/auth/register')).toHaveLength(1);
});

it.each(['light', 'dark'] as const)('%s temada gerçek kayıt onayı erişilebilir başlık ve giriş butonu içerir', async theme => {
  usePreferences.setState({ theme });
  await renderRouter(appRoutes, { initialUrl: '/sign-up' }); await fireEvent.changeText(screen.getByLabelText(c.name), 'Test Kullanıcı'); await fillLogin(); await fireEvent.changeText(screen.getByLabelText(c.confirmPassword), 'test-password-123');
  await userEvent.press(screen.getByRole('button', { name: a.register }));
  expect(await screen.findByRole('header', { name: a.registeredTitle })).toBeOnTheScreen(); expect(screen.getByRole('button', { name: a.registeredLogin })).toBeOnTheScreen();
});

it('beklenmeyen register200 gövdesi gerçek201 başarısı gibi gösterilmez', async () => {
  behavior.registerStatus = 200;
  await renderRouter(appRoutes, { initialUrl: '/sign-up' }); await fireEvent.changeText(screen.getByLabelText(c.name), 'Test Kullanıcı'); await fillLogin(); await fireEvent.changeText(screen.getByLabelText(c.confirmPassword), 'test-password-123');
  await userEvent.press(screen.getByRole('button', { name: a.register }));
  expect(await screen.findByText(/Kayıt yanıtı doğrulanamadı/)).toBeOnTheScreen(); expect(screen.queryByText(a.registeredTitle)).toBeNull();
});

it('geçerli login sonrası SecureStore yazma hatası girişte açıklanır; karşılama/ana ekrana atmaz', async () => {
  const app = await renderRouter(appRoutes, { initialUrl: '/sign-in' }); await fillLogin();
  const write = jest.spyOn(testStorage, 'write').mockRejectedValue(new Error('Device storage unavailable'));
  try {
    await userEvent.press(screen.getByRole('button', { name: a.login }));
    expect(await screen.findByText(/güvenli depolamaya kaydedilemedi/)).toBeOnTheScreen(); expect(app.getPathname()).toBe('/sign-in'); expect(useAuthStore.getState().user).toBeNull();
  } finally { write.mockRestore(); }
});
