import { useLocale } from '../i18n/runtime';
import { router } from 'expo-router';
import { HouseholdSetupRedirect } from '../households/components';
import { Page } from '../components/Page';
import { EvoraButton, EvoraCard, EvoraText } from '../components/ui';
import { useHouseholds } from '../households/hooks';
import { householdCopy as c } from '../households/copy';
import { HouseholdQueryFeedback } from '../households/QueryFeedback';

export function HouseholdPickerScreen() {
  useLocale();
  const houses = useHouseholds();
  if (houses.isSuccess && houses.data.length === 0) return <HouseholdSetupRedirect />;
  return <Page mode="household" title={c.choose} back>
    {houses.isPending || houses.isError ? <HouseholdQueryFeedback queries={[houses]} list /> : <EvoraCard><EvoraText>{c.subtitle}</EvoraText>{houses.data?.map(h => <EvoraButton key={h.id} label={h.name} onPress={() => { houses.select(h.id); router.replace('/(tabs)/today'); }} />)}</EvoraCard>}
    <EvoraButton label={c.create + ' / ' + c.join} variant="secondary" onPress={() => router.push('/household-setup')} />
  </Page>;
}
