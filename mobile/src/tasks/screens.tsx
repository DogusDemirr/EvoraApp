import { useLocale, uxCopy } from '../i18n/runtime';
import { useState } from 'react';
import { RefreshControl } from 'react-native';
import { router } from 'expo-router';
import { Page } from '../components/Page';
import { ChoiceChips } from '../components/ChoiceChips';
import { EvoraButton, EvoraCard, EvoraEmptyState, EvoraModal, EvoraText } from '../components/ui';
import { HouseholdBoundary, HouseholdSelector } from '../households/components';
import { useHouseholdMembers } from '../households/hooks';
import { taskApi } from './api';
import { taskCopy as c } from './copy';
import { canEditTask, useTaskAction, useTaskContext, useTaskDetail, useTaskHistory, useTaskFocus, useTasks, type TaskContext } from './hooks';
import { TaskActionFeedback, TaskCompletionButton, TaskQueryState, TaskSummary, RealTaskCard } from './components';
import { TaskForm } from './forms';
import { formatTaskDate } from './dates';
import type { HouseholdTask, TaskFilter } from './types';
import { copy } from '../i18n';
export function TasksScreen() {
  useLocale();
  const ctx = useTaskContext();
  return <HouseholdBoundary>{ctx.activeId ? <TaskList key={JSON.stringify(ctx.scope)} ctx={ctx} /> : null}</HouseholdBoundary>;
}
function TaskList({ ctx }: { ctx: TaskContext }) {
  useLocale();
  const [filter, setFilter] = useState('all'); const members = useHouseholdMembers(ctx.activeId);
  const criteria: TaskFilter = filter === 'mine' ? { assignedToUserId: ctx.user!.id } : filter === 'pending' ? { status: 'Pending' } : filter === 'done' ? { status: 'Completed' } : {};
  const q = useTasks(ctx, criteria);
  useTaskFocus(ctx);
  return <Page mode="tasks" title={copy.taskTitle} titleMaxLines={2} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); void members.refetch(); }} />}>
    <HouseholdSelector /><EvoraButton label={c.create} icon="plus" onPress={() => router.push('/task/edit')} />
    <ChoiceChips label={c.status} value={filter} onChange={setFilter} options={[{ value: 'all', label: c.all }, { value: 'mine', label: c.mine }, { value: 'pending', label: c.pending }, { value: 'done', label: c.completed }]} />
    {q.error || !q.data ? <TaskQueryState query={q} /> : <><EvoraText>{uxCopy.taskCount(q.data.pages[0].totalCount)}</EvoraText>
      {!q.data.pages[0].totalCount ? <EvoraEmptyState title={c.empty} description={c.emptyBody} action={c.create} onAction={() => router.push('/task/edit')} />
        : q.data.pages.flatMap(p => p.items).map(t => <RealTaskCard key={t.id} task={t} ctx={ctx} members={members.data} />)}
      {q.hasNextPage ? <EvoraButton label={c.more} loading={q.isFetchingNextPage} onPress={() => { void q.fetchNextPage(); }} /> : null}
    </>}
    {members.error ? <TaskQueryState query={members} /> : null}
  </Page>;
}
export function TaskEditorScreen({ id }: { id?: string }) {
  useLocale();
  const ctx = useTaskContext();
  return <HouseholdBoundary>{ctx.activeId ? <Editor key={`${JSON.stringify(ctx.scope)}:${id ?? 'new'}`} ctx={ctx} id={id} /> : null}</HouseholdBoundary>;
}
function Editor({ ctx, id }: { ctx: TaskContext; id?: string }) {
  useLocale();
  const q = useTaskDetail(ctx, id ?? ''); const members = useHouseholdMembers(ctx.activeId); const action = useTaskAction(ctx, id ?? 'new');
  useTaskFocus(ctx);
  const [deleting, setDeleting] = useState<HouseholdTask | null>(null); const [deleted, setDeleted] = useState(false);
  const task = q.data; const editable = task && canEditTask(task, ctx.user?.id, ctx.owner);
  if (deleted) return <Page mode="tasks" title={c.title} back><EvoraText accessibilityLiveRegion="polite">{c.removed}</EvoraText><EvoraButton label={c.returnTasks} onPress={() => router.replace('/(tabs)/tasks')} /></Page>;
  return <Page mode="tasks" title={id ? c.details : copy.newTask} back>
    {members.error || !members.data ? <TaskQueryState query={members} /> : id && (q.error || !task) ? <><TaskQueryState query={q} /><EvoraButton label={c.returnTasks} onPress={() => router.replace('/(tabs)/tasks')} /></>
      : <>
        {task ? <EvoraCard><TaskSummary task={task} members={members.data} /><TaskCompletionButton task={task} ctx={ctx} action={action} />
          <TaskActionFeedback action={action} onReload={() => { void q.refetch().then(r => { if (!r.error) action.clear(); }); }} /></EvoraCard> : null}
        {!id || editable && task?.status === 'Pending' ? <TaskForm ctx={ctx} initial={task} members={members.data} onReloadMembers={() => { void members.refetch(); }} /> : null}
        {task && task.recurrenceType !== 'None' ? <EvoraText muted>{c.recurringUndo}</EvoraText> : null}
        {editable && task ? <EvoraButton label={c.remove} variant="danger" disabled={action.pending} onPress={() => setDeleting(task)} /> : null}
        {id && task ? <History ctx={ctx} id={id} /> : null}
      </>}
    <EvoraModal visible={!!deleting} title={c.remove} description={c.removeBody} onClose={() => { if (!action.pending) setDeleting(null); }}>
      <TaskActionFeedback action={action} onReload={() => { void q.refetch().then(r => { if (!r.error) { action.clear(); setDeleting(null); } }); }} />
      <EvoraButton label={c.confirm} variant="danger" loading={action.pending} disabled={!!action.error} onPress={() => { if (deleting) void action.run(() => taskApi.remove(ctx.activeId!, deleting.id, deleting.concurrencyToken), () => { setDeleting(null); setDeleted(true); }); }} />
    </EvoraModal>
  </Page>;
}
function History({ ctx, id }: { ctx: TaskContext; id: string }) {
  useLocale();
  const q = useTaskHistory(ctx, id); const members = useHouseholdMembers(ctx.activeId);
  const name = (userId: string) => members.data?.find(m => m.userId === userId)?.displayName || c.byFormer;
  return <EvoraCard><EvoraText variant="heading">{c.history}</EvoraText>
    {q.error || !q.data ? <TaskQueryState query={q} loading={c.historyLoading} /> : <>
      {!q.data.pages[0].totalCount ? <EvoraText>{c.historyEmpty}</EvoraText> : q.data.pages.flatMap(p => p.items).map(h => <EvoraCard key={h.id} tone="soft">
        <EvoraText variant="label">{`${c.occurrence} ${h.occurrenceNumber + 1} · ${name(h.completedByUserId)}`}</EvoraText><EvoraText>{formatTaskDate(h.completedAtUtc)}</EvoraText>
        <EvoraText muted>{`${c.due}: ${formatTaskDate(h.occurrenceDueAtUtc)}`}</EvoraText>
        {h.revertedAtUtc ? <EvoraText>{`${c.reverted} · ${h.revertedByUserId ? name(h.revertedByUserId) : c.byFormer} · ${formatTaskDate(h.revertedAtUtc)}`}</EvoraText> : null}
      </EvoraCard>)}
      {q.hasNextPage ? <EvoraButton label={c.more} loading={q.isFetchingNextPage} onPress={() => { void q.fetchNextPage(); }} /> : null}
    </>}
  </EvoraCard>;
}
