import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../auth/store';
import { session } from '../lib/http';
import { useHouseholds } from '../households/hooks';
import { financeApi } from './api';
import type { FinanceScope, ReportRange } from './types';
export const financeScopeKey = (user: string | null, epoch: number, scope: FinanceScope | null) =>
  ['finance', user, epoch, scope?.kind ?? null, scope ? scope.kind === 'Personal' ? scope.userId : scope.householdId : null] as const;
export function useFinanceReports(range: ReportRange, page: number) {
  const user = useAuthStore(s => s.status === 'authenticated' ? s.user : null); const houses = useHouseholds(); const client = useQueryClient(); const epoch = session.epoch();
  const [selection, setSelection] = useState<{ userId: string; house: string | null } | null>(null);
  const house = selection?.userId === user?.id ? selection?.house ?? null : null;
  const available = house === null || !!houses.data?.some(h => h.id === house) && !houses.isError;
  const scope = useMemo<FinanceScope | null>(() => !user || !available ? null : house ? { kind: 'Household', householdId: house } : { kind: 'Personal', userId: user.id }, [user, available, house]);
  const prefix = useMemo(() => financeScopeKey(user?.id ?? null, epoch, scope), [user?.id, epoch, scope]);
  const space = useQuery({ queryKey: [...prefix, 'space'], enabled: !!scope, queryFn: ({ signal }) => financeApi.space(scope!, signal), retry: false, staleTime: 0, refetchOnMount: 'always', refetchOnReconnect: 'always' });
  const report = useQuery({ queryKey: [...prefix, 'overview', space.data?.id, space.data?.currencyCode, range, page], enabled: !!scope && !!space.data && !space.isError && !space.isFetching,
    queryFn: ({ signal }) => financeApi.overview(scope!, space.data!.id, space.data!.currencyCode, range, page, signal), retry: false, staleTime: 0, refetchOnMount: 'always', refetchOnReconnect: 'always' });
  useFocusEffect(useCallback(() => { void client.invalidateQueries({ queryKey: prefix }); }, [client, prefix]));
  return { user, houses, house, available, space, report, scope,
    select: (id: string | null) => { if (user) setSelection({ userId: user.id, house: id }); },
    refresh: () => { void client.invalidateQueries({ queryKey: prefix }); },
    // No stale financial display during authorization revalidation, errors or scope changes.
    data: available && !space.isFetching && !space.isError && !report.isFetching && !report.isError ? report.data : undefined,
  };
}
