import { useLocale, uiMessage } from '../i18n/runtime';
import { View } from 'react-native';
import { router } from 'expo-router';
import { EvoraBadge, EvoraButton, EvoraCard, EvoraErrorState, EvoraLoading, EvoraText, styles } from '../components/ui';
import type { Member } from '../households/types';
import { taskCopy as c } from './copy';
import { formatTaskDate } from './dates';
import { taskApi } from './api';
import { canEditTask, useTaskAction, type TaskContext } from './hooks';
import type { HouseholdTask } from './types';
export function TaskQueryState({ query, loading = c.loading }: { query: { error: Error | null; refetch: () => unknown }; loading?: string }) {
  useLocale();
  return query.error ? <EvoraErrorState title={c.errorTitle} description={query.error.message} action={c.retry} onRetry={() => { void query.refetch(); }} /> : <EvoraLoading label={loading} />;
}
export function TaskSummary({ task, members }: { task: HouseholdTask; members?: Member[] }) {
  useLocale();
  const member = members?.find(m => m.userId === task.assignedToUserId);
  return <>
    <View style={styles.wrap}><EvoraBadge label={c.statuses[task.status]} tone={task.status === 'Completed' ? 'accent' : 'warning'} /><EvoraBadge label={c.priorities[task.priority]} tone="muted" /></View>
    <EvoraText variant="heading" numberOfLines={3}>{task.title}</EvoraText>{task.description ? <EvoraText>{task.description}</EvoraText> : null}
    <EvoraText muted>{`${c.assigned}: ${task.assignedToUserId ? members === undefined ? c.memberLoading : member?.displayName || c.formerMember : c.unassigned}`}</EvoraText>
    <EvoraText muted>{formatTaskDate(task.dueAtUtc)}</EvoraText>
    <EvoraText muted>{`${c.recurrence}: ${c.recurrences[task.recurrenceType]}${task.recurrenceType !== 'None' ? ` · ${task.recurrenceInterval}` : ''}`}</EvoraText>
    {task.recurrenceType !== 'None' ? <EvoraText muted variant="caption">{`${c.currentOccurrence} · ${task.occurrenceNumber + 1}`}</EvoraText> : null}
  </>;
}
export function TaskActionFeedback({ action, onReload }: { action: ReturnType<typeof useTaskAction>; onReload?: () => void }) {
  useLocale();
  return <>{action.notice ? <EvoraText accessibilityLiveRegion="polite">{uiMessage(action.notice)}</EvoraText> : null}{action.error ? <View style={{ gap: 8 }}>
    <EvoraText accessibilityRole="alert">{uiMessage(action.error.message)}</EvoraText>{onReload ? <EvoraButton label={c.refresh} loading={action.pending} onPress={onReload} /> : <EvoraButton label={c.retry} onPress={action.clear} />}
  </View> : null}</>;
}
export function TaskCompletionButton({ task, ctx, action }: { task: HouseholdTask; ctx: TaskContext; action: ReturnType<typeof useTaskAction> }) {
  useLocale();
  const undo = task.status === 'Completed';
  if (undo && task.recurrenceType !== 'None') return null;
  return <EvoraButton label={undo ? c.undo : c.complete} accessibilityLabel={`${task.title}: ${undo ? c.undo : c.complete}`}
    loading={action.pending} disabled={!!action.error} onPress={() => { void action.run(() => taskApi.complete(ctx.activeId!, task.id, !undo, task.concurrencyToken), undefined, c.completedNotice); }} />;
}
export function RealTaskCard({ task, ctx, members }: { task: HouseholdTask; ctx: TaskContext; members?: Member[] }) {
  useLocale();
  const action = useTaskAction(ctx, task.id);
  return <EvoraCard><TaskSummary task={task} members={members} /><TaskCompletionButton task={task} ctx={ctx} action={action} />
    <TaskActionFeedback action={action} onReload={() => { void action.client.invalidateQueries({ queryKey: ctx.scope }).then(action.clear); }} />
    <EvoraButton label={c.details} accessibilityLabel={`${task.title}: ${c.details}`} variant="secondary" onPress={() => router.push({ pathname: '/task/edit', params: { id: task.id } })} />
    {canEditTask(task, ctx.user?.id, ctx.owner) && task.status === 'Pending' ? <EvoraButton label={c.edit} accessibilityLabel={`${task.title}: ${c.edit}`} variant="ghost" onPress={() => router.push({ pathname: '/task/edit', params: { id: task.id } })} /> : null}
  </EvoraCard>;
}
