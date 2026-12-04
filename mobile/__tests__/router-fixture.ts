import RootLayout from '../src/app/_layout';
import Onboarding from '../src/app/index';
import SignIn from '../src/app/sign-in';
import SignUp from '../src/app/sign-up';
import Setup from '../src/app/household-setup';
import Tabs, { unstable_settings as tabsSettings } from '../src/app/(tabs)/_layout';
import Today from '../src/app/(tabs)/today';
import Shopping from '../src/app/(tabs)/shopping';
import Tasks from '../src/app/(tabs)/tasks';
import Settings from '../src/app/settings';
import Finance from '../src/app/(tabs)/finance';
import More from '../src/app/(tabs)/more';
import List from '../src/app/list/[id]';
import Task from '../src/app/task/edit';
import Household from '../src/app/household';
import Notifications from '../src/app/notifications';
import States from '../src/app/design-states';
import NotFound from '../src/app/+not-found';
import Forgot from '../src/app/forgot-password';
import Reset from '../src/app/reset-password';
import Session from '../src/app/session';
import Invite from '../src/app/invite';
import HouseholdPicker from '../src/app/households';
import Kvkk from '../src/app/legal/kvkk';
import Privacy from '../src/app/legal/privacy';
import FinanceReports from '../src/app/finance-reports';
import { renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { useAuthStore } from '../src/auth/store';
import { householdCopy } from '../src/households/copy';
import { copy } from '../src/i18n';
import { shoppingCopy } from '../src/shopping/copy';

// Existing screen assertions now wait for the real household query boundary.
// Restore-state tests still observe their intentionally blocked auth screen.
export async function renderReadyRouter(...args: Parameters<typeof renderRouter>) {
  const result = await renderRouter(...args);
  if (useAuthStore.getState().status === 'authenticated') await waitFor(() => {
    expect(screen.queryAllByRole('progressbar', { name: householdCopy.loading })).toHaveLength(0);
    expect(screen.queryAllByRole('progressbar', { name: copy.loading })).toHaveLength(0);
    expect(screen.queryAllByText(shoppingCopy.loading)).toHaveLength(0);
  });
  return result;
}

export const appRoutes = {
  _layout: RootLayout, index: Onboarding, 'sign-in': SignIn, 'sign-up': SignUp,
  'household-setup': Setup, '(tabs)/_layout': { default: Tabs, unstable_settings: tabsSettings }, '(tabs)/today': Today,
  '(tabs)/shopping': Shopping, '(tabs)/tasks': Tasks, settings: Settings, '(tabs)/finance': Finance, '(tabs)/more': More,
  'list/[id]': List, 'task/edit': Task, household: Household, notifications: Notifications,
  'design-states': States, '+not-found': NotFound,
  'forgot-password': Forgot, 'reset-password': Reset,
  session: Session, invite: Invite, households: HouseholdPicker,
  'legal/kvkk': Kvkk, 'legal/privacy': Privacy,
  'finance-reports': FinanceReports,
};
