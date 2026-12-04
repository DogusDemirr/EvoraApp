import { Redirect } from 'expo-router';
// Preserve existing links while keeping one report screen in the tab navigator.
export default function LegacyFinanceReports() { return <Redirect href="/finance" />; }
