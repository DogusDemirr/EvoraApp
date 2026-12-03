import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { houseId, memberships, ownerId } from './household-fixture';
import type { HouseholdTask, TaskHistory } from '../src/tasks/types';
export const taskId = '55555555-5555-4555-8555-555555555555';
export const tasks: HouseholdTask[] = []; export const taskHistory: TaskHistory[] = [];
export const taskCalls: { url: string; method?: string; body: Record<string, unknown>; version?: string; params?: Record<string, unknown> }[] = [];
export const taskBehavior = { status: 200, delay: null as null | ((config: InternalAxiosRequestConfig) => Promise<void>), loseCreateResponse: false, loseCompletionResponse: false, nextDue: '2026-12-02T08:00:00Z' };
let sequence = 1; const requests = new Map<string, { id: string; body: string }>();
const guid = () => `eeeeeeee-eeee-4eee-8eee-${String(sequence++).padStart(12, '0')}`;
export const taskVersion = () => 'AAAAAAA' + String(sequence++).padStart(4, '0') + '=';
export function seedTask(h = houseId, title = 'Sunucudaki görev', id = taskId): HouseholdTask {
  const t: HouseholdTask = { id, householdId: h, title, description: 'Gerçek görev açıklaması', assignedToUserId: null, createdByUserId: ownerId,
    dueAtUtc: null, status: 'Pending', priority: 'Normal', recurrenceType: 'None', recurrenceInterval: 1, completedAtUtc: null, completedByUserId: null,
    createdAtUtc: '2026-11-30T08:00:00Z', updatedAtUtc: '2026-11-30T08:00:00Z', concurrencyToken: taskVersion(), occurrenceNumber: 0 };
  tasks.push(t); return t;
}
export function resetTasks() {
  sequence = 1; tasks.splice(0); taskHistory.splice(0); taskCalls.splice(0); requests.clear();
  Object.assign(taskBehavior, { status: 200, delay: null, loseCreateResponse: false, loseCompletionResponse: false, nextDue: '2026-12-02T08:00:00Z' }); seedTask();
}
export async function taskResponse(config: InternalAxiosRequestConfig, user: { id: string }) {
  const url = config.url!; const method = config.method; const body = config.data ? JSON.parse(config.data) : {}; const parts = url.split('/');
  taskCalls.push({ url, method, body, version: config.headers.get('If-Match')?.toString(), params: config.params });
  if (taskBehavior.delay) await taskBehavior.delay(config);
  let status = taskBehavior.status; let data: unknown;
  const h = parts[3]; const member = memberships[h]?.find(m => m.userId === user.id); const t = tasks.find(t => t.id === parts[5] && t.householdId === h);
  const page = Number(config.params?.page ?? 1); const size = Number(config.params?.pageSize ?? 20);
  const paged = (rows: unknown[]) => ({ items: rows.slice((page - 1) * size, page * size), page, pageSize: size, totalCount: rows.length });
  if (!member) status = 404;
  if (status < 400) {
    if (parts.length === 5 && method === 'get') data = paged(tasks.filter(t => t.householdId === h && (!config.params?.status || t.status === config.params.status)
      && (!config.params?.assignedToUserId || t.assignedToUserId === config.params.assignedToUserId)
      && (!config.params?.dueBeforeUtc || t.dueAtUtc && Date.parse(t.dueAtUtc) <= Date.parse(config.params.dueBeforeUtc))));
    else if (parts.length === 5 && method === 'post') {
      const key = h + user.id + body.clientRequestId; const old = requests.get(key);
      if (body.assignedToUserId && !memberships[h]?.some(m => m.userId === body.assignedToUserId)) status = 400;
      else if (old && old.body !== JSON.stringify(body)) status = 409;
      else { const created = old ? tasks.find(t => t.id === old.id) : seedTask(h, body.title, guid());
        if (!created) status = 409;
        else { if (!old) { Object.assign(created, body, { createdByUserId: user.id }); requests.set(key, { id: created.id, body: JSON.stringify(body) }); } status = 201; data = created; }
      }
      if (taskBehavior.loseCreateResponse && status === 201) { taskBehavior.loseCreateResponse = false; throw new AxiosError('test timeout', 'ECONNABORTED', config); }
    } else if (!t) status = 404;
    else if (method === 'get') data = parts[6] === 'history' ? paged(taskHistory.filter(x => x.taskId === t.id).sort((a, b) => b.occurrenceNumber - a.occurrenceNumber)) : t;
    else if ((method === 'put' || method === 'delete') && member!.role !== 'Owner' && t.createdByUserId !== user.id) status = 403;
    else if ((method === 'delete' ? config.headers.get('If-Match') : `"${body.concurrencyToken}"`) !== `"${t.concurrencyToken}"`) status = 409;
    else if (method === 'delete') { tasks.splice(tasks.indexOf(t), 1); status = 204; }
    else if (method === 'put') {
      if (t.status === 'Completed') status = 409;
      else if (body.assignedToUserId && !memberships[h]?.some(m => m.userId === body.assignedToUserId)) status = 400;
      else { Object.assign(t, body, { concurrencyToken: taskVersion() }); data = t; }
    } else if (parts[6] === 'completion') {
      if (body.isCompleted) {
        if (t.status === 'Completed') status = 409;
        else { taskHistory.push({ id: guid(), taskId: t.id, completedByUserId: user.id, completedAtUtc: '2026-11-30T10:00:00Z', occurrenceDueAtUtc: t.dueAtUtc,
          occurrenceNumber: t.occurrenceNumber, revertedAtUtc: null, revertedByUserId: null });
          if (t.recurrenceType !== 'None') { t.dueAtUtc = taskBehavior.nextDue; t.occurrenceNumber++; }
          else { t.status = 'Completed'; t.completedAtUtc = '2026-11-30T10:00:00Z'; t.completedByUserId = user.id; }
        }
      } else if (t.recurrenceType !== 'None' || t.status !== 'Completed') status = 409;
      else { const history = taskHistory.find(x => x.taskId === t.id && x.occurrenceNumber === t.occurrenceNumber)!;
        history.revertedAtUtc = '2026-11-30T11:00:00Z'; history.revertedByUserId = user.id; t.status = 'Pending'; t.completedAtUtc = null; t.completedByUserId = null; t.occurrenceNumber++;
      }
      if (status < 400) { t.concurrencyToken = taskVersion(); data = t;
        if (taskBehavior.loseCompletionResponse) { taskBehavior.loseCompletionResponse = false; throw new AxiosError('test timeout', 'ECONNABORTED', config); }
      }
    }
  }
  const response = { status, data: data === undefined ? undefined : JSON.parse(JSON.stringify(data)), statusText: '', headers: {}, config };
  if (status >= 400) throw new AxiosError('task fixture error', 'ERR_BAD_RESPONSE', config, undefined, response); return response;
}
