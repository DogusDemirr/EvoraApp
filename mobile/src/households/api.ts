import type { AxiosInstance } from 'axios';
import { z } from 'zod';
import { AuthError } from '../auth/errors';
import { http, session } from '../lib/http';
import { householdSchema, invitationSchema, memberSchema } from './types';
import { householdCopy as c } from './copy';
import { flow } from '../diagnostics/flow';

export class HouseholdError extends Error {
  constructor(public readonly status?: number, public readonly stale = false) { super(stale ? 'İşlem bağlamı değişti.' : status ? c.errors[status] ?? c.response : c.network); }
}
export function householdMessage(error: unknown, invitation = false) {
  const status = error instanceof HouseholdError || error instanceof AuthError ? error.status : undefined;
  return invitation && status === 404 ? c.unavailable : status ? c.errors[status] ?? c.response : error instanceof HouseholdError ? error.message : c.response;
}
export function createHouseholdApi(client: AxiosInstance, epoch: () => number) {
  async function request<T>(work: () => Promise<{ data: unknown; status: number }>, schema: z.ZodType<T>, list = false): Promise<T> {
    const started = epoch();
    const attempt = flow.current(); let received = false; const time = Date.now();
    if (list) flow.emit('HOUSEHOLD_QUERY_STARTED', {}, attempt);
    try {
      const response = await work(); received = true;
      if (list) flow.emit('households.http', { status: response.status, outcome: 'ok' }, attempt);
      if (started !== epoch()) throw new HouseholdError(undefined, true);
      const parsed = schema.safeParse(response.data);
      if (!parsed.success) throw new HouseholdError(502);
      if (list) flow.emit('households.result', { count: Array.isArray(parsed.data) ? parsed.data.length : 0, outcome: 'ok' }, attempt);
      if (list) flow.emit('HOUSEHOLD_QUERY_RESULT', { status: response.status, durationMs: Date.now() - time, outcome: 'ok' }, attempt);
      return parsed.data;
    } catch (error) {
      if (list && !received) flow.emit('households.http', { status: error instanceof AuthError ? error.status : undefined, outcome: 'failed' }, attempt);
      if (list) flow.emit('HOUSEHOLD_QUERY_RESULT', { status: error instanceof AuthError ? error.status : undefined, durationMs: Date.now() - time, outcome: 'failed' }, attempt);
      // Never retain Axios config, payload, response bodies, Zod issues or invitation tokens.
      if (error instanceof HouseholdError) throw error;
      throw new HouseholdError(error instanceof AuthError ? error.status : undefined);
    }
  }
  const path = (id: string) => '/api/households/' + encodeURIComponent(id);
  const empty = z.unknown().transform(() => undefined);
  return {
    list: (signal?: AbortSignal) => request(() => client.get('/api/households', { signal }), householdSchema.array(), true),
    detail: (id: string, signal?: AbortSignal) => request(() => client.get(path(id), { signal }), householdSchema),
    members: (id: string, signal?: AbortSignal) => request(() => client.get(path(id) + '/members', { signal }), memberSchema.array()),
    create: (name: string, description: string | null) => request(() => client.post('/api/households', { name, description }), householdSchema),
    update: (id: string, name: string, description: string | null, concurrencyToken: string) => request(() => client.put(path(id), { name, description, concurrencyToken }), householdSchema),
    invite: (id: string, maxUses: number) => request(() => client.post(path(id) + '/invitations', { maxUses }), invitationSchema),
    revoke: (id: string, invitationId: string) => request(() => client.delete(path(id) + '/invitations/' + encodeURIComponent(invitationId)), empty),
    accept: (token: string) => request(() => client.post('/api/households/invitations/accept', { token }), householdSchema),
    remove: (id: string, memberId: string) => request(() => client.delete(path(id) + '/members/' + encodeURIComponent(memberId)), empty),
    leave: (id: string) => request(() => client.post(path(id) + '/leave'), empty),
    transfer: (id: string, memberId: string, concurrencyToken: string) => request(() => client.post(path(id) + '/transfer-ownership', { memberId, concurrencyToken }), householdSchema),
  };
}
export const householdApi = createHouseholdApi(http, session.epoch);
