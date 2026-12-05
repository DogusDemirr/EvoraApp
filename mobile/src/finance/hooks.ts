import { useCallback, useEffect, useMemo } from 'react';
import { useFocusEffect } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../auth/store';
import { session } from '../lib/http';
import { useHouseholds } from '../households/hooks';
import { financeApi } from './api';
import { FinanceError } from './api';
import type { FinanceScope, ReportRange } from './types';
import { selectFinance, useSelectedFinance } from './selection';
export const financeScopeKey = (user: string | null, epoch: number, scope: FinanceScope | null) =>
  ['finance', user, epoch, scope?.kind ?? null, scope ? scope.kind === 'Personal' ? scope.userId : scope.householdId : null] as const;
export function useFinanceReports(range: ReportRange, page: number) {
  const user = useAuthStore(s => s.status === 'authenticated' ? s.user : null); const houses = useHouseholds(); const client = useQueryClient(); const epoch = session.epoch();
  const selection = useSelectedFinance(user?.id ?? null, epoch);
  const house = selection.household;
  const available = house === null || !!houses.data?.some(h => h.id === house) && !houses.isError;
  const scope = useMemo<FinanceScope | null>(() => !user || !available ? null : house ? { kind: 'Household', householdId: house } : { kind: 'Personal', userId: user.id }, [user, available, house]);
  const prefix = useMemo(() => financeScopeKey(user?.id ?? null, epoch, scope), [user?.id, epoch, scope]);
  const space = useQuery({ queryKey: [...prefix, 'space'], enabled: !!scope, queryFn: ({ signal }) => financeApi.space(scope!, signal), retry: false, staleTime: 0, refetchOnMount: 'always', refetchOnReconnect: 'always' });
  const report = useQuery({ queryKey: [...prefix, 'overview', space.data?.id, space.data?.currencyCode, range, page], enabled: !!scope && !!space.data && !space.isError && !space.isFetching,
    queryFn: ({ signal }) => financeApi.overview(scope!, space.data!.id, space.data!.currencyCode, range, page, signal), retry: false, staleTime: 0, refetchOnMount: 'always', refetchOnReconnect: 'always' });
  useEffect(() => {
    if (house && [space.error, report.error].some(e => e instanceof FinanceError && [403, 404].includes(e.status ?? 0)))
      void client.invalidateQueries({ queryKey: [...houses.scope, 'list'] });
  }, [house, space.error, report.error, client, houses.scope]);
  useFocusEffect(useCallback(() => { void client.invalidateQueries({ queryKey: prefix }); }, [client, prefix]));
  return { user, houses, house, available, space, report, scope, prefix, preferenceFailed: selection.failed,
    select: (id: string | null) => { if (user && (id === null || houses.data?.some(h => h.id === id))) selectFinance(user.id, epoch, id); },
    refresh: () => { void client.invalidateQueries({ queryKey: prefix }); },
    // No stale financial display during authorization revalidation, errors or scope changes.
    data: available && !space.isFetching && !space.isError && !report.isFetching && !report.isError ? report.data : undefined,
  };
}
