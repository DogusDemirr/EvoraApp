import type { AxiosInstance } from 'axios';
import { z } from 'zod';
import { AuthError } from '../auth/errors';
import { http, session } from '../lib/http';
import { itemSchema, listSchema, pageSchema, type ItemInput, type ListInput, type ShoppingItem } from './types';
import { shoppingCopy as c } from './copy';
import { flow } from '../diagnostics/flow';
export class ShoppingError extends Error {
  constructor(public readonly status?: number, public readonly stale = false) { super(status === 409 ? c.conflict : status ? c.errors[status] ?? c.response : c.network); this.name = 'ShoppingError'; }
}
export function createShoppingApi(client: AxiosInstance, epoch: () => number) {
  async function request<T>(work: () => Promise<{ data: unknown; status?: number }>, schema: z.ZodType<T>, query = false): Promise<T> {
    const started = epoch();
    const attempt = flow.current(); const time = Date.now();
    if (query) flow.emit('SHOPPING_QUERY_STARTED', {}, attempt);
    try {
      const response = await work();
      if (started !== epoch()) throw new ShoppingError(undefined, true);
      const parsed = schema.safeParse(response.data);
      if (!parsed.success) throw new ShoppingError(502);
      if (query) flow.emit('SHOPPING_QUERY_RESULT', { status: response.status, durationMs: Date.now() - time, outcome: 'ok' }, attempt);
      return parsed.data;
    } catch (error) { if (query) flow.emit('SHOPPING_QUERY_RESULT', { status: error instanceof AuthError || error instanceof ShoppingError ? error.status : undefined, durationMs: Date.now() - time, outcome: 'failed' }, attempt); if (error instanceof ShoppingError) throw error; throw new ShoppingError(error instanceof AuthError ? error.status : undefined); }
  }
  const root = (h: string) => `/api/households/${encodeURIComponent(h)}/shopping-lists`;
  const list = (h: string, l: string) => `${root(h)}/${encodeURIComponent(l)}`;
  const item = (h: string, l: string, i: string) => `${list(h, l)}/items/${encodeURIComponent(i)}`;
  const empty = z.unknown().transform(() => undefined);
  const api = {
    lists: (h: string, page = 1, includeArchived = false, signal?: AbortSignal) => request(() => client.get(root(h), { params: { page, pageSize: 20, includeArchived }, signal }), pageSchema(listSchema), true),
    detail: (h: string, l: string, signal?: AbortSignal) => request(() => client.get(list(h, l), { signal }), listSchema, true),
    create: (h: string, input: ListInput) => request(() => client.post(root(h), input), listSchema),
    update: (h: string, l: string, input: ListInput, concurrencyToken: string) => request(() => client.put(list(h, l), { ...input, concurrencyToken }), listSchema),
    remove: (h: string, l: string, concurrencyToken: string) => request(() => client.delete(list(h, l), { headers: { 'If-Match': `"${concurrencyToken}"` } }), empty),
    archive: (h: string, l: string, isArchived: boolean, concurrencyToken: string) => request(() => client.patch(list(h, l) + '/archive', { isArchived, concurrencyToken }), listSchema),
    items: (h: string, l: string, page = 1, signal?: AbortSignal) => request(() => client.get(list(h, l) + '/items', { params: { page, pageSize: 100 }, signal }), pageSchema(itemSchema), true),
    add: (h: string, l: string, input: ItemInput) => request(() => client.post(list(h, l) + '/items', input), itemSchema),
    edit: (h: string, l: string, i: string, input: ItemInput, concurrencyToken: string) => request(() => client.put(item(h, l, i), { ...input, concurrencyToken }), itemSchema),
    removeItem: (h: string, l: string, i: string, concurrencyToken: string) => request(() => client.delete(item(h, l, i), { headers: { 'If-Match': `"${concurrencyToken}"` } }), empty),
    complete: (h: string, l: string, i: string, isCompleted: boolean, concurrencyToken: string) => request(() => client.patch(item(h, l, i) + '/completion', { isCompleted, concurrencyToken }), itemSchema),
    async allItems(h: string, l: string, signal?: AbortSignal): Promise<ShoppingItem[]> {
      const rows: ShoppingItem[] = []; let total = 0;
      for (let page = 1; page <= 5; page++) {
        const result = await api.items(h, l, page, signal); total = result.totalCount;
        if (total > 500 || result.page !== page) throw new ShoppingError(502);
        rows.push(...result.items);
        if (rows.length >= total) break;
      }
      // A changing collection is not a trustworthy full count. Require an explicit refresh.
      if (rows.length !== total || new Set(rows.map(i => i.id)).size !== total) throw new ShoppingError(409);
      return rows;
    },
  };
  return api;
}
export const shoppingApi = createShoppingApi(http, session.epoch);
