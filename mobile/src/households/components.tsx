import { useLocale, uxCopy } from '../i18n/runtime';
import { useEffect, type PropsWithChildren } from 'react';
import { Redirect, router, usePathname } from 'expo-router';
import { flow } from '../diagnostics/flow';
import { Page } from '../components/Page';
import { EvoraBadge, EvoraButton, EvoraCard, EvoraText } from '../components/ui';
import { useHouseholds } from './hooks';
import { householdCopy as c } from './copy';
import { HouseholdQueryFeedback } from './QueryFeedback';
import { session } from '../lib/http';
import { authCopy } from '../auth/copy';

export function HouseholdBoundary({ children }: PropsWithChildren) {
  useLocale();
  const houses = useHouseholds();
  if (houses.isPending || houses.isError) return <Page mode="household" title={c.choose}><HouseholdQueryFeedback queries={[houses]} list /><EvoraButton label={authCopy.logout} variant="ghost" onPress={() => { void session.logout(); }} /></Page>;
  if (!houses.data?.length) return <HouseholdSetupRedirect />;
  return children;
}
export function HouseholdSetupRedirect() {
  useLocale();
  const pathname = usePathname();
  useEffect(() => { if (pathname !== '/household-setup') flow.emit('navigation.target', { target: '/household-setup' }); }, [pathname]);
  return pathname === '/household-setup' ? null : <Redirect href="/household-setup" />;
}
export function HouseholdSelector() {
  useLocale();
  const houses = useHouseholds();
  return <EvoraCard><EvoraText variant="heading">{c.choose}</EvoraText>
    {houses.data?.map(h => <EvoraButton key={h.id} label={`${h.name}${h.id === houses.activeId ? ' · ' + c.selected : ''}`} accessibilityLabel={uxCopy.selectHouse(h.name)} variant={h.id === houses.activeId ? 'primary' : 'secondary'} onPress={() => houses.select(h.id)} />)}
    <EvoraBadge label={c.real} />
    <EvoraButton label={c.create + ' / ' + c.join} variant="ghost" onPress={() => router.push('/household-setup')} />
  </EvoraCard>;
}
