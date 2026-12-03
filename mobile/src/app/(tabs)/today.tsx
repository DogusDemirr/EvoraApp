import { useLocale } from '../../i18n/runtime';
import { DashboardScreen } from '../../screens/DashboardScreen';
import { HouseholdBoundary } from '../../households/components';
export default function TodayRoute() {
  useLocale(); return <HouseholdBoundary><DashboardScreen /></HouseholdBoundary>; }
