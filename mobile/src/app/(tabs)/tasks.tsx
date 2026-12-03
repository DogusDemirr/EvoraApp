import { useLocale } from '../../i18n/runtime';
import { TasksScreen } from '../../screens/TaskScreens';
import { HouseholdBoundary } from '../../households/components';
export default function TasksRoute() {
  useLocale(); return <HouseholdBoundary><TasksScreen /></HouseholdBoundary>; }
