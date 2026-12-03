import { barFraction, calendarRange, exactMoney, rangeValid } from '../src/finance/format';
import { financeScopeKey } from '../src/finance/hooks';
it.each([
  ['12345678901234567890.1234', 'CLF', 'tr', '12.345.678.901.234.567.890,1234 CLF'],
  ['-0.30', 'TRY', 'tr', '−0,30 TRY'], ['1.234', 'KWD', 'en', '1.234 KWD'], ['123', 'JPY', 'tr', '123 JPY'],
  ['1000.50', 'EUR', 'en', '1,000.50 EUR'], ['0.00', 'TRY', 'tr', '0,00 TRY'],
] as const)('formats exact %s without Number roundtrip', (value, currency, locale, expected) => expect(exactMoney(value, currency, locale)).toBe(expected));
it.each([
  ['2024-02-29', '2024-03-01', true], ['2026-02-29', '2026-03-01', false], ['2024-01-01', '2027-01-01', true],
  ['2024-01-01', '2027-01-02', false], ['2024-01-01', '2024-01-01', false], ['1999-12-01', '2000-01-01', false],
  ['2026-13-01', '2027-01-01', false], ['2024-02-29', '2027-02-28', true],
])('validates date-only range %s', (fromDate, toDateExclusive, expected) => expect(rangeValid({ fromDate, toDateExclusive })).toBe(expected));
it('uses local calendar boundaries across years without UTC conversion', () => expect(calendarRange(12, new Date(2026, 0, 1, 0, 1))).toEqual({ fromDate: '2025-02-01', toDateExclusive: '2026-02-01' }));
it('keeps chart approximation bounded and zero-safe', () => { expect(barFraction('-10.00', 20)).toBe(.5); expect(barFraction('0.00', 0)).toBe(0); });
it('keys separate user, epoch, personal, household and household identity', () => {
  const scopes = [financeScopeKey('a', 1, { kind: 'Personal', userId: 'a' }), financeScopeKey('b', 1, { kind: 'Personal', userId: 'b' }),
    financeScopeKey('a', 2, { kind: 'Personal', userId: 'a' }), financeScopeKey('a', 1, { kind: 'Household', householdId: 'h' }), financeScopeKey('a', 1, { kind: 'Household', householdId: 'other' })];
  expect(new Set(scopes.map(x => JSON.stringify(x))).size).toBe(5);
});
