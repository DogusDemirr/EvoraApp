import { act, screen, waitFor } from 'expo-router/testing-library';
import { fireEvent, userEvent } from '@testing-library/react-native';
import { router } from 'expo-router';
import { renderReadyRouter, appRoutes } from './router-fixture';
import { authenticated, testSystem } from './auth-fixture';
import { listId, seedItem, shoppingItems, shoppingLists, shoppingCalls, shoppingBehavior } from './shopping-fixture';
import { shoppingCopy as c } from '../src/shopping/copy';
import { useAuthStore } from '../src/auth/store';
import { AppState } from 'react-native';
const originalAppState = AppState.currentState;
const press = async (label: string) => { await userEvent.press(screen.getByRole('button', { name: label })); };
beforeEach(async () => { AppState.currentState = 'active'; await authenticated(); });
afterEach(() => { AppState.currentState = originalAppState; jest.restoreAllMocks(); });
const tick = async () => { await act(async () => { await jest.advanceTimersByTimeAsync(10_001); }); };
it('diğer kullanıcı eklediğinde açık detayda polling ile görünür; tamamlandı/değişiklik/silme yenilenir', async () => {
  await renderReadyRouter(appRoutes, { initialUrl: `/list/${listId}` });
  const incoming = seedItem(listId, 'Başka kullanıcının ürünü'); expect(screen.queryByRole('checkbox', { name: incoming.name })).toBeNull();
  await tick(); expect(await screen.findByRole('checkbox', { name: incoming.name })).toBeOnTheScreen();
  Object.assign(incoming, { isCompleted: true, completedAtUtc: '2026-11-28T10:00:00Z', completedByUserId: incoming.createdByUserId, concurrencyToken: 'AAAAAAAABBB=' });
  shoppingLists[0].concurrencyToken = 'AAAAAAAABBB=';
  await tick(); expect(screen.getByRole('checkbox', { name: incoming.name })).toBeChecked();
  incoming.name = 'Güncel ürün'; shoppingLists[0].concurrencyToken = 'AAAAAAAACCC='; await tick(); expect(screen.getByRole('checkbox', { name: 'Güncel ürün' })).toBeOnTheScreen();
  shoppingItems.splice(shoppingItems.indexOf(incoming), 1); shoppingLists[0].concurrencyToken = 'AAAAAAAADDD='; await tick(); expect(screen.queryByRole('checkbox', { name: 'Güncel ürün' })).toBeNull();
});
it('polling edit formunu sıfırlamaz; stale token 409 verir, açık reload olmadan tekrar yazamaz', async () => {
  await renderReadyRouter(appRoutes, { initialUrl: `/list/${listId}` }); await press(c.editList);
  await fireEvent.changeText(screen.getByLabelText(c.name), 'Benim taslağım');
  shoppingLists[0].name = 'Diğer kullanıcının başlığı'; shoppingLists[0].concurrencyToken = 'AAAAAAAABBB=';
  await tick(); expect(screen.getByLabelText(c.name)).toHaveDisplayValue('Benim taslağım');
  await press(c.save); expect((await screen.findAllByText(c.conflict))[0]).toBeOnTheScreen(); expect(screen.getByRole('button', { name: c.save })).toBeDisabled();
  expect(shoppingCalls.filter(x => x.method === 'put')).toHaveLength(1);
});
it('eski ürün silinmişse güvenli 404, auth korunur ve eski checkbox gizlenir', async () => {
  await renderReadyRouter(appRoutes, { initialUrl: `/list/${listId}` }); shoppingItems.splice(0);
  await userEvent.press(screen.getByRole('checkbox', { name: 'Süt' })); expect(await screen.findByRole('alert')).toHaveTextContent(c.errors[404]);
  expect(useAuthStore.getState().status).toBe('authenticated');
});
it('arka plan hatasında son doğrulanmış ürünler kalır ve eski veri uyarısı görünür; sonraki yenileme toparlar', async () => {
  await renderReadyRouter(appRoutes, { initialUrl: `/list/${listId}` }); shoppingBehavior.status = 503; await tick();
  expect(screen.getByRole('checkbox', { name: 'Süt' })).toBeOnTheScreen(); expect(screen.getByText(c.stale)).toBeOnTheScreen();
  shoppingBehavior.status = 200; await press(c.retry); expect(screen.queryByRole('header', { name: c.errorTitle })).toBeNull(); expect(useAuthStore.getState().status).toBe('authenticated');
});
it('arşiv ve geri alma diğer kullanıcının değişikliğinden sonra salt okunur görünümü günceller', async () => {
  await renderReadyRouter(appRoutes, { initialUrl: `/list/${listId}` }); await fireEvent.changeText(screen.getByLabelText(c.product), 'Taslak ürün'); shoppingLists[0].isArchived = true; await tick();
  expect(screen.getByText(c.readonly)).toBeOnTheScreen(); expect(screen.getByRole('checkbox', { name: 'Süt' })).toBeDisabled();
  shoppingLists[0].isArchived = false; await tick(); expect(screen.queryByText(c.readonly)).toBeNull(); expect(screen.getByLabelText(c.product)).toHaveDisplayValue('Taslak ürün');
});
it('ekran odağı kaybolunca eski detay polling durur', async () => {
  await renderReadyRouter(appRoutes, { initialUrl: `/list/${listId}` }); await act(async () => router.navigate('/settings'));
  const count = shoppingCalls.length; await tick(); await tick(); expect(shoppingCalls).toHaveLength(count);
});
it('logout polling durdurur; korumalı eski ürün görünmez', async () => {
  await renderReadyRouter(appRoutes, { initialUrl: `/list/${listId}` }); await act(async () => testSystem.session.logout());
  const count = shoppingCalls.length; await tick(); expect(shoppingCalls).toHaveLength(count);
  expect(screen.queryByRole('checkbox', { name: 'Süt', includeHiddenElements: true })).toBeNull();
});
it('save devam ederken polling GET başlatmaz ve form girdisi korunur', async () => {
  await renderReadyRouter(appRoutes, { initialUrl: `/list/${listId}` }); await press(c.editList); await fireEvent.changeText(screen.getByLabelText(c.name), 'Yeni isim');
  let release!: () => void; const gate = new Promise<void>(r => { release = r; }); shoppingBehavior.delay = async cfg => { if (cfg.method === 'put') await gate; };
  try {
    await press(c.save); const reads = shoppingCalls.filter(x => x.method === 'get').length; await tick();
    expect(shoppingCalls.filter(x => x.method === 'get')).toHaveLength(reads); expect(screen.getByLabelText(c.name)).toHaveDisplayValue('Yeni isim');
  } finally { await act(async () => { release(); }); }
  await waitFor(() => expect(screen.getByRole('header', { name: 'Yeni isim' })).toBeOnTheScreen());
});
