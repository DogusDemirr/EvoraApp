import { useLocale } from '../i18n/runtime';
import { Page } from '../components/Page';
import { EvoraErrorState, EvoraLoading } from '../components/ui';
import { useAuthStore } from '../auth/store';
import { authCopy as a } from '../auth/copy';
import { session } from '../lib/http';
export default function SessionScreen() {
  useLocale();
  const { status, message } = useAuthStore();
  return <Page mode="auth">{status === 'storage-error'
    ? <EvoraErrorState description={message ?? undefined} onRetry={() => { void session.retryClear(); }} />
    : <EvoraLoading label={status === 'signing-out' ? a.signingOut : a.restoring} />}</Page>;
}
