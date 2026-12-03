import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { Household, Member } from '../src/households/types';
export const ownerId = 'cfbcd339-ef9a-43dc-9a0f-81e754fb5eb1';
export const secondUser = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', displayName: 'Gerçek Üye', email: 'second@example.test' };
export const invitationTokenValue = 'x'.repeat(86);
export const householdBehavior = { listStatus: 200, operationStatus: 200, delay: null as null | (() => Promise<void>) };
let seq = 1;
export const houseId = '11111111-1111-4111-8111-111111111111';
export const houses: Household[] = [];
export const memberships: Record<string, Member[]> = {};
export function makeHouse(id = houseId, name = 'Gerçek test hanesi', role: 'Owner' | 'Member' = 'Owner'): Household {
  return { id, name, description: 'Sunucu açıklaması', role, concurrencyToken: 'AAAAAAAAAAE=', createdByUserId: ownerId, createdAtUtc: '2026-11-27T10:00:00Z', updatedAtUtc: '2026-11-27T10:00:00Z' };
}
export function addHouse(h: Household) {
  houses.push(h); memberships[h.id] = [{ id: `00000000-0000-4000-8000-${String(seq++).padStart(12, '0')}`, userId: ownerId, displayName: 'Test Kullanıcı', role: h.role, joinedAtUtc: h.createdAtUtc }];
}
export function resetHouseholds() {
  houses.splice(0); for (const key of Object.keys(memberships)) delete memberships[key]; seq = 1;
  Object.assign(householdBehavior, { listStatus: 200, operationStatus: 200, delay: null }); addHouse(makeHouse());
}
export async function householdResponse(config: InternalAxiosRequestConfig, user: { id: string; displayName: string }) {
  const url = config.url!; const method = config.method; const body = config.data ? JSON.parse(config.data) : {};
  const list = url === '/api/households' && method === 'get';
  if (householdBehavior.delay) await householdBehavior.delay();
  let status = list ? householdBehavior.listStatus : householdBehavior.operationStatus; let data: unknown;
  if (status < 400) {
    if (list) data = houses.filter(h => memberships[h.id]?.some(m => m.userId === user.id)).map(h => ({ ...h, role: memberships[h.id].find(m => m.userId === user.id)!.role }));
    else if (url === '/api/households' && method === 'post') {
      status = 201; const h = makeHouse(`10000000-0000-4000-8000-${String(seq++).padStart(12, '0')}`, body.name); h.description = body.description;
      addHouse(h); memberships[h.id][0].userId = user.id; memberships[h.id][0].displayName = user.displayName; data = h;
    } else if (url.endsWith('/invitations/accept')) {
      if (body.token !== invitationTokenValue) status = 404;
      else {
        const h = houses[0]; if (!h) status = 404;
        else { if (!memberships[h.id].some(m => m.userId === user.id)) memberships[h.id].push({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', userId: user.id, displayName: user.displayName, role: 'Member', joinedAtUtc: h.createdAtUtc }); data = { ...h, role: memberships[h.id].find(m => m.userId === user.id)!.role }; }
      }
    } else {
      const parts = url.split('/'); const h = houses.find(h => h.id === parts[3]); const actor = h && memberships[h.id]?.find(m => m.userId === user.id);
      if (!h || !actor) status = 404;
      else if (parts[4] === 'members' && method === 'get') data = memberships[h.id].map(m => ({ ...m }));
      else if (parts[4] === 'leave') { if (actor.role === 'Owner') status = 409; else { memberships[h.id] = memberships[h.id].filter(m => m.userId !== user.id); status = 204; } }
      else if (method !== 'get' && actor.role !== 'Owner') status = 403;
      else if (parts[4] === 'members' && method === 'delete') { memberships[h.id] = memberships[h.id].filter(m => m.id !== parts[5]); status = 204; }
      else if (parts[4] === 'transfer-ownership') { const target = memberships[h.id].find(m => m.id === body.memberId)!; actor.role = 'Member'; target.role = 'Owner'; data = { ...h, role: actor.role }; }
      else if (parts[4] === 'invitations' && method === 'post') { status = 201; data = { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', token: invitationTokenValue, maxUses: body.maxUses, expiresAtUtc: '2026-11-29T10:00:00Z' }; }
      else if (parts[4] === 'invitations' && method === 'delete') status = 204;
      else { if (method === 'put') { h.name = body.name; h.description = body.description; } data = { ...h, role: actor.role }; }
    }
  }
  const response = { status, data, statusText: '', headers: {}, config };
  if (status >= 400) throw new AxiosError('test household error', 'ERR_BAD_RESPONSE', config, undefined, response);
  return response;
}
