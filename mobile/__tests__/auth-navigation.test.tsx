import { renderReadyRouter as renderRouter } from './router-fixture';
import { getGreeting } from '../src/greeting/greeting';
import { testUser as greetingUser } from './auth-fixture';
import { screen, waitFor } from 'expo-router/testing-library';
import { fireEvent, userEvent } from '@testing-library/react-native';
import { router } from 'expo-router';
import { appRoutes } from './router-fixture';
import { authenticated, behavior, requests, testSystem } from './auth-fixture';
import { useAuthStore } from '../src/auth/store';
import { copy as c } from '../src/i18n';
import { authCopy as a } from '../src/auth/copy';

describe('Gerçek auth sınırı ve parola ekranları', () => {
  it('anonim korumalı deep link ana ekranı açamaz', async () => {
    const app = await renderRouter(appRoutes, { initialUrl: '/list/weekly' });
    expect(screen.queryByLabelText(c.product)).toBeNull(); expect(app.getPathname()).toBe('/sign-in');
  });
  it('restore bitmeden korumalı içerik göstermeyen yüklenme ekranını açar', async () => {
    useAuthStore.setState({ status: 'restoring', user: null }); await renderRouter(appRoutes, { initialUrl: '/today' });
    expect(screen.getByRole('progressbar', { name: a.restoring })).toBeOnTheScreen(); expect(screen.queryByText(getGreeting(new Date(), greetingUser.displayName))).toBeNull();
  });
  it('oturum açıkken giriş sayfası yerine ana ekranı açar', async () => {
    await authenticated(); const app = await renderRouter(appRoutes, { initialUrl: '/sign-in' });
    await waitFor(() => expect(app.getPathname()).toBe('/today')); expect(screen.queryByLabelText(c.password)).toBeNull();
  });
  it('çıkış korumalı geçmişi kaldırır ve yeniden deep link erişimini engeller', async () => {
    await authenticated(); const app = await renderRouter(appRoutes, { initialUrl: '/settings' });
    await userEvent.press(screen.getByRole('button', { name: a.logout })); await waitFor(() => expect(app.getPathname()).toBe('/sign-in'));
    expect(router.canGoBack()).toBe(false); expect(screen.queryByText(c.taskTitle)).toBeNull();
  });
  it.each([401, 429, 500])('giriş %i hatasında demo akışına geçmez', async status => {
    behavior.loginStatus = status; const app = await renderRouter(appRoutes, { initialUrl: '/sign-in' });
    await fireEvent.changeText(screen.getByLabelText(c.email), 'test@example.test'); await fireEvent.changeText(screen.getByLabelText(c.password), 'test-password-123');
    await userEvent.press(screen.getByRole('button', { name: a.login })); expect(await screen.findByRole('alert')).toBeOnTheScreen(); expect(app.getPathname()).toBe('/sign-in'); expect(useAuthStore.getState().user).toBeNull();
  });
  it('çevrimdışı girişte açıklayıcı ağ hatası ve temizlenmiş parola gösterir', async () => {
    behavior.offline = true; await renderRouter(appRoutes, { initialUrl: '/sign-in' }); await fireEvent.changeText(screen.getByLabelText(c.email), 'test@example.test'); await fireEvent.changeText(screen.getByLabelText(c.password), 'test-password-123');
    await userEvent.press(screen.getByRole('button', { name: a.login })); expect(await screen.findByText(/Sunucuya bağlanılamadı/)).toBeOnTheScreen(); expect(screen.getByLabelText(c.password)).toHaveProp('value', '');
  });
  it('forgot 503 yanıtını e-posta gönderildi olarak sunmaz', async () => {
    behavior.forgotStatus = 503; await renderRouter(appRoutes, { initialUrl: '/forgot-password' }); await fireEvent.changeText(screen.getByLabelText(c.email), 'test@example.test');
    await userEvent.press(screen.getByRole('button', { name: a.send })); expect(await screen.findByText(/E-posta gönderildiği doğrulanmadı/)).toBeOnTheScreen(); expect(screen.queryByText(a.forgotAccepted)).toBeNull();
  });
  it('forgot kabul yanıtı hesap varlığını veya teslimi doğrulamaz', async () => {
    await renderRouter(appRoutes, { initialUrl: '/forgot-password' }); await fireEvent.changeText(screen.getByLabelText(c.email), 'test@example.test'); await userEvent.press(screen.getByRole('button', { name: a.send })); expect(await screen.findByText(a.forgotAccepted)).toBeOnTheScreen();
  });
  it('reset doğrulaması zayıf şifreyi sunucuya göndermeden reddeder', async () => {
    await renderRouter(appRoutes, { initialUrl: '/reset-password' }); await fireEvent.changeText(screen.getByLabelText(a.resetToken), 'a'.repeat(86)); await fireEvent.changeText(screen.getByLabelText(c.password), 'weak'); await userEvent.press(screen.getByRole('button', { name: a.reset }));
    expect(await screen.findAllByText(a.passwordRule)).not.toHaveLength(0); expect(requests).not.toContain('/api/auth/reset-password');
  });
  it('reset başarılıysa kodu temizler ve yeni giriş ister', async () => {
    await renderRouter(appRoutes, { initialUrl: '/reset-password' }); await fireEvent.changeText(screen.getByLabelText(a.resetToken), 'a'.repeat(86)); await fireEvent.changeText(screen.getByLabelText(c.password), 'test-password-123'); await fireEvent.changeText(screen.getByLabelText(c.confirmPassword), 'test-password-123');
    await userEvent.press(screen.getByRole('button', { name: a.reset })); expect(await screen.findByText(a.resetDone)).toBeOnTheScreen(); expect(screen.getByLabelText(a.resetToken)).toHaveProp('value', ''); expect(useAuthStore.getState().status).toBe('anonymous');
  });
  it('profil sunucunun doğruladığı kullanıcıyı gösterir, demo avatarı kullanmaz', async () => {
    await authenticated(); await renderRouter(appRoutes, { initialUrl: '/settings' }); expect(screen.getByText('Test Kullanıcı')).toBeOnTheScreen(); expect(screen.getByText('demo@example.test')).toBeOnTheScreen();
  });
  it('depolama hatasında oturum açma formu yerine temizleme eylemi gösterir', async () => {
    useAuthStore.setState({ status: 'storage-error', user: null, message: 'Depolama hatası' }); await renderRouter(appRoutes, { initialUrl: '/sign-in' }); expect(screen.getByText('Depolama hatası')).toBeOnTheScreen();
    await userEvent.press(screen.getByRole('button', { name: c.retry })); await waitFor(() => expect(testSystem.session.snapshot().status).toBe('anonymous'));
  });
});
