import { useLocale } from '../../i18n/runtime';
import { ShoppingScreen } from '../../screens/ShoppingScreens';
import { HouseholdBoundary } from '../../households/components';
export default function ShoppingRoute() {
  useLocale(); return <HouseholdBoundary><ShoppingScreen /></HouseholdBoundary>; }
