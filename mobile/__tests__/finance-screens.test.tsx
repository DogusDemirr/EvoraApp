import { act, screen, waitFor } from 'expo-router/testing-library';
import { fireEvent, userEvent } from '@testing-library/react-native';
import { authenticated, behavior, testSystem, testUser } from './auth-fixture';
import { useAuthStore } from '../src/auth/store';
import { router } from 'expo-router';
import { appRoutes, renderReadyRouter } from './router-fixture';
import { financeBehavior, financeCalls } from './finance-fixture';
import { houseId, houses, secondUser } from './household-fixture';
import { financeTr as c } from '../src/finance/copy';
import { usePreferences } from '../src/state/preferences';
import { ReportBody } from '../src/finance/FinanceReportsScreen';
import { testReport, personalSpaceId } from './finance-fixture';
import { render } from '@testing-library/react-native';
beforeEach(authenticated);
async function ready() { await renderReadyRouter(appRoutes, { initialUrl: '/finance-reports' }); await screen.findByText(c.summary); }
it('loads real report DTOs, signed chart labels and date filters through protected navigation', async () => {
  await ready(); expect(screen.getAllByText('17,50 TRY').length).toBeGreaterThan(0); expect(screen.getByText(c.differenceNote)).toBeOnTheScreen();
  expect(financeCalls.every(x => x.method === 'get')).toBe(true); expect(financeCalls.length).toBeLessThan(10);
  await fireEvent.changeText(screen.getByLabelText(c.from), '2026-02-30'); await userEvent.press(screen.getByRole('button', { name: c.apply })); await screen.findByRole('alert', { name: c.invalidRange });
  await fireEvent.changeText(screen.getByLabelText(c.from), '2026-01-01'); await fireEvent.changeText(screen.getByLabelText(c.to), '2026-03-01');
  await userEvent.press(screen.getByRole('button', { name: c.apply })); await waitFor(() => expect(financeCalls.at(-1)?.params).toMatchObject({ fromDate: '2026-01-01', toDateExclusive: '2026-03-01' }));
});
it('keeps personal and household reports separate without carrying previous scope amounts', async () => {
  await ready(); const shared = screen.getByRole('radio', { name: `${c.shared} · ${houses[0].name}` });
  await userEvent.press(shared); await screen.findByText(c.summary); await waitFor(() => expect(screen.queryAllByText('17,50 TRY')).toHaveLength(0));
  expect(screen.getAllByText('33,00 TRY').length).toBeGreaterThan(0); expect(financeCalls.some(x => x.url.includes(`/households/${houseId}/finance`))).toBe(true);
  await userEvent.press(screen.getByRole('radio', { name: c.personal })); await waitFor(() => expect(screen.getAllByText('17,50 TRY').length).toBeGreaterThan(0)); expect(screen.queryAllByText('33,00 TRY')).toHaveLength(0);
});
it.each([403, 404])('hides cached totals after membership/access %s without logging out', async status => {
  await ready(); financeBehavior.status = status; await userEvent.press(screen.getByRole('button', { name: c.refresh }));
  await screen.findByText(status === 403 ? c.denied : c.unavailable); expect(screen.queryAllByText('17,50 TRY')).toHaveLength(0); expect(testSystem.session.snapshot().status).toBe('authenticated');
});
it('network retry restores the report and never reports an unconfirmed payment', async () => {
  await ready(); behavior.offline = true; await userEvent.press(screen.getByRole('button', { name: c.refresh })); await screen.findByText(c.network);
  expect(screen.queryAllByText('17,50 TRY')).toHaveLength(0); behavior.offline = false;
  await userEvent.press(screen.getByRole('button', { name: c.refresh })); await screen.findByText(c.summary); expect(financeCalls.every(x => x.method === 'get')).toBe(true);
});
it('missing space shows an explicit error, not zero or demo amounts', async () => {
  financeBehavior.spaceStatus = 404; await renderReadyRouter(appRoutes, { initialUrl: '/finance-reports' }); await screen.findByText(c.unavailable);
  expect(screen.queryByText(c.summary)).toBeNull(); expect(financeCalls.some(x => x.url.includes('/reports/'))).toBe(false);
});
it('late response from an earlier account cannot reappear after login with another account', async () => {
  await ready(); let release!: () => void; const delayed = new Promise<void>(r => { release = r; });
  financeBehavior.delay = async config => { if (config.url?.includes('/reports/')) await delayed; };
  await userEvent.press(screen.getByRole('button', { name: c.refresh }));
  await act(async () => { await testSystem.session.logout(); behavior.profile = secondUser; financeBehavior.delay = null; await testSystem.session.login({ email: secondUser.email, password: 'only-test' }); release(); });
  await act(async () => { router.push('/finance-reports'); }); await waitFor(() => expect(screen.getAllByText('77,70 TRY').length).toBeGreaterThan(0)); expect(screen.queryAllByText('17,50 TRY')).toHaveLength(0);
});
it('anonymous deep-link redirects to login and makes no finance requests', async () => {
  await act(async () => { await testSystem.session.logout(); }); await renderReadyRouter(appRoutes, { initialUrl: '/finance-reports' });
  await waitFor(() => expect(screen).toHavePathname('/sign-in')); expect(financeCalls).toHaveLength(0);
});
it('settings entry and back navigation preserve existing routes; logout blocks a forced return', async () => {
  await renderReadyRouter(appRoutes, { initialUrl: '/settings' }); await userEvent.press(await screen.findByText(c.title)); await screen.findByText(c.summary);
  await act(async () => { router.back(); }); await waitFor(() => expect(screen).toHavePathname('/settings'));
  await act(async () => { router.push('/finance-reports'); }); await screen.findByText(c.summary);
  await act(async () => { await testSystem.session.logout(); router.push('/finance-reports'); }); await waitFor(() => expect(screen).toHavePathname('/sign-in'));
  expect(screen.queryAllByText('17,50 TRY')).toHaveLength(0);
});
it('restore guard blocks all finance reads until authenticated state is available', async () => {
  useAuthStore.setState({ status: 'restoring', user: null }); await renderReadyRouter(appRoutes, { initialUrl: '/finance-reports' }); expect(financeCalls).toHaveLength(0);
  await act(async () => { useAuthStore.setState(testSystem.session.snapshot()); }); await waitFor(() => expect(screen).toHavePathname('/today'));
  await act(async () => { router.push('/finance-reports'); }); await screen.findByText(c.summary);
  expect(screen.getAllByText('17,50 TRY').length).toBeGreaterThan(0);
});
it.each(['light', 'dark'] as const)('shows exact negative totals, partial and zero budget semantics in %s theme', async theme => {
  usePreferences.setState({ theme }); const report = testReport({ id: personalSpaceId, userId: testUser.id, householdId: null, currencyCode: 'TRY', reportTimeZone: 'UTC' });
  report.categories[0].name = 'Çok uzun kategori adı '.repeat(15); report.categories[0].netExpenses = '-2.50';
  report.budgetComparison.push({ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', categoryId: null, categoryCode: null, categoryName: null, periodStart: '2026-01-01', periodEndExclusive: '2026-02-01', comparisonFromDate: '2026-01-02', comparisonToDateExclusive: '2026-02-01', isPartialPeriod: true, amount: '0.00', spent: '-2.50', remaining: '2.50', overBudget: '0.00', percentage: null });
  await render(<ReportBody data={report} locale="tr" page={1} setPage={jest.fn()} />); expect(screen.getByText(c.partial)).toBeOnTheScreen(); expect(screen.getByText(`${c.percentage}: ${c.undefined}`)).toBeOnTheScreen();
  expect(screen.getByLabelText(/Çok uzun kategori adı.*−2,50 TRY/)).toBeOnTheScreen(); expect(screen.getByText(report.categories[0].name)).toBeOnTheScreen();
});
it('changes TR/EN copy without unmounting or modifying report currency', async () => {
  await ready(); await act(async () => { usePreferences.setState({ locale: 'en' }); }); await screen.findByText('Period summary');
  expect(screen.getAllByText('17.50 TRY').length).toBeGreaterThan(0); expect(screen.getByText('Space currency')).toBeOnTheScreen();
});
