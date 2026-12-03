import { AppState, type AppStateStatus } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';
import { EvoraText } from '../src/components/ui';
import { useGreetingPeriod } from '../src/greeting/useGreetingPeriod';
import { formatGreeting } from '../src/greeting/greeting';

// Unit harness models route focus; actual Expo Router/profile flow is tested separately.
let mockFocused = true;
jest.mock('expo-router', () => ({ useFocusEffect: (effect: () => void | (() => void)) => {
  const react = jest.requireActual('react');
  const focused = mockFocused;
  react.useEffect(() => focused ? effect() : undefined, [effect, focused]);
} }));
let renders = 0;
function Clock() { renders++; const period = useGreetingPeriod(); return <EvoraText>{formatGreeting(period, 'Doğuş')}</EvoraText>; }
let change: (state: AppStateStatus) => void;
const remove = jest.fn();
const originalState = AppState.currentState;
beforeEach(() => {
  AppState.currentState = 'active';
  jest.useFakeTimers(); jest.setSystemTime(new Date(2026, 10, 25, 10, 59, 59)); mockFocused = true; renders = 0; remove.mockClear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => { change = listener; return { remove }; });
});
afterEach(() => { AppState.currentState = originalState; jest.restoreAllMocks(); jest.useRealTimers(); });
it('açık ekranda 11:00 sınırında günceller; her dakikada gereksiz render yapmaz', async () => {
  const app = await render(<Clock />); expect(screen.getByText('Günaydın, Doğuş!')).toBeOnTheScreen();
  await act(async () => jest.advanceTimersByTime(1000)); expect(screen.getByText('İyi günler, Doğuş!')).toBeOnTheScreen();
  const before = renders; await act(async () => jest.advanceTimersByTime(120_000)); expect(renders).toBe(before);
  await app.unmount(); jest.runAllTicks(); expect(remove).toHaveBeenCalled(); expect(jest.getTimerCount()).toBe(0);
});
it('background timerını kaldırır; foreground dönüşünde saat değişimini hemen gösterir', async () => {
  const app = await render(<Clock />);
  await act(async () => change('background')); jest.runAllTicks(); expect(jest.getTimerCount()).toBe(0);
  jest.setSystemTime(new Date(2026, 10, 25, 19)); await act(async () => change('active'));
  jest.runAllTicks(); expect(screen.getByText('İyi akşamlar, Doğuş!')).toBeOnTheScreen(); expect(jest.getTimerCount()).toBe(1);
  await app.unmount();
});
it('foreground saat/saat dilimi atlamasını en geç dakika kontrolünde yakalar', async () => {
  jest.setSystemTime(new Date(2026, 10, 25, 8)); const app = await render(<Clock />);
  jest.setSystemTime(new Date(2026, 10, 25, 23)); await act(async () => jest.advanceTimersByTime(60_000));
  expect(screen.getByText('İyi geceler, Doğuş!')).toBeOnTheScreen(); await app.unmount();
});
it('aynı zaman çizgisinde yerel saat dilimi değiştiğinde sonraki kontrolde günceller', async () => {
  jest.setSystemTime(new Date(2026, 10, 25, 8)); const app = await render(<Clock />);
  // Model a device timezone change: local hour changes while the epoch clock does not jump.
  jest.spyOn(Date.prototype, 'getHours').mockReturnValue(18);
  await act(async () => jest.advanceTimersByTime(60_000));
  expect(screen.getByText('İyi akşamlar, Doğuş!')).toBeOnTheScreen(); await app.unmount();
});
it('sekme odağı kaybolunca timerı temizler; yeniden odakta güncel saati okur', async () => {
  const app = await render(<Clock />); mockFocused = false; await app.rerender(<Clock />);
  jest.runAllTicks(); expect(jest.getTimerCount()).toBe(0); expect(remove).toHaveBeenCalled();
  jest.setSystemTime(new Date(2026, 10, 25, 22)); mockFocused = true; await app.rerender(<Clock />);
  jest.runAllTicks(); expect(screen.getByText('İyi geceler, Doğuş!')).toBeOnTheScreen(); expect(jest.getTimerCount()).toBe(1); await app.unmount();
});
