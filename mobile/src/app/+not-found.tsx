import { useLocale } from '../i18n/runtime';
import { router } from 'expo-router';
import { Page } from '../components/Page';
import { EvoraErrorState } from '../components/ui';
import { copy as c } from '../i18n';
export default function NotFoundRoute() {
  useLocale();
  return <Page title={c.appName}><EvoraErrorState action={c.start} onRetry={() => router.replace('/')} /></Page>;
}
