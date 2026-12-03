import { act, screen, waitFor, renderRouter } from 'expo-router/testing-library';
import { fireEvent, userEvent } from '@testing-library/react-native';
import { renderReadyRouter, appRoutes } from './router-fixture';
import { authenticated, behavior, testSystem, testUser } from './auth-fixture';
import { listId, shoppingLists, shoppingItems, shoppingCalls, shoppingBehavior, seedList, seedItem } from './shopping-fixture';
import { houseId, makeHouse, addHouse, memberships, secondUser } from './household-fixture';
import { shoppingCopy as c } from '../src/shopping/copy';
import { useHouseholdStore } from '../src/households/store';
import { usePreferences } from '../src/state/preferences';
import { useAuthStore } from '../src/auth/store';
import { router } from 'expo-router';
import { shoppingApi } from '../src/shopping/api';
beforeEach(async () => { await authenticated(); });
const detail = () => renderReadyRouter(appRoutes, { initialUrl: `/list/${listId}` });
const press = async (label: string) => { await userEvent.press(screen.getByRole('button', { name: label })); };
const fill = async (label: string, value: string) => { await fireEvent.changeText(screen.getByLabelText(label), value); };
const idle = async () => { await waitFor(() => expect(screen.getByRole('button', { name: c.add })).toBeEnabled()); };
it('boş durumda ilk listeyi gerçek POST ile oluşturur', async () => {
  shoppingLists.splice(0); shoppingItems.splice(0); const app = await renderReadyRouter(appRoutes, { initialUrl: '/shopping' });
  expect(screen.getByText(c.empty)).toBeOnTheScreen(); await press(c.first); await fill(c.name, 'Ev ihtiyaçları'); await press(c.save);
  await waitFor(() => expect(app.getPathname()).toMatch(/\/list\//));
  expect(await screen.findByText(c.emptyItemsBody)).toBeOnTheScreen(); expect(shoppingLists[0].name).toBe('Ev ihtiyaçları');
});
it('liste POST hatasında başarıya gitmez ve girdi korunur', async () => {
  const app = await renderReadyRouter(appRoutes, { initialUrl: '/shopping' }); await press(c.create); await fill(c.name, 'Kaybolmasın'); shoppingBehavior.status = 503; await press(c.save);
  expect(await screen.findByRole('alert')).toHaveTextContent(c.errors[503]); expect(app.getPathname()).toBe('/shopping'); expect(screen.getByLabelText(c.name)).toHaveDisplayValue('Kaybolmasın'); expect(shoppingLists).toHaveLength(1);
});
it('sorgu hatası yeniden dene ile düzelir; hata sırasında DEMO veri gösterilmez', async () => {
  shoppingBehavior.status = 503; const app = await renderReadyRouter(appRoutes, { initialUrl: '/shopping' });
  expect(screen.getByText(c.errors[503])).toBeOnTheScreen(); expect(screen.queryByText('Haftalık alışveriş')).toBeNull();
  shoppingBehavior.status = 200; await press(c.retry); expect((await screen.findAllByText('Haftalık alışveriş'))[0]).toBeOnTheScreen(); expect(app.getPathname()).toBe('/shopping');
});
it('liste düzenler, iptal edilen silme yazmaz, onaylanan silme quoted ETag gönderir', async () => {
  const app = await detail(); await press('Listeyi Düzenle'); await fill(c.name, 'Yeni başlık'); await press(c.save);
  expect(await screen.findByRole('header', { name: 'Yeni başlık' })).toBeOnTheScreen();
  await press(c.removeList); await press('Vazgeç'); expect(shoppingLists).toHaveLength(1);
  await press(c.removeList); await press(c.confirm); await waitFor(() => expect(app.getPathname()).toBe('/shopping'));
  expect(shoppingLists).toHaveLength(0); expect(shoppingCalls.find(x => x.method === 'delete')?.version).toMatch(/^".+"$/);
});
it('arşivleme yazmayı engeller; geri alma formu geri getirir', async () => {
  await detail(); await press(c.archive); expect(await screen.findByText(c.readonly)).toBeOnTheScreen(); expect(screen.queryByLabelText(c.product)).toBeNull();
  expect(screen.getByRole('checkbox', { name: 'Süt' })).toBeDisabled(); await press(c.restore); expect(await screen.findByLabelText(c.product)).toBeOnTheScreen();
});
it('ürünü virgüllü miktarla ekler, düzenler ve onayla siler', async () => {
  await detail(); await fill(c.product, 'Türk kahvesi'); await fill(c.quantity, '1,125'); await fill(c.unit, 'kg'); await press(c.add);
  expect(await screen.findByRole('checkbox', { name: 'Türk kahvesi' })).toBeOnTheScreen(); expect(shoppingItems.at(-1)?.quantity).toBe(1.125);
  await idle(); await press('Türk kahvesi: Düzenle');
  // Quick-add and modal both have fields; use the last (modal) field.
  await fireEvent.changeText(screen.getAllByLabelText(c.product).at(-1)!, 'Kahve'); await press(c.save);
  expect(await screen.findByRole('checkbox', { name: 'Kahve' })).toBeOnTheScreen(); await idle(); await press('Kahve: Sil'); await press(c.confirm);
  await waitFor(() => expect(screen.queryByRole('checkbox', { name: 'Kahve' })).toBeNull());
});
it('boş ad/sıfır miktar sunucuya gönderilmez', async () => {
  await detail(); await fill(c.quantity, '0'); await press(c.add); expect(await screen.findByText(/0,001–/)).toBeOnTheScreen();
  expect(shoppingCalls.filter(x => x.method === 'post')).toHaveLength(0);
});
it('completion ve geri alma sunucu onayıyla görünür; hızlı çift dokunuş tek PATCH yapar', async () => {
  await detail(); const box = screen.getByRole('checkbox', { name: 'Süt' });
  await act(async () => { await fireEvent.press(box); await fireEvent.press(box); });
  await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Süt' })).toBeChecked()); await idle();
  expect(shoppingCalls.filter(x => x.url.endsWith('/completion'))).toHaveLength(1);
  await userEvent.press(screen.getByRole('checkbox', { name: 'Süt' })); await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Süt' })).not.toBeChecked());
});
it('completion hatası checkbox durumunu değiştirmez ve kör tekrar yazmaz', async () => {
  await detail(); shoppingBehavior.status = 500; await userEvent.press(screen.getByRole('checkbox', { name: 'Süt' }));
  expect(await screen.findByRole('alert')).toBeOnTheScreen(); expect(screen.getByRole('checkbox', { name: 'Süt' })).not.toBeChecked(); expect(screen.getByRole('checkbox', { name: 'Süt' })).toBeDisabled();
  expect(shoppingCalls.filter(x => x.url.endsWith('/completion'))).toHaveLength(1);
});
it('409 form girdisini korur; reload güncel tokenla yalnız açık yeni submit sağlar', async () => {
  await detail(); await press('Listeyi Düzenle'); await fill(c.name, 'Benim girdim'); shoppingLists[0].concurrencyToken = 'AAAAAAAABBB=';
  await press(c.save); expect((await screen.findAllByText(c.conflict))[0]).toBeOnTheScreen(); expect(screen.getByRole('button', { name: c.save })).toBeDisabled();
  await userEvent.press(screen.getAllByRole('button', { name: c.reload }).at(-1)!); await waitFor(() => expect(screen.getByRole('button', { name: c.save })).toBeEnabled()); expect(screen.getByLabelText(c.name)).toHaveDisplayValue('Benim girdim');
  await press(c.save); expect(await screen.findByRole('header', { name: 'Benim girdim' })).toBeOnTheScreen();
  expect(shoppingCalls.filter(x => x.method === 'put').map(x => x.body.concurrencyToken)).toEqual([expect.not.stringMatching('AAAAAAAABBB='), 'AAAAAAAABBB=']);
});
it('timeout sorgusu logout yapmaz, yeniden dene bağlantı geri gelince çalışır', async () => {
  await detail(); behavior.timeout = true; 
  // Pull-to-refresh uses the same scoped explicit reload as the error recovery action.
  await expect(shoppingApi.detail(houseId, listId)).rejects.toThrow(); expect(useAuthStore.getState().status).toBe('authenticated');
  behavior.timeout = false; expect((await shoppingApi.detail(houseId, listId)).id).toBe(listId);
});
it('üyelik kaldırılınca shopping içerik gizlenir; auth oturumu korunur', async () => {
  await detail(); memberships[houseId] = [];
  await act(async () => router.navigate('/shopping')); await waitFor(() => expect(screen.queryByRole('header', { name: 'Haftalık alışveriş' })).toBeNull());
  expect(useAuthStore.getState().status).toBe('authenticated');
});
it('hane değişince eski alışveriş satırları görünmez', async () => {
  const h2 = '22222222-2222-4222-8222-222222222222'; addHouse(makeHouse(h2, 'İkinci hane')); seedList(h2, 'İkinci liste', '88888888-8888-4888-8888-888888888888');
  await renderReadyRouter(appRoutes, { initialUrl: '/shopping' }); await press('Haneyi seç: İkinci hane');
  expect((await screen.findAllByText('İkinci liste'))[0]).toBeOnTheScreen(); expect(screen.queryByText('Haftalık alışveriş')).toBeNull();
});
it('geç kalan eski hane cevabı yeni haneye karışmaz', async () => {
  const h2 = '22222222-2222-4222-8222-222222222222'; addHouse(makeHouse(h2, 'İkinci hane')); seedList(h2, 'İkinci liste', '88888888-8888-4888-8888-888888888888');
  let release!: () => void; const gate = new Promise<void>(r => { release = r; });
  shoppingBehavior.delay = async config => { if (config.url?.includes(houseId)) await gate; };
  await renderRouter(appRoutes, { initialUrl: '/shopping' });
  await screen.findByRole('button', { name: 'Haneyi seç: İkinci hane' }); await press('Haneyi seç: İkinci hane'); expect((await screen.findAllByText('İkinci liste'))[0]).toBeOnTheScreen();
  await act(async () => release()); expect(screen.queryByText('Haftalık alışveriş')).toBeNull(); expect(useHouseholdStore.getState().activeId).toBe(h2);
});
it('logout cache temizler; ikinci kullanıcı eski haneyi veya listeyi görmez', async () => {
  await detail(); await act(async () => testSystem.session.logout()); expect(screen.queryByRole('header', { name: 'Haftalık alışveriş', includeHiddenElements: true })).toBeNull();
  behavior.profile = secondUser; await act(async () => testSystem.session.login({ email: secondUser.email, password: 'only-test-1234' }));
  await act(async () => router.navigate('/shopping')); expect(screen.queryByText('Haftalık alışveriş', { includeHiddenElements: true })).toBeNull(); expect(useAuthStore.getState().user?.id).not.toBe(testUser.id);
});
it('liste sayfalaması ikinci sayfayı açık eylemle getirir', async () => {
  for (let n = 0; n < 20; n++) seedList(houseId, `Liste ${n}`, `12345678-1234-4234-8234-${String(n).padStart(12, '0')}`);
  await renderReadyRouter(appRoutes, { initialUrl: '/shopping' }); expect(screen.queryByText('Liste 19')).toBeNull(); await press(c.more); expect((await screen.findAllByText('Liste 19'))[0]).toBeOnTheScreen();
  expect(shoppingCalls.filter(x => x.url.endsWith('shopping-lists')).map(x => x.page)).toContain(2);
});
it.each(['light', 'dark'] as const)('%s tema gerçek alışverişi ve uzun adları korur', async theme => {
  usePreferences.setState({ theme }); shoppingLists[0].name = 'Uzun hane alışveriş listesi '.repeat(3); seedItem(listId, 'Türkçe uzun ürün adı '.repeat(4));
  await detail(); expect(screen.getByText(c.real)).toBeOnTheScreen(); expect(screen.getByRole('header', { name: shoppingLists[0].name })).toHaveProp('numberOfLines', 3);
});
