import { useState } from 'react';
import { Platform } from 'react-native';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { act, render, screen, userEvent } from '@testing-library/react-native';
import { EvoraDateTimePicker, type DateTimeFields } from '../src/components/EvoraDateTimePicker';
import { uxCopy as c } from '../src/i18n/runtime';
import { usePreferences } from '../src/state/preferences';
const originalOS = Platform.OS;
beforeEach(() => { Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true }); jest.mocked(DateTimePickerAndroid.open).mockClear(); jest.mocked(DateTimePickerAndroid.dismiss).mockClear(); });
afterEach(() => { Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true }); });
const options = () => jest.mocked(DateTimePickerAndroid.open).mock.calls.at(-1)![0];
it('date-only report control opens a calendar and commits local date fields without a time input', async () => {
  const change = jest.fn(); await render(<EvoraDateTimePicker dateOnly label="Rapor başlangıcı" value={{ date: '2026-12-31', time: '12:00' }} onChange={change} />);
  expect(screen.queryByRole('button', { name: c.chooseTime })).toBeNull();
  await userEvent.press(screen.getByRole('button', { name: 'Rapor başlangıcı' })); expect(options().display).toBe('calendar');
  await select(new Date(2027, 0, 1, 12)); expect(change).toHaveBeenLastCalledWith({ date: '2027-01-01', time: '12:00' });
});
async function select(value: Date) { await act(async () => { options().onValueChange?.({ nativeEvent: { timestamp: value.getTime(), utcOffset: -value.getTimezoneOffset() } }, value); }); }
it('opens the native calendar, preserves the selected hour and uses readable labels', async () => {
  const change = jest.fn(); await render(<EvoraDateTimePicker value={{ date: '2026-01-31', time: '14:25' }} onChange={change} />);
  await userEvent.press(screen.getByRole('button', { name: c.chooseDate })); expect(options().display).toBe('calendar'); expect(options().value.getDate()).toBe(31);
  await select(new Date(2026, 1, 28, 12)); expect(change).toHaveBeenLastCalledWith({ date: '2026-02-28', time: '14:25' });
});
it('opens native time picker and keeps the selected calendar date', async () => {
  const change = jest.fn(); await render(<EvoraDateTimePicker value={{ date: '2026-03-31', time: '09:00' }} onChange={change} />);
  await userEvent.press(screen.getByRole('button', { name: c.chooseTime })); expect(options().display).toBe('clock');
  await select(new Date(2020, 0, 15, 16, 40)); expect(change).toHaveBeenLastCalledWith({ date: '2026-03-31', time: '16:40' });
});
it('cancel and Android back dismissal do not change the form', async () => {
  const change = jest.fn(); await render(<EvoraDateTimePicker value={{ date: '', time: '' }} onChange={change} />);
  await userEvent.press(screen.getByRole('button', { name: c.chooseDate })); await act(async () => { options().onDismiss?.(); });
  expect(change).not.toHaveBeenCalled(); expect(screen.getByRole('button', { name: c.chooseDate })).toBeEnabled();
});
it('clear is optional and removes both date and time without inventing a due date', async () => {
  const change = jest.fn(); await render(<EvoraDateTimePicker value={{ date: '2026-12-31', time: '09:00' }} onChange={change} />);
  await userEvent.press(screen.getByRole('button', { name: c.clear })); expect(change).toHaveBeenCalledWith({ date: '', time: '' });
});
it('the native neutral clear button also clears both values', async () => {
  const change = jest.fn(); await render(<EvoraDateTimePicker value={{ date: '2026-12-31', time: '09:00' }} onChange={change} />);
  await userEvent.press(screen.getByRole('button', { name: c.chooseDate })); await act(async () => { options().onNeutralButtonPress?.(); });
  expect(change).toHaveBeenCalledWith({ date: '', time: '' });
});
it('empty date/time are shown as not selected rather than a fake date', async () => {
  await render(<EvoraDateTimePicker value={{ date: '', time: '' }} onChange={jest.fn()} />);
  expect(screen.getAllByText(c.notSelected)).toHaveLength(2); expect(screen.queryByRole('button', { name: c.clear })).toBeNull();
});
it('late callback after unmount cannot change a task form', async () => {
  const change = jest.fn(); const app = await render(<EvoraDateTimePicker value={{ date: '', time: '' }} onChange={change} />);
  await userEvent.press(screen.getByRole('button', { name: c.chooseDate })); const old = options(); await app.unmount();
  await act(async () => { old.onValueChange?.({ nativeEvent: { timestamp: 0, utcOffset: 0 } }, new Date(2026, 0, 1)); }); expect(change).not.toHaveBeenCalled();
});
it('late calendar dismissal cannot close a newer time dialog', async () => {
  function Form() { const [value, setValue] = useState<DateTimeFields>({ date: '', time: '' }); return <EvoraDateTimePicker value={value} onChange={setValue} />; }
  await render(<Form />); await userEvent.press(screen.getByRole('button', { name: c.chooseDate })); const old = options(); await select(new Date(2026, 0, 31, 12));
  await userEvent.press(screen.getByRole('button', { name: c.chooseTime })); const dismissCount = jest.mocked(DateTimePickerAndroid.dismiss).mock.calls.length;
  await act(async () => { old.onDismiss?.(); }); expect(DateTimePickerAndroid.dismiss).toHaveBeenCalledTimes(dismissCount);
});
it.each(['tr', 'en'] as const)('%s provides localised dialog controls and accessible date/time buttons', async locale => {
  await act(async () => usePreferences.setState({ locale, theme: 'dark' }));
  await render(<EvoraDateTimePicker value={{ date: '2026-12-31', time: '16:40' }} onChange={jest.fn()} />);
  await userEvent.press(screen.getByRole('button', { name: c.chooseTime })); expect(options().positiveButton?.label).toBe(c.select); expect(options().negativeButton?.label).toBe(c.close);
  expect(options().is24Hour).toBe(locale === 'tr');
});
it('a language change closes the native dialog without resetting the selected values', async () => {
  const change = jest.fn(); await render(<EvoraDateTimePicker value={{ date: '2026-12-31', time: '09:00' }} onChange={change} />);
  await userEvent.press(screen.getByRole('button', { name: c.chooseDate })); await act(async () => usePreferences.setState({ locale: 'en' }));
  expect(DateTimePickerAndroid.dismiss).toHaveBeenCalled(); expect(change).not.toHaveBeenCalled(); expect(screen.getByRole('button', { name: c.chooseDate })).toBeEnabled();
});
