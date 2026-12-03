import type { AxiosInstance } from 'axios';
import { z } from 'zod';
import { AuthError } from '../auth/errors';
import { http, session } from '../lib/http';
import { historySchema, taskPageSchema, taskSchema, type TaskFilter, type TaskInput } from './types';
import { taskCopy as c } from './copy';
export class TaskError extends Error {
  constructor(public readonly status?: number, public readonly stale = false) {
    super(stale ? c.stale : status === 409 ? c.conflict : status ? c.errors[status] ?? c.response : c.network); this.name = 'TaskError';
  }
}
export function createTaskApi(client: AxiosInstance, epoch: () => number) {
  async function request<T>(work: () => Promise<{ data: unknown }>, schema: z.ZodType<T>): Promise<T> {
    const started = epoch();
    try {
      const response = await work(); if (started !== epoch()) throw new TaskError(undefined, true);
      const parsed = schema.safeParse(response.data); if (!parsed.success) throw new TaskError(502); return parsed.data;
    } catch (e) { if (started !== epoch()) throw new TaskError(undefined, true); if (e instanceof TaskError) throw e; throw new TaskError(e instanceof AuthError ? e.status : undefined); }
  }
  const root = (h: string) => `/api/households/${encodeURIComponent(h)}/tasks`;
  const path = (h: string, t: string) => `${root(h)}/${encodeURIComponent(t)}`;
  const owned = (h: string, t?: string) => taskSchema.refine(r => r.householdId === h && (!t || r.id === t));
  const empty = z.unknown().transform(() => undefined);
  return {
    list: (h: string, page = 1, filter: TaskFilter = {}, signal?: AbortSignal) => request(() => client.get(root(h), { params: { page, pageSize: 20, ...filter }, signal }), taskPageSchema(owned(h)).refine(r => r.page === page)),
    detail: (h: string, t: string, signal?: AbortSignal) => request(() => client.get(path(h, t), { signal }), owned(h, t)),
    create: (h: string, input: TaskInput, clientRequestId: string) => request(() => client.post(root(h), { ...input, clientRequestId }), owned(h)),
    update: (h: string, t: string, input: TaskInput, concurrencyToken: string) => request(() => client.put(path(h, t), { ...input, concurrencyToken }), owned(h, t)),
    remove: (h: string, t: string, concurrencyToken: string) => request(() => client.delete(path(h, t), { headers: { 'If-Match': `"${concurrencyToken}"` } }), empty),
    complete: (h: string, t: string, isCompleted: boolean, concurrencyToken: string) => request(() => client.patch(path(h, t) + '/completion', { isCompleted, concurrencyToken }), owned(h, t)),
    history: (h: string, t: string, page = 1, signal?: AbortSignal) => request(() => client.get(path(h, t) + '/history', { params: { page, pageSize: 20 }, signal }), taskPageSchema(historySchema.refine(r => r.taskId === t)).refine(r => r.page === page)),
  };
}
export const taskApi = createTaskApi(http, session.epoch);
