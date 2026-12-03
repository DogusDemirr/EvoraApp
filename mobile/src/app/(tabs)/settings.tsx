import { useLocale } from '../../i18n/runtime';
import { SettingsScreen } from '../../screens/SettingsScreens';
import { HouseholdBoundary } from '../../households/components';
export default function SettingsRoute() {
  useLocale(); return <HouseholdBoundary><SettingsScreen /></HouseholdBoundary>; }
