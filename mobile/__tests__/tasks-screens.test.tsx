import { act, screen, waitFor } from 'expo-router/testing-library';
import { fireEvent, userEvent } from '@testing-library/react-native';
import { authenticated, behavior, testSystem } from './auth-fixture';
import { appRoutes, renderReadyRouter } from './router-fixture';
import { houseId, memberships, secondUser, ownerId } from './household-fixture';
import { tasks, taskId, taskCalls, taskBehavior, taskHistory, taskVersion, seedTask } from './task-fixture';
import { taskCopy as c } from '../src/tasks/copy';
import { copy } from '../src/i18n';
import { formatTaskDate } from '../src/tasks/dates';
import { usePreferences } from '../src/state/preferences';
import { authCopy } from '../src/auth/copy';
beforeEach(async () => { await authenticated(); });
it('empty real server collection offers creation and never falls back to demo tasks', async () => {
  tasks.splice(0); await renderReadyRouter(appRoutes, { initialUrl: '/tasks' }); await screen.findByText(c.empty);
  expect(screen.queryByText('Bitkileri sula')).toBeNull(); expect(screen.getAllByRole('button', { name: c.create })).toHaveLength(2);
});
it('uses all/mine/pending/completed filters and server pagination', async () => {
  for (let i = 1; i <= 22; i++) seedTask(houseId, 'Ek görev ' + i, `dddddddd-dddd-4ddd-8ddd-${String(i).padStart(12, '0')}`);
  tasks[0].assignedToUserId = ownerId;
  await renderReadyRouter(appRoutes, { initialUrl: '/tasks' }); await screen.findByText('23 görev');
  await userEvent.press(screen.getByRole('button', { name: c.more })); await screen.findByText('Ek görev 22');
  await userEvent.press(screen.getByRole('radio', { name: c.mine })); await screen.findByText('1 görev');
  expect(screen.queryByText('Ek görev 22')).toBeNull();
  await userEvent.press(screen.getByRole('radio', { name: c.completed })); await screen.findByText(c.empty);
});
it.each(['Owner', 'Creator', 'Member'] as const)('exposes the correct %s edit/delete actions', async role => {
  memberships[houseId][0].role = role === 'Owner' ? 'Owner' : 'Member';
  if (role === 'Member') tasks[0].createdByUserId = secondUser.id;
  await renderReadyRouter(appRoutes, { initialUrl: `/task/edit?id=${taskId}` }); await screen.findByText(c.history);
  if (role === 'Member') { expect(screen.queryByLabelText(c.name)).toBeNull(); expect(screen.queryByRole('button', { name: c.remove })).toBeNull(); }
  else { expect(screen.getByLabelText(c.name)).toBeOnTheScreen(); expect(screen.getByRole('button', { name: c.remove })).toBeOnTheScreen(); }
});
it('completes and undoes only after server responses, updating real history', async () => {
  await renderReadyRouter(appRoutes, { initialUrl: `/task/edit?id=${taskId}` });
  await userEvent.press(await screen.findByRole('button', { name: 'Sunucudaki görev: ' + c.complete }));
  await screen.findByRole('button', { name: 'Sunucudaki görev: ' + c.undo }); expect(tasks[0].status).toBe('Completed');
  expect(taskHistory).toHaveLength(1); await screen.findByText(/Tamamlama 1 · Test Kullanıcı/);
  await userEvent.press(screen.getByRole('button', { name: 'Sunucudaki görev: ' + c.undo }));
  await screen.findByRole('button', { name: 'Sunucudaki görev: ' + c.complete }); expect(tasks[0].status).toBe('Pending');
  await screen.findByText(/Geri alındı/);
});
it.each(['Daily', 'Weekly', 'Monthly'] as const)('%s recurrence displays the next server occurrence, not an independent calculation', async recurrence => {
  tasks[0].recurrenceType = recurrence; tasks[0].dueAtUtc = '2026-01-31T08:00:00Z'; taskBehavior.nextDue = recurrence === 'Monthly' ? '2026-02-28T08:00:00Z' : '2026-02-14T08:00:00Z';
  await renderReadyRouter(appRoutes, { initialUrl: `/task/edit?id=${taskId}` });
  await userEvent.press(await screen.findByRole('button', { name: 'Sunucudaki görev: ' + c.complete }));
  await waitFor(() => expect(screen.getAllByText(formatTaskDate(taskBehavior.nextDue)).length).toBeGreaterThan(0));
  expect(tasks[0].status).toBe('Pending'); expect(screen.queryByRole('button', { name: 'Sunucudaki görev: ' + c.undo })).toBeNull();
  expect(screen.getByText(c.recurringUndo)).toBeOnTheScreen();
});
it('409 reload retains the draft, displays the current server record, and requires explicit second save', async () => {
  await renderReadyRouter(appRoutes, { initialUrl: `/task/edit?id=${taskId}` });
  await fireEvent.changeText(await screen.findByLabelText(c.name), 'Benim taslağım');
  tasks[0].title = 'Başkasının başlığı'; tasks[0].description = 'Sunucudaki yeni not'; tasks[0].concurrencyToken = taskVersion();
  await userEvent.press(screen.getByRole('button', { name: c.save })); await screen.findByText(c.conflict);
  await userEvent.press(screen.getByRole('button', { name: c.refresh }));
  await waitFor(() => expect(screen.getByRole('button', { name: c.save })).toBeEnabled());
  expect(screen.getByLabelText(c.name)).toHaveDisplayValue('Benim taslağım'); expect(screen.getByLabelText(c.review)).toHaveTextContent(/Sunucudaki yeni not/);
  expect(taskCalls.filter(x => x.method === 'put')).toHaveLength(1);
  await userEvent.press(screen.getByRole('button', { name: c.save })); await screen.findByText(c.saved); expect(tasks[0].title).toBe('Benim taslağım');
});
it('lost create acknowledgement freezes its body and retries the same identity without duplicates', async () => {
  taskBehavior.loseCreateResponse = true; await renderReadyRouter(appRoutes, { initialUrl: '/task/edit' });
  await fireEvent.changeText(await screen.findByLabelText(c.name), 'Güvenli tekrar'); await userEvent.press(screen.getByRole('button', { name: c.save }));
  await screen.findByText(c.network); expect(screen.getByLabelText(c.name)).toHaveProp('editable', false);
  await userEvent.press(screen.getByRole('button', { name: c.retryCreate })); await screen.findByText(c.saved);
  const posts = taskCalls.filter(x => x.method === 'post'); expect(posts).toHaveLength(2); expect(posts[0].body).toEqual(posts[1].body);
  expect(tasks.filter(t => t.title === 'Güvenli tekrar')).toHaveLength(1);
});
it('blocks rapid double create submits while awaiting the transport', async () => {
  let release!: () => void; const delay = new Promise<void>(r => { release = r; });
  taskBehavior.delay = async config => { if (config.method === 'post') await delay; };
  await renderReadyRouter(appRoutes, { initialUrl: '/task/edit' }); await fireEvent.changeText(await screen.findByLabelText(c.name), 'Çift dokunma');
  const button = screen.getByRole('button', { name: c.save }); await fireEvent.press(button); await fireEvent.press(button);
  await waitFor(() => expect(taskCalls.filter(x => x.method === 'post')).toHaveLength(1));
  release(); await screen.findByText(c.saved); expect(tasks.filter(t => t.title === 'Çift dokunma')).toHaveLength(1);
});
it('blocks double completion taps without showing a completed state while pending', async () => {
  let release!: () => void; const wait = new Promise<void>(r => { release = r; }); taskBehavior.delay = async config => { if (config.method === 'patch') await wait; };
  await renderReadyRouter(appRoutes, { initialUrl: '/tasks' }); const button = await screen.findByRole('button', { name: 'Sunucudaki görev: ' + c.complete });
  await fireEvent.press(button); await fireEvent.press(button);
  await waitFor(() => expect(taskCalls.filter(x => x.method === 'patch')).toHaveLength(1)); expect(tasks[0].status).toBe('Pending');
  await act(async () => { release(); }); await screen.findByRole('button', { name: 'Sunucudaki görev: ' + c.undo }); expect(taskHistory).toHaveLength(1);
});
it('history paginates independently and keeps prior occurrences separate from the current task', async () => {
  for (let i = 0; i < 21; i++) taskHistory.push({ id: `dddddddd-dddd-4ddd-8ddd-${String(i).padStart(12, '0')}`, taskId,
    completedByUserId: ownerId, completedAtUtc: '2026-11-30T08:00:00Z', occurrenceDueAtUtc: null, occurrenceNumber: i, revertedAtUtc: null, revertedByUserId: null });
  await renderReadyRouter(appRoutes, { initialUrl: `/task/edit?id=${taskId}` }); await screen.findByText(/Tamamlama 21 · Test Kullanıcı/);
  expect(screen.queryByText(/^Tamamlama 1 ·/)).toBeNull(); await userEvent.press(screen.getByRole('button', { name: c.more }));
  await screen.findByText(/^Tamamlama 1 · Test Kullanıcı/); expect(tasks[0].status).toBe('Pending');
});
it('server assignment rejection marks the member field and preserves the form', async () => {
  await renderReadyRouter(appRoutes, { initialUrl: '/task/edit' }); await fireEvent.changeText(await screen.findByLabelText(c.name), 'Atamalı görev');
  await userEvent.press(screen.getByRole('radio', { name: 'Test Kullanıcı' })); taskBehavior.status = 400;
  await userEvent.press(screen.getByRole('button', { name: c.save })); await screen.findByText(c.assignmentError);
  expect(screen.getByLabelText(c.name)).toHaveDisplayValue('Atamalı görev'); expect(testSystem.session.snapshot().status).toBe('authenticated');
});
it.each([403, 404, 500, 503])('query %s displays Turkish retry and never demo data or a login redirect', async status => {
  taskBehavior.status = status; const app = await renderReadyRouter(appRoutes, { initialUrl: '/tasks' });
  await screen.findByText(c.errors[status]); expect(app.getPathname()).toBe('/tasks'); expect(screen.queryByText('Sunucudaki görev')).toBeNull();
  taskBehavior.status = 200; await userEvent.press(screen.getByRole('button', { name: c.retry })); await screen.findByText('Sunucudaki görev');
});
it('dashboard uses backend totalCount beyond the first page and labels its due filter honestly', async () => {
  for (let i = 1; i <= 24; i++) seedTask(houseId, 'Task ' + i, `dddddddd-dddd-4ddd-8ddd-${String(i).padStart(12, '0')}`);
  await renderReadyRouter(appRoutes, { initialUrl: '/today' });
  await waitFor(() => expect(screen.getByLabelText(c.pendingTotal)).toHaveTextContent(/25/)); expect(screen.getByText(c.todayNote)).toBeOnTheScreen();
});
it.each(['light', 'dark'] as const)('supports %s theme and long Unicode task names', async theme => {
  await act(async () => usePreferences.setState({ theme })); tasks[0].title = 'İş bölümü: Çocukların odasındaki kitapları düzenle '.repeat(2);
  await renderReadyRouter(appRoutes, { initialUrl: '/tasks' }); const title = await screen.findByText(tasks[0].title); expect(title).toHaveProp('numberOfLines', 3);
});
it('a slow task query does not hold login or household navigation in a pending state', async () => {
  await testSystem.session.logout(); let release!: () => void; const delay = new Promise<void>(r => { release = r; }); taskBehavior.delay = async () => { await delay; };
  const app = await renderReadyRouter(appRoutes, { initialUrl: '/sign-in' }); await fireEvent.changeText(screen.getByLabelText(copy.email), behavior.profile.email);
  await fireEvent.changeText(screen.getByLabelText(copy.password), 'only-test-1234'); await userEvent.press(screen.getByRole('button', { name: authCopy.login }));
  await waitFor(() => expect(app.getPathname()).toBe('/today')); expect(testSystem.session.snapshot().status).toBe('authenticated'); await act(async () => { release(); });
});
