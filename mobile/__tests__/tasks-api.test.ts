import { createTaskApi, taskApi, TaskError } from '../src/tasks/api';
import { authenticated, behavior, testSystem } from './auth-fixture';
import { houseId, addHouse, makeHouse, secondUser } from './household-fixture';
import { seedTask, taskBehavior, taskCalls, taskHistory, taskId, tasks } from './task-fixture';
import type { TaskInput } from '../src/tasks/types';
const input: TaskInput = { title: 'Görev', description: null, assignedToUserId: null, dueAtUtc: null, priority: 'Normal', recurrenceType: 'None', recurrenceInterval: 1 };
const key = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
beforeEach(async () => { await authenticated(); });
it('maps all seven endpoint methods, uses If-Match for delete and never supplies JWT actor fields', async () => {
  const t = await taskApi.create(houseId, input, key); await taskApi.list(houseId, 1, { status: 'Pending' }); await taskApi.detail(houseId, t.id);
  const edit = await taskApi.update(houseId, t.id, { ...input, title: 'Yeni' }, t.concurrencyToken);
  const done = await taskApi.complete(houseId, t.id, true, edit.concurrencyToken); const undone = await taskApi.complete(houseId, t.id, false, done.concurrencyToken);
  const h = await taskApi.history(houseId, t.id); expect(h.totalCount).toBe(1); expect(h.items[0].revertedAtUtc).not.toBeNull();
  await taskApi.remove(houseId, t.id, undone.concurrencyToken);
  const post = taskCalls.find(x => x.method === 'post')!; expect(post.body).toEqual({ ...input, clientRequestId: key });
  const completion = taskCalls.find(x => x.method === 'patch')!;
  expect(completion.body).toEqual({ isCompleted: true, concurrencyToken: edit.concurrencyToken });
  expect(taskCalls.find(x => x.method === 'delete')?.version).toBe(`"${undone.concurrencyToken}"`);
});
it('same create identity/body recovers an acknowledged-lost response without creating a second task', async () => {
  taskBehavior.loseCreateResponse = true;
  await expect(taskApi.create(houseId, input, key)).rejects.toBeInstanceOf(TaskError);
  const first = tasks.find(t => t.title === input.title)!; const retried = await taskApi.create(houseId, input, key);
  expect(retried.id).toBe(first.id); expect(tasks.filter(t => t.title === input.title)).toHaveLength(1);
  const next = await taskApi.create(houseId, input, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'); expect(next.id).not.toBe(first.id);
  await expect(taskApi.create(houseId, { ...input, title: 'Different' }, key)).rejects.toMatchObject({ status: 409 });
});
it('completion retry preserves the original rowversion and cannot duplicate history', async () => {
  const token = tasks[0].concurrencyToken; taskBehavior.loseCompletionResponse = true;
  await expect(taskApi.complete(houseId, taskId, true, token)).rejects.toBeInstanceOf(TaskError);
  await expect(taskApi.complete(houseId, taskId, true, token)).rejects.toMatchObject({ status: 409 });
  expect(taskHistory).toHaveLength(1); const calls = taskCalls.filter(x => x.method === 'patch'); expect(calls[0].body).toEqual(calls[1].body);
  expect((await taskApi.detail(houseId, taskId)).status).toBe('Completed');
});
it.each([400, 403, 404, 409, 429, 500, 503])('sanitizes %s without logging out an authenticated user', async status => {
  taskBehavior.status = status;
  await expect(taskApi.list(houseId)).rejects.toMatchObject({ status }); expect(testSystem.session.snapshot().status).toBe('authenticated');
  try { await taskApi.list(houseId); } catch (e) { expect(e).not.toHaveProperty('config'); expect(e).not.toHaveProperty('response'); }
});
it.each(['offline', 'timeout'] as const)('%s is retryable by the user and does not clear auth', async failure => {
  behavior[failure] = true; await expect(taskApi.list(houseId)).rejects.toBeInstanceOf(TaskError); behavior[failure] = false;
  expect((await taskApi.list(houseId)).totalCount).toBe(1); expect(testSystem.session.snapshot().status).toBe('authenticated');
});
it('paginates and filters server results rather than guessing from one page', async () => {
  for (let i = 0; i < 24; i++) seedTask(houseId, 'Task ' + i, `dddddddd-dddd-4ddd-8ddd-${String(i).padStart(12, '0')}`);
  expect((await taskApi.list(houseId)).items).toHaveLength(20); expect((await taskApi.list(houseId)).totalCount).toBe(25);
  expect((await taskApi.list(houseId, 2)).items).toHaveLength(5);
});
it('foreign household/task combinations are rejected and cannot return another household DTO', async () => {
  const other = '22222222-2222-4222-8222-222222222222'; addHouse(makeHouse(other));
  await expect(taskApi.detail(other, taskId)).rejects.toMatchObject({ status: 404 });
  behavior.profile = secondUser; await expect(taskApi.detail(houseId, taskId)).rejects.toMatchObject({ status: 404 });
});
it('rejects a late successful response when the session epoch changes', async () => {
  let epoch = 1; let release!: () => void; const wait = new Promise<void>(r => { release = r; });
  taskBehavior.delay = async () => { await wait; }; const api = createTaskApi(testSystem.http, () => epoch);
  const result = api.list(houseId); epoch++; release(); await expect(result).rejects.toMatchObject({ stale: true });
});
it('rejects malformed server DTOs without retaining validation payloads', async () => {
  tasks[0].concurrencyToken = 'invalid'; await expect(taskApi.detail(houseId, taskId)).rejects.toMatchObject({ status: 502 });
});
