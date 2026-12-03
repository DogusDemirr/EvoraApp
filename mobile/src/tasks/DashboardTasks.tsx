import { useLocale, uxCopy, formatNumber } from '../i18n/runtime';
import { useCallback, useState } from 'react';
import { AppState } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useEffect } from 'react';
import { EvoraButton, EvoraCard, EvoraText } from '../components/ui';
import { useHouseholdMembers } from '../households/hooks';
import { localDayEnd } from './dates';
import { taskCopy as c } from './copy';
import { useTasks, useTaskContext, useTaskFocus, type TaskContext } from './hooks';
import { RealTaskCard, TaskQueryState } from './components';
export function DashboardTasks() {
  useLocale();
  const ctx = useTaskContext(); return ctx.activeId ? <Summary key={JSON.stringify(ctx.scope)} ctx={ctx} /> : null;
}
function Summary({ ctx }: { ctx: TaskContext }) {
  useLocale();
  const [end, setEnd] = useState(() => localDayEnd());
  useFocusEffect(useCallback(() => { setEnd(localDayEnd()); }, []));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => { clearTimeout(timer); setEnd(localDayEnd()); timer = setTimeout(schedule, Math.max(1000, new Date(localDayEnd()).getTime() - Date.now() + 1)); };
    schedule(); const listener = AppState.addEventListener('change', state => { if (state === 'active') schedule(); else clearTimeout(timer); });
    return () => { clearTimeout(timer); listener.remove(); };
  }, []);
  const pending = useTasks(ctx, { status: 'Pending' }); const today = useTasks(ctx, { status: 'Pending', dueBeforeUtc: end });
  useTaskFocus(ctx);
  const members = useHouseholdMembers(ctx.activeId);
  return <EvoraCard><EvoraText variant="heading">{c.title}</EvoraText>
    {pending.error || !pending.data ? <TaskQueryState query={pending} /> : <EvoraText accessibilityLabel={c.pendingTotal}>{`${formatNumber(pending.data.pages[0].totalCount)} ${c.pendingTotal}`}</EvoraText>}
    <EvoraText variant="label">{c.today}</EvoraText><EvoraText muted variant="caption">{c.todayNote}</EvoraText>
    {today.error || !today.data ? <TaskQueryState query={today} /> : <><EvoraText>{uxCopy.taskCount(today.data.pages[0].totalCount)}</EvoraText>
      {today.data.pages[0].items.slice(0, 2).map(t => <RealTaskCard key={t.id} task={t} ctx={ctx} members={members.data} />)}
    </>}
    <EvoraButton label={c.title} variant="secondary" onPress={() => router.navigate('/(tabs)/tasks')} />
  </EvoraCard>;
}
