import { render, screen, fireEvent, userEvent } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authenticated } from './auth-fixture';
import { useTaskContext } from '../src/tasks/hooks';
import { useHouseholdMembers } from '../src/households/hooks';
import { TaskForm } from '../src/tasks/forms';
import { taskCopy as c } from '../src/tasks/copy';
import type { HouseholdTask } from '../src/tasks/types';
import { tasks, taskVersion, taskCalls, taskBehavior } from './task-fixture';
import { TaskSummary } from '../src/tasks/components';
import { ownerId } from './household-fixture';
const clients = new Set<QueryClient>();
beforeEach(async () => { await authenticated(); });
afterEach(async () => { for (const client of clients) { await client.cancelQueries(); client.clear(); } clients.clear(); });
function Harness({ visible, initial }: { visible: boolean; initial?: HouseholdTask }) {
  const ctx = useTaskContext(); const members = useHouseholdMembers(ctx.activeId);
  return visible && ctx.activeId && members.data ? <TaskForm ctx={ctx} initial={initial} members={members.data} onReloadMembers={() => { void members.refetch(); }} /> : null;
}
function client() { const c = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false } } }); clients.add(c); return c; }
it('does not call an assigned user a former member before the member query has loaded', async () => {
  const task = { ...tasks[0], assignedToUserId: ownerId }; const app = await render(<TaskSummary task={task} />);
  expect(screen.getByText(`${c.assigned}: ${c.memberLoading}`)).toBeOnTheScreen(); expect(screen.queryByText(`${c.assigned}: ${c.formerMember}`)).toBeNull();
  await app.rerender(<TaskSummary task={task} members={[]} />); expect(screen.getByText(`${c.assigned}: ${c.formerMember}`)).toBeOnTheScreen();
});
it('restores draft with its original token after remount, never silently pairing it with a newer version', async () => {
  const cache = client(); const initial = { ...tasks[0] };
  const app = await render(<QueryClientProvider client={cache}><Harness visible initial={initial} /></QueryClientProvider>);
  await fireEvent.changeText(await screen.findByLabelText(c.name), 'Korunan taslak');
  await app.rerender(<QueryClientProvider client={cache}><Harness visible={false} /></QueryClientProvider>);
  tasks[0].title = 'Yeni sunucu başlığı'; tasks[0].concurrencyToken = taskVersion();
  await app.rerender(<QueryClientProvider client={cache}><Harness visible initial={{ ...tasks[0] }} /></QueryClientProvider>);
  expect(await screen.findByLabelText(c.name)).toHaveDisplayValue('Korunan taslak');
  await userEvent.press(screen.getByRole('button', { name: c.save })); await screen.findByText(c.conflict);
  expect(taskCalls.find(x => x.method === 'put')?.body.concurrencyToken).toBe(initial.concurrencyToken);
  expect(tasks[0].title).toBe('Yeni sunucu başlığı');
});
it('uncertain create survives form remount with the same body and UUID', async () => {
  const cache = client(); taskBehavior.loseCreateResponse = true;
  const app = await render(<QueryClientProvider client={cache}><Harness visible /></QueryClientProvider>);
  await fireEvent.changeText(await screen.findByLabelText(c.name), 'Yeniden bağlanan form');
  await userEvent.press(screen.getByRole('button', { name: c.save })); await screen.findByText(c.network);
  await app.rerender(<QueryClientProvider client={cache}><Harness visible={false} /></QueryClientProvider>);
  await app.rerender(<QueryClientProvider client={cache}><Harness visible /></QueryClientProvider>);
  await userEvent.press(await screen.findByRole('button', { name: c.retryCreate })); await screen.findByText(c.saved);
  const posts = taskCalls.filter(x => x.method === 'post'); expect(posts).toHaveLength(2); expect(posts[0].body).toEqual(posts[1].body);
  expect(tasks.filter(t => t.title === 'Yeniden bağlanan form')).toHaveLength(1);
});
