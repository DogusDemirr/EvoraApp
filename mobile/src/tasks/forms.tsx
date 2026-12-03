import { useLocale } from '../i18n/runtime';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { skipToken, useQuery } from '@tanstack/react-query';
import { ChoiceChips } from '../components/ChoiceChips';
import { EvoraButton, EvoraCard, EvoraText, EvoraTextInput } from '../components/ui';
import type { Member } from '../households/types';
import { session } from '../lib/http';
import { taskApi } from './api';
import { taskCopy as c } from './copy';
import { TaskActionFeedback, TaskSummary } from './components';
import { useTaskAction, type TaskContext } from './hooks';
import { initialValues, taskFormSchemaFor, taskInput, type TaskFormValues } from './validation';
import type { HouseholdTask, TaskInput } from './types';
import { EvoraDateTimePicker } from '../components/EvoraDateTimePicker';
import { localFields } from './dates';
type Attempt = { clientRequestId: string; input: TaskInput };
type Draft = { values: TaskFormValues; concurrencyToken?: string };
export function TaskForm({ ctx, initial, members, onReloadMembers }: { ctx: TaskContext; initial?: HouseholdTask; members: Member[]; onReloadMembers: () => void }) {
  useLocale();
  const action = useTaskAction(ctx, initial?.id ?? 'new'); const draftKey = [...ctx.scope, 'draft', initial?.id ?? 'new'];
  const attemptKey = [...ctx.scope, 'create-attempt'];
  // These are session-memory records, never network queries. Keep them until explicit
  // acknowledgement/logout, including across form remounts; no five-minute GC timer.
  useQuery({ queryKey: draftKey, queryFn: skipToken, enabled: false, gcTime: Infinity, notifyOnChangeProps: [] });
  useQuery({ queryKey: attemptKey, queryFn: skipToken, enabled: false, gcTime: Infinity, notifyOnChangeProps: [] });
  const draft = action.client.getQueryData<Draft>(draftKey);
  const [attempt, setAttempt] = useState<Attempt | null>(() => initial ? null : action.client.getQueryData<Attempt>(attemptKey) ?? null);
  const [version, setVersion] = useState(draft?.concurrencyToken ?? initial?.concurrencyToken); const [review, setReview] = useState<HouseholdTask | null>(null);
  const [created, setCreated] = useState<HouseholdTask | null>(null);
  const [original] = useState(initial); const [knownFields] = useState(() => localFields(initial?.dueAtUtc ?? null));
  const { control, handleSubmit, watch, getValues, setValue, setError, formState: { errors, isSubmitted } } = useForm<TaskFormValues>({ resolver: zodResolver(taskFormSchemaFor(original, knownFields)),
    defaultValues: draft?.values ?? initialValues(initial) });
  const [selectedDate, selectedTime] = useWatch({ control, name: ['date', 'time'] });
  const draftIdentity = JSON.stringify(draftKey);
  useEffect(() => {
    const key = JSON.parse(draftIdentity) as unknown[];
    const subscription = watch(v => { if (ctx.scope[2] === session.epoch()) action.client.setQueryData(key, { values: v, concurrencyToken: version }); });
    return () => subscription.unsubscribe();
  }, [watch, action.client, draftIdentity, ctx.scope, version]);
  useEffect(() => {
    if (action.error?.status === 400) {
      setError('root', { message: c.validation });
      if (watch('assignedToUserId')) { setError('assignedToUserId', { message: c.assignmentError }); onReloadMembers(); }
    }
    if (!initial && action.error?.status && [400, 403, 404, 409].includes(action.error.status)) {
      action.client.removeQueries({ queryKey: attemptKey, exact: true }); setAttempt(null);
    }
    // Handle each concrete HTTP error once; parent renders must not loop member requests.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [action.error]);
  const blocked = action.pending || !!attempt;
  const saveAttempt = (input: TaskInput, existing?: Attempt) => {
    void action.run(async () => {
      // Allocate identity only after acquiring the shared synchronous lock.
      const value = existing ?? { clientRequestId: randomUUID(), input };
      action.client.setQueryData(attemptKey, value); setAttempt(value);
      const result = await taskApi.create(ctx.activeId!, value.input, value.clientRequestId);
      action.client.removeQueries({ queryKey: attemptKey, exact: true }); action.client.removeQueries({ queryKey: draftKey, exact: true });
      return result;
    }, result => { setAttempt(null); setCreated(result); }, c.saved);
  };
  const save = handleSubmit(values => {
    if (action.pending || attempt || action.error) return;
    if (values.assignedToUserId && !members.some(m => m.userId === values.assignedToUserId)) { setError('assignedToUserId', { message: c.assignmentError }); return; }
    const input = taskInput(values, original, knownFields);
    if (initial) void action.run(() => taskApi.update(ctx.activeId!, initial.id, input, version!), result => {
      setVersion(result.concurrencyToken); action.client.removeQueries({ queryKey: draftKey, exact: true }); setReview(result);
    }, c.saved);
    else saveAttempt(input);
  });
  const reload = async () => {
    if (action.pending) return;
    if (!initial) { action.clear(); return; }
    try {
      const fresh = await taskApi.detail(ctx.activeId!, initial.id);
      if (ctx.scope[2] !== session.epoch()) return;
      action.client.setQueryData([...ctx.scope, 'detail', initial.id], fresh);
      action.client.setQueryData(draftKey, { values: getValues(), concurrencyToken: fresh.concurrencyToken });
      setVersion(fresh.concurrencyToken); setReview(fresh); action.clear();
    } catch { /* Keep the existing error and draft; never auto-save after a failed reload. */ }
  };
  if (created) return <EvoraCard><EvoraText accessibilityLiveRegion="polite">{c.saved}</EvoraText><TaskSummary task={created} members={members} />
    <EvoraButton label={c.returnTasks} onPress={() => router.replace('/(tabs)/tasks')} />
    <EvoraButton label={c.details} variant="secondary" onPress={() => router.replace({ pathname: '/task/edit', params: { id: created.id } })} />
  </EvoraCard>;
  return <>
    {review ? <EvoraCard tone="soft"><View accessible accessibilityLabel={c.review}><EvoraText variant="label">{c.review}</EvoraText><TaskSummary task={review} members={members} /><EvoraText muted>{c.reviewHint}</EvoraText></View></EvoraCard> : null}
    {(['title', 'description', 'recurrenceInterval'] as const).map(name => <Controller key={name} control={control} name={name} render={({ field }) =>
      <EvoraTextInput label={name === 'title' ? c.name : name === 'description' ? c.description : c.interval}
        value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={errors[name]?.message} editable={!blocked}
        maxLength={name === 'title' ? 151 : name === 'description' ? 2001 : 3}
        multiline={name === 'description'} keyboardType={name === 'recurrenceInterval' ? 'number-pad' : 'default'} />} />)}
    <EvoraDateTimePicker value={{ date: selectedDate ?? '', time: selectedTime ?? '' }} disabled={blocked} error={errors.date?.message} onChange={v => {
      setValue('date', v.date, { shouldDirty: true, shouldValidate: isSubmitted }); setValue('time', v.time, { shouldDirty: true, shouldValidate: isSubmitted });
    }} />
    <Controller control={control} name="assignedToUserId" render={({ field }) => <ChoiceChips disabled={blocked} label={c.assigned} value={field.value} onChange={field.onChange} options={[{ value: '', label: c.unassigned }, ...members.map(m => ({ value: m.userId, label: m.displayName }))]} />} />
    {errors.assignedToUserId ? <EvoraText accessibilityRole="alert">{errors.assignedToUserId.message}</EvoraText> : null}
    <Controller control={control} name="priority" render={({ field }) => <ChoiceChips disabled={blocked} label={c.priority} value={field.value} onChange={field.onChange} options={(['Low', 'Normal', 'High'] as const).map(value => ({ value, label: c.priorities[value] }))} />} />
    <Controller control={control} name="recurrenceType" render={({ field }) => <ChoiceChips disabled={blocked} label={c.recurrence} value={field.value} onChange={field.onChange} options={(['None', 'Daily', 'Weekly', 'Monthly'] as const).map(value => ({ value, label: c.recurrences[value] }))} />} />
    <EvoraText muted variant="caption">{c.recurrenceNote}</EvoraText>{errors.root ? <EvoraText accessibilityRole="alert">{errors.root.message}</EvoraText> : null}
    <TaskActionFeedback action={action} onReload={() => { void reload(); }} />
    {attempt ? <><EvoraText>{c.uncertainCreate}</EvoraText><EvoraButton label={c.retryCreate} loading={action.pending} onPress={() => saveAttempt(attempt.input, attempt)} /></>
      : <EvoraButton label={c.save} loading={action.pending} disabled={!!action.error} onPress={() => { void save(); }} />}
  </>;
}
