import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { houses, memberships, houseId, ownerId } from './household-fixture';
import type { ShoppingItem, ShoppingList } from '../src/shopping/types';
export const listId = '77777777-7777-4777-8777-777777777777';
export const shoppingLists: ShoppingList[] = []; export const shoppingItems: ShoppingItem[] = [];
export const shoppingBehavior = { status: 200, delay: null as null | ((config: InternalAxiosRequestConfig) => Promise<void>) };
export const shoppingCalls: { url: string; method?: string; body: Record<string, unknown>; version?: string; page?: number }[] = [];
let seq = 10;
const guid = () => `99999999-9999-4999-8999-${String(seq++).padStart(12, '0')}`;
const version = () => 'AAAAAAAA' + String(seq++).padStart(3, '0') + '=';
export function seedList(h = houseId, name = 'Haftalık alışveriş', id = listId): ShoppingList {
  const l = { id, householdId: h, name, description: null, isArchived: false, createdByUserId: ownerId, createdAtUtc: '2026-11-27T10:00:00Z', updatedAtUtc: '2026-11-27T10:00:00Z', concurrencyToken: version() }; shoppingLists.push(l); return l;
}
export function seedItem(l = listId, name = 'Süt'): ShoppingItem {
  const i = { id: guid(), shoppingListId: l, name, quantity: 1, unit: 'litre', note: null, isCompleted: false, completedByUserId: null, completedAtUtc: null, createdByUserId: ownerId, createdAtUtc: '2026-11-27T10:00:00Z', updatedAtUtc: '2026-11-27T10:00:00Z', concurrencyToken: version() }; shoppingItems.push(i); return i;
}
export function resetShopping() { seq = 10; shoppingLists.splice(0); shoppingItems.splice(0); shoppingCalls.splice(0); Object.assign(shoppingBehavior, { status: 200, delay: null }); seedList(); seedItem(); }
export async function shoppingResponse(config: InternalAxiosRequestConfig, user: { id: string }) {
  const url = config.url!; const method = config.method; const body = config.data ? JSON.parse(config.data) : {}; const parts = url.split('/');
  shoppingCalls.push({ url, method, body, version: config.headers.get('If-Match')?.toString(), page: config.params?.page });
  if (shoppingBehavior.delay) await shoppingBehavior.delay(config);
  let status = shoppingBehavior.status; let data: unknown;
  const h = parts[3]; const list = shoppingLists.find(l => l.id === parts[5] && l.householdId === h); const item = shoppingItems.find(i => i.id === parts[7] && i.shoppingListId === list?.id);
  if (!houses.some(x => x.id === h) || !memberships[h]?.some(m => m.userId === user.id)) status = 404;
  if (status < 400) {
    const page = Number(config.params?.page ?? 1); const size = Number(config.params?.pageSize ?? 100);
    const paged = (rows: unknown[]) => ({ items: rows.slice((page - 1) * size, page * size), page, pageSize: size, totalCount: rows.length });
    if (parts.length === 5 && method === 'get') data = paged(shoppingLists.filter(l => l.householdId === h && (config.params?.includeArchived || !l.isArchived)));
    else if (parts.length === 5 && method === 'post') { status = 201; const l = seedList(h, body.name, guid()); l.description = body.description; l.createdByUserId = user.id; data = l; }
    else if (!list) status = 404;
    else if (method === 'get') data = parts[6] === 'items' ? paged(shoppingItems.filter(i => i.shoppingListId === list.id)) : list;
    else if (parts[6] !== 'archive' && list.isArchived) status = 409;
    else if (parts[6] === 'items' && parts.length === 7 && method === 'post') { status = 201; const i = seedItem(list.id, body.name); Object.assign(i, body, { createdByUserId: user.id }); list.concurrencyToken = version(); data = i; }
    else {
      const target = parts[7] ? item : list;
      if (!target) status = 404;
      else if ((method === 'delete' ? config.headers.get('If-Match') : `"${body.concurrencyToken}"`) !== `"${target.concurrencyToken}"`) status = 409;
      else if (method === 'delete') {
        status = 204;
        if (item) shoppingItems.splice(shoppingItems.indexOf(item), 1);
        else { shoppingLists.splice(shoppingLists.indexOf(list), 1); for (let i = shoppingItems.length - 1; i >= 0; i--) if (shoppingItems[i].shoppingListId === list.id) shoppingItems.splice(i, 1); }
        list.concurrencyToken = version();
      } else {
        if (parts[8] === 'completion' && item) Object.assign(item, { isCompleted: body.isCompleted, completedByUserId: body.isCompleted ? user.id : null, completedAtUtc: body.isCompleted ? '2026-11-27T11:00:00Z' : null });
        else if (parts[6] === 'archive') list.isArchived = body.isArchived;
        else Object.assign(target, body);
        target.concurrencyToken = version(); list.concurrencyToken = version(); data = target;
      }
    }
  }
  const response = { status, data: data === undefined ? undefined : JSON.parse(JSON.stringify(data)), statusText: '', headers: {}, config };
  if (status >= 400) throw new AxiosError('shopping fixture HTTP error', 'ERR_BAD_RESPONSE', config, undefined, response);
  return response;
}
