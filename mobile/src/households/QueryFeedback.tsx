import { useLocale } from '../i18n/runtime';
import { useEffect, useRef, useState } from 'react';
import { EvoraButton, EvoraErrorState, EvoraLoading } from '../components/ui';
import { HouseholdError, householdMessage } from './api';
import { householdCopy as c } from './copy';

type RetryQuery = { isPending: boolean; isFetching: boolean; isError: boolean; error: unknown; refetch: (options?: { cancelRefetch?: boolean }) => Promise<unknown> };
export function HouseholdQueryFeedback({ queries, list = false, onReturn }: { queries: RetryQuery[]; list?: boolean; onReturn?: () => void }) {
  useLocale();
  const retryLock = useRef(false); const mounted = useRef(true); const [retrying, setRetrying] = useState(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  if (retrying || queries.some(q => q.isPending || q.isFetching)) return <EvoraLoading label={c.loading} />;
  const error = queries.find(q => q.isError)?.error;
  const status = error instanceof HouseholdError ? error.status : undefined;
  const retry = () => {
    if (retryLock.current || queries.some(q => q.isFetching)) return;
    retryLock.current = true; setRetrying(true);
    // Refetch only failed queries; never cancel/restart an already running retry.
    void Promise.allSettled(queries.filter(q => q.isError).map(q => q.refetch({ cancelRefetch: false }))).finally(() => {
      retryLock.current = false; if (mounted.current) setRetrying(false);
    });
  };
  return <>
    <EvoraErrorState description={list && (status === 403 || status === 404) ? c.listUnavailable : householdMessage(error)} onRetry={retry} />
    {onReturn && (status === 403 || status === 404) ? <EvoraButton label={c.returnToHouses} variant="secondary" onPress={onReturn} /> : null}
  </>;
}
