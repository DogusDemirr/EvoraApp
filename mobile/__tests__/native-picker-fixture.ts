import { Platform } from 'react-native';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { act, fireEvent, screen, userEvent } from '@testing-library/react-native';
import { uxCopy } from '../src/i18n/runtime';
export async function chooseNative(mode: 'date' | 'time', value: Date) {
  await userEvent.press(await screen.findByRole('button', { name: mode === 'date' ? uxCopy.chooseDate : uxCopy.chooseTime }));
  const event = { nativeEvent: { timestamp: value.getTime(), utcOffset: -value.getTimezoneOffset() } };
  if (Platform.OS === 'android') {
    const options = jest.mocked(DateTimePickerAndroid.open).mock.calls.at(-1)![0];
    await act(async () => { options.onValueChange?.(event, value); });
  } else {
    await fireEvent(screen.getByTestId('native-ios-picker'), 'onValueChange', event, value);
    await userEvent.press(screen.getByRole('button', { name: uxCopy.select }));
  }
}
