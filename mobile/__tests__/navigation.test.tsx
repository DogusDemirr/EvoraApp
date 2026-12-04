import { renderReadyRouter as renderRouter } from './router-fixture';
import { getGreeting } from '../src/greeting/greeting';
import { testUser as greetingUser } from './auth-fixture';
import { authenticated, anonymous } from './auth-fixture';
import { act, screen, waitFor } from 'expo-router/testing-library';
import { fireEvent, userEvent } from '@testing-library/react-native';
import { appRoutes } from './router-fixture';
import { router } from 'expo-router';
import { useDemoStore } from '../src/demo/store';
import { usePreferences } from '../src/state/preferences';
import { copy as c } from '../src/i18n';
import { authCopy as a } from '../src/auth/copy';
import { householdCopy as h } from '../src/households/copy';
import { shoppingCopy as shopping } from '../src/shopping/copy';
import { shoppingLists, listId } from './shopping-fixture';
import { invitationTokenValue } from './household-fixture';
import { taskCopy as task } from '../src/tasks/copy';
import { tasks, taskId } from './task-fixture';
import { chooseNative } from './native-picker-fixture';
import { uxCopy } from '../src/i18n/runtime';

beforeEach(async () => {
  await authenticated();
  await act(async () => { useDemoStore.getState().reset(); useDemoStore.getState().setNotice(null); usePreferences.setState({ theme: 'light' }); });
});

describe('Gerçek Expo Router demo akışları', () => {
  it('karşılamadan davetsiz tek kişilik haneye ve beş ana sekmeye geçer', async () => {
    await anonymous();
    const app = await renderRouter(appRoutes, { initialUrl: '/' });
    await userEvent.press(screen.getByRole('button', { name: c.start }));
    await fireEvent.changeText(screen.getByLabelText(c.name), 'Test Kullanıcı');
    await fireEvent.changeText(screen.getByLabelText(c.email), 'demo@example.test');
    await fireEvent.changeText(screen.getByLabelText(c.password), 'only-demo-123');
    await fireEvent.changeText(screen.getByLabelText(c.confirmPassword), 'only-demo-123');
    await userEvent.press(screen.getByRole('button', { name: c.start }));
    expect(await screen.findByText(a.registeredTitle)).toBeOnTheScreen();
    await userEvent.press(screen.getByRole('button', { name: a.registeredLogin }));
    await fireEvent.changeText(screen.getByLabelText(c.email), 'demo@example.test');
    await fireEvent.changeText(screen.getByLabelText(c.password), 'only-demo-123');
    await userEvent.press(screen.getByRole('button', { name: a.login }));
    await waitFor(() => expect(app.getPathname()).toBe('/today'));
    await userEvent.press(screen.getByTestId('tab-more'));
    await userEvent.press(screen.getByRole('button', { name: c.household }));
    await userEvent.press(await screen.findByRole('button', { name: h.create + ' / ' + h.join }));
    await fireEvent.changeText(screen.getByLabelText(c.householdName), 'Sakin ev');
    await userEvent.press(screen.getAllByRole('button', { name: h.create }).at(-1)!);
    await userEvent.press(await screen.findByRole('button', { name: h.continue }));
    await waitFor(() => expect(app.getPathname()).toBe('/today'));
    expect(useDemoStore.getState().members).toHaveLength(3); // DEMO members are independent of the real solo household.
    for (const [tab, route] of [['shopping', '/shopping'], ['tasks', '/tasks'], ['finance', '/finance'], ['more', '/more'], ['today', '/today']]) {
      await userEvent.press(screen.getByTestId(`tab-${tab}`));
      await waitFor(() => expect(app.getPathname()).toBe(route));
    }
  });
  it('ürünü iki etkileşimle ekler, durumunu değiştirir ve liste silmeyi onaylatır', async () => {
    const app = await renderRouter(appRoutes, { initialUrl: '/list/77777777-7777-4777-8777-777777777777' });
    await fireEvent.changeText(screen.getByLabelText(shopping.product), 'Demo çilek');
    await userEvent.press(screen.getByRole('button', { name: c.add }));
    await userEvent.press(screen.getByRole('checkbox', { name: 'Demo çilek' }));
    expect(screen.getByRole('checkbox', { name: 'Demo çilek' })).toBeChecked();
    await userEvent.press(screen.getByRole('button', { name: shopping.removeList }));
    await userEvent.press(screen.getByRole('button', { name: c.cancel }));
    expect(shoppingLists.some(list => list.id === listId)).toBe(true);
    await userEvent.press(screen.getByRole('button', { name: shopping.removeList }));
    await userEvent.press(screen.getByRole('button', { name: shopping.confirm }));
    await waitFor(() => expect(app.getPathname()).toBe('/shopping'));
    expect(shoppingLists.some(list => list.id === listId)).toBe(false);
  });
  it('görev formu boş başlığı reddeder, native takvim/saat ile gerçek API fixture kaydı ekler', async () => {
    const app = await renderRouter(appRoutes, { initialUrl: '/task/edit' });
    await userEvent.press(await screen.findByRole('button', { name: task.save }));
    expect(await screen.findByText(task.titleError)).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText(task.name), 'Rafı düzenle');
    await chooseNative('date', new Date(2026, 10, 19, 12));
    await chooseNative('time', new Date(2020, 0, 15, 9));
    await userEvent.press(screen.getByRole('radio', { name: 'Test Kullanıcı' }));
    await userEvent.press(screen.getByRole('button', { name: task.save }));
    await screen.findByText(task.saved); await userEvent.press(screen.getByRole('button', { name: task.returnTasks }));
    await waitFor(() => expect(app.getPathname()).toBe('/tasks'));
    expect(tasks.at(-1)).toMatchObject({ title: 'Rafı düzenle', assignedToUserId: greetingUser.id });
    expect(useDemoStore.getState().tasks.some(t => t.title === 'Rafı düzenle')).toBe(false);
  });
  it('bildirimler Yakında görünür ve çalışır gibi sunulan anahtar bulunmaz', async () => {
    await renderRouter(appRoutes, { initialUrl: '/notifications' });
    expect(screen.getByText(uxCopy.comingSoon)).toBeOnTheScreen(); expect(screen.queryAllByRole('switch')).toHaveLength(0);
    expect(useDemoStore.getState().notificationPreferences.tasks).toBe(false);
    expect(screen.getByText(uxCopy.notificationsSoon)).toBeOnTheScreen();
  });
  it('eksik liste yönlendiren hata durumunu gösterir', async () => {
    const app = await renderRouter(appRoutes, { initialUrl: '/list/missing-demo-id' });
    expect(screen.getByText(shopping.errorTitle)).toBeOnTheScreen();
    await userEvent.press(screen.getByRole('button', { name: 'Listelere Dön' }));
    await waitFor(() => expect(app.getPathname()).toBe('/shopping'));
  });
  it('boş görev görünümünden oluşturma ekranına yönlendirir', async () => {
    tasks.splice(0);
    const app = await renderRouter(appRoutes, { initialUrl: '/tasks' });
    expect(await screen.findByText(task.empty)).toBeOnTheScreen();
    await userEvent.press(screen.getAllByRole('button', { name: task.create })[1]);
    await waitFor(() => expect(app.getPathname()).toBe('/task/edit'));
  });
  it('giriş doğrulaması test sunucusu /me doğrulamasından sonra ana ekrana gider', async () => {
    await anonymous();
    const app = await renderRouter(appRoutes, { initialUrl: '/sign-in' });
    await userEvent.press(screen.getByRole('button', { name: c.checkDemoForm }));
    expect(await screen.findByText(c.validEmail)).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText(c.email), 'demo@example.test');
    await fireEvent.changeText(screen.getByLabelText(c.password), 'only-demo-123');
    await userEvent.press(screen.getByRole('button', { name: c.checkDemoForm }));
    await waitFor(() => expect(app.getPathname()).toBe('/today'));
    expect(screen.getByText(getGreeting(new Date(), greetingUser.displayName))).toBeOnTheScreen();
  });
  it('gerçek davet formu geçersiz kodu reddeder ve API kabulünden sonra haneyi açar', async () => {
    const app = await renderRouter(appRoutes, { initialUrl: '/household-setup' });
    await userEvent.press(screen.getByRole('button', { name: h.join }));
    await fireEvent.changeText(screen.getByLabelText(h.token), 'YANLIS');
    await userEvent.press(screen.getByRole('button', { name: h.accept }));
    expect(screen.getByText(h.invalid)).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText(h.token), invitationTokenValue);
    await userEvent.press(screen.getByRole('button', { name: h.accept }));
    await userEvent.press(await screen.findByRole('button', { name: h.continue }));
    await waitFor(() => expect(app.getPathname()).toBe('/today'));
    expect(useDemoStore.getState().members).toHaveLength(3);
  });
  it('yeni liste boş durumla açılır ve ilk ürün eklenebilir', async () => {
    const app = await renderRouter(appRoutes, { initialUrl: '/shopping' });
    await userEvent.press(screen.getByRole('button', { name: shopping.create }));
    await fireEvent.changeText(screen.getByLabelText(shopping.name), 'Demo piknik');
    await userEvent.press(screen.getByRole('button', { name: shopping.save }));
    await waitFor(() => expect(app.getPathname()).toContain('/list/99999999-'));
    await screen.findByText(shopping.emptyItemsBody);
    expect(screen.getByText(shopping.emptyItemsBody)).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText(shopping.product), 'Demo elma');
    await userEvent.press(screen.getByRole('button', { name: c.add }));
    expect(await screen.findByRole('checkbox', { name: 'Demo elma' })).toBeOnTheScreen();
    expect(screen.queryByText(shopping.emptyItemsBody)).toBeNull();
  });
  it('görev düzenlemesi yeni kayıt üretmez; silme iptal ve onay adımlarını izler', async () => {
    const app = await renderRouter(appRoutes, { initialUrl: `/task/edit?id=${taskId}` });
    await fireEvent.changeText(await screen.findByLabelText(task.name), 'Yeni başlık');
    await userEvent.press(screen.getByRole('button', { name: task.remove }));
    await userEvent.press(screen.getByRole('button', { name: c.cancel }));
    expect(tasks).toHaveLength(1);
    await userEvent.press(screen.getByRole('button', { name: task.save }));
    await screen.findByText(task.saved); expect(tasks).toHaveLength(1);
    expect(tasks.find(t => t.id === taskId)?.title).toBe('Yeni başlık');
    await userEvent.press(screen.getByRole('button', { name: task.remove }));
    await userEvent.press(screen.getByRole('button', { name: task.confirm }));
    await screen.findByText(task.removed); await userEvent.press(screen.getByRole('button', { name: task.returnTasks }));
    await waitFor(() => expect(app.getPathname()).toBe('/tasks')); expect(tasks).toHaveLength(0);
  });
  it('kayıt formu şifre tekrarı uyuşmazlığını bildirir', async () => {
    await anonymous();
    await renderRouter(appRoutes, { initialUrl: '/sign-up' });
    await fireEvent.changeText(screen.getByLabelText(c.name), 'Demo');
    await fireEvent.changeText(screen.getByLabelText(c.email), 'demo@example.test');
    await fireEvent.changeText(screen.getByLabelText(c.password), 'only-demo-123');
    await fireEvent.changeText(screen.getByLabelText(c.confirmPassword), 'only-demo-456');
    await userEvent.press(screen.getByRole('button', { name: c.start }));
    expect(await screen.findByText(c.passwordMatch)).toBeOnTheScreen();
  });
  it('ayarlar koyu tema, Diğer isteğe bağlı rehber sunar; demo sıfırlama gerçek akışa karışmaz', async () => {
    await act(async () => useDemoStore.getState().addList('Demo geçici liste'));
    await renderRouter(appRoutes, { initialUrl: '/settings' });
    await userEvent.press(screen.getByRole('radio', { name: c.darkTheme }));
    expect(usePreferences.getState().theme).toBe('dark');
    expect(screen.queryByText(c.resetDemo)).toBeNull(); expect(screen.queryByText('Demo geçici liste')).toBeNull();
    await act(async () => router.navigate('/more'));
    await userEvent.press(screen.getByRole('button', { name: uxCopy.guide }));
    expect(screen.getByLabelText(uxCopy.step(1, 8))).toBeOnTheScreen();
    await userEvent.press(screen.getByRole('button', { name: uxCopy.close }));
    expect(screen.queryByLabelText(uxCopy.step(1, 8))).toBeNull();
  });
});
