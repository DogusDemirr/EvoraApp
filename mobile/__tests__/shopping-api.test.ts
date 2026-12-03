import { authenticated, testSystem, behavior } from './auth-fixture';
import { createShoppingApi, ShoppingError } from '../src/shopping/api';
import { shoppingCalls, shoppingLists, shoppingBehavior, listId, shoppingItems, seedItem } from './shopping-fixture';
import { houseId } from './household-fixture';
import { itemFormSchema, listFormSchema, parseQuantity } from '../src/shopping/validation';
const api = createShoppingApi(testSystem.http, testSystem.session.epoch);
beforeEach(async () => { await authenticated(); });
it.each([['1,25', 1.25], ['1.25', 1.25], [' 0,001 ', 0.001], ['999999999.999', 999999999.999], ['1', 1], ['0', null], ['-1', null], ['1,2345', null], ['1e2', null], ['1.000,5', null], ['NaN', null], ['', null], ['1000000000', null], ['0.0001', null]])('decimal %s → %s, sessiz yuvarlama yok', (input, value) => { expect(parseQuantity(input)).toBe(value); });
it('alan sınırları ve Türkçe karakterler backend ile uyumludur', () => {
  expect(listFormSchema.safeParse({ name: 'Çay', description: '' }).success).toBe(true);
  expect(listFormSchema.safeParse({ name: '', description: '' }).success).toBe(false);
  expect(listFormSchema.safeParse({ name: 'a'.repeat(101), description: '' }).success).toBe(false);
  for (const input of [{ name: '' }, { unit: 'a'.repeat(21) }, { note: 'a'.repeat(501) }, { name: 'bad\nname' }, { unit: 'bad\tunit' }]) expect(itemFormSchema.safeParse({ name: 'Türk kahvesi', quantity: '1,25', unit: '', note: '', ...input }).success).toBe(false);
});
it('11 endpoint sözleşmesini, quoted DELETE ETag ve bool hedeflerini kullanır', async () => {
  await api.lists(houseId); let l = await api.create(houseId, { name: 'Yeni', description: null });
  l = await api.detail(houseId, l.id); l = await api.update(houseId, l.id, { name: 'Güncel', description: 'Not' }, l.concurrencyToken);
  l = await api.archive(houseId, l.id, true, l.concurrencyToken); l = await api.archive(houseId, l.id, false, l.concurrencyToken);
  const input = { name: 'Çay', quantity: 1.25, unit: 'kg', note: null };
  let i = await api.add(houseId, l.id, input); await api.items(houseId, l.id);
  i = await api.edit(houseId, l.id, i.id, { ...input, quantity: 2 }, i.concurrencyToken);
  i = await api.complete(houseId, l.id, i.id, true, i.concurrencyToken); expect(i.isCompleted).toBe(true);
  i = await api.complete(houseId, l.id, i.id, false, i.concurrencyToken); expect(i.completedByUserId).toBeNull();
  const itemVersion = i.concurrencyToken; await api.removeItem(houseId, l.id, i.id, itemVersion);
  expect(shoppingCalls.at(-1)?.version).toBe(`"${itemVersion}"`);
  l = await api.detail(houseId, l.id); await api.remove(houseId, l.id, l.concurrencyToken);
  expect(shoppingCalls.at(-1)?.version).toBe(`"${l.concurrencyToken}"`);
  expect(shoppingCalls.filter(c => c.url.endsWith('/completion')).map(c => c.body.isCompleted)).toEqual([true, false]);
});
it.each([400, 403, 404, 409, 429, 500, 503])('%i yanıtı güvenli ve typed hataya çevrilir; otomatik yazma tekrarı yok', async status => {
  shoppingBehavior.status = status;
  await expect(api.create(houseId, { name: 'Yeni', description: null })).rejects.toMatchObject({ status });
  expect(shoppingCalls).toHaveLength(1);
  try { await api.detail(houseId, listId); } catch (e) { expect(e).toBeInstanceOf(ShoppingError); expect(e).not.toHaveProperty('config'); expect(e).not.toHaveProperty('response'); }
});
it('timeout auth oturumunu kapatmaz', async () => { behavior.timeout = true; await expect(api.detail(houseId, listId)).rejects.toMatchObject({ status: undefined }); expect(testSystem.session.snapshot().status).toBe('authenticated'); });
it('ürünleri sunucu sayfalarından 100 sınırıyla alır; eksik sayıyı tam gibi göstermez', async () => {
  for (let n = 0; n < 101; n++) seedItem();
  const rows = await api.allItems(houseId, listId); expect(rows).toHaveLength(102);
  expect(shoppingCalls.filter(c => c.url.endsWith('/items')).map(c => c.page)).toEqual([1, 2]);
});
it('yanıt gelmeden oturum epoch değişirse eski yanıt reddedilir', async () => {
  let epoch = 1; const scoped = createShoppingApi(testSystem.http, () => epoch);
  shoppingBehavior.delay = async () => { epoch++; };
  await expect(scoped.detail(houseId, listId)).rejects.toMatchObject({ stale: true });
});
it('stale sürüm ve arşivli listeye yazma 409 verir, veri değişmez', async () => {
  await expect(api.edit(houseId, listId, shoppingItems[0].id, { name: 'Yanlış', quantity: 1, unit: null, note: null }, 'AAAAAAAAAAA=')).rejects.toMatchObject({ status: 409 });
  shoppingLists[0].isArchived = true; await expect(api.add(houseId, listId, { name: 'Yok', quantity: 1, unit: null, note: null })).rejects.toMatchObject({ status: 409 }); expect(shoppingItems[0].name).toBe('Süt');
});
