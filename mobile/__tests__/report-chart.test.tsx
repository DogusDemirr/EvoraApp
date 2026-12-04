import { render, screen } from '@testing-library/react-native';
import { ReportChart } from '../src/finance/ReportChart';
import { categoryColor, donutSegments } from '../src/finance/donut';
import { usePreferences } from '../src/state/preferences';
const rows = [
  { id: 'market', colorKey: 'GROCERIES', label: 'Market', value: '5500.00', exact: '5.500,00 TRY' },
  { id: 'bills', colorKey: 'BILLS', label: 'Faturalar', value: '1900.00', exact: '1.900,00 TRY' },
  { id: 'transport', colorKey: 'TRANSPORT', label: 'Ulaşım', value: '2400.00', exact: '2.400,00 TRY' },
  { id: 'rent', colorKey: 'RENT', label: 'Konut', value: '12000.00', exact: '12.000,00 TRY' },
];
it.each(['light', 'dark'] as const)('draws one responsive donut and four distinct category colors in %s', async theme => {
  usePreferences.setState({ theme }); await render(<ReportChart rows={rows} totalLabel="21.800,00 TRY" />);
  expect(screen.getByTestId('finance-donut')).toBeOnTheScreen();
  expect(screen.getByRole('image', { name: /21.800,00 TRY/ })).toBeOnTheScreen();
  expect(screen.getByTestId('finance-donut')).toHaveStyle({ width: '100%', maxWidth: 280, aspectRatio: 1 });
  const colors = rows.map(row => screen.getByTestId(`finance-color-${row.id}`).props.style.backgroundColor);
  expect(new Set(colors).size).toBe(4);
  expect(screen.getByLabelText(/Market: 5.500,00 TRY/)).toBeOnTheScreen();
});
it('keeps category colors stable when the server category order changes', async () => {
  const view = await render(<ReportChart rows={rows} />);
  const color = screen.getByTestId('finance-color-market').props.style.backgroundColor;
  await view.rerender(<ReportChart rows={[...rows].reverse()} />);
  expect(screen.getByTestId('finance-color-market').props.style.backgroundColor).toBe(color);
  expect(categoryColor('CUSTOM_CODE', false)).toBe(categoryColor('CUSTOM_CODE', false));
});
it('does not turn negative refunds into positive slices', async () => {
  await render(<ReportChart rows={[{ ...rows[0], value: '-2.50', exact: '−2,50 TRY' }, rows[1]]} />);
  expect(screen.queryByTestId('finance-donut')).toBeNull();
  expect(screen.getByLabelText('Market: −2,50 TRY')).toBeOnTheScreen();
});
it('zero totals show exact labels without NaN slices or an invented chart', async () => {
  await render(<ReportChart rows={[{ ...rows[0], value: '0.00', exact: '0,00 TRY' }]} />);
  expect(screen.queryByTestId('finance-donut')).toBeNull(); expect(screen.getByLabelText('Market: 0,00 TRY')).toBeOnTheScreen();
});
it('uses exact December proportions for drawing only', () => {
  const segments = donutSegments(rows.map(row => row.value));
  expect(segments.reduce((sum,x) => sum+x.fraction,0)).toBeCloseTo(1,12);
  expect(segments[0].fraction).toBeCloseTo(5500/21800,12);
  expect(segments[3].offset).toBeCloseTo(9800/21800,12);
  expect(donutSegments(['9.99'])).toEqual([{fraction:1,offset:0}]);
});
it.each([[], ['0'], ['NaN'], ['Infinity'], ['-1','2']].map(values => ({ values })))('does not create misleading slices for invalid or empty values $values', ({ values }) => {
  expect(donutSegments(values)).toEqual([]);
});
