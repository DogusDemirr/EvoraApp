import { useState } from 'react';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { fireEvent, userEvent } from '@testing-library/react-native';
import { appRoutes } from './router-fixture';
import { AuthScreen } from '../src/screens/AuthScreen';
import { EvoraButton } from '../src/components/ui';
import { testSystem } from './auth-fixture';
import { copy as c } from '../src/i18n';
import { authCopy as a } from '../src/auth/copy';
function RemountRoute() { const [key, setKey] = useState(0); return <><EvoraButton label="Remount form" onPress={() => setKey(n => n + 1)} /><AuthScreen key={key} mode="sign-in" /></>; }
afterEach(() => jest.restoreAllMocks());
it('P0: remounted login form remains busy while the same global auth operation is pending', async () => {
  let release!: () => void; const original = testSystem.api.me;
  jest.spyOn(testSystem.api, 'me').mockImplementation(async token => { await new Promise<void>(r => { release = r; }); return original(token); });
  const app = await renderRouter({ ...appRoutes, 'sign-in': RemountRoute }, { initialUrl: '/sign-in' });
  try {
    await fireEvent.changeText(screen.getByLabelText(c.email), 'demo@example.test'); await fireEvent.changeText(screen.getByLabelText(c.password), 'test-password-123');
    await userEvent.press(screen.getByRole('button', { name: a.login })); await waitFor(() => expect(release).toBeDefined());
    await userEvent.press(screen.getByRole('button', { name: 'Remount form' }));
    expect(screen.getByRole('button', { name: a.login })).toHaveProp('accessibilityState', expect.objectContaining({ busy: true, disabled: true }));
    await act(async () => release()); await waitFor(() => expect(app.getPathname()).toBe('/today'));
  } finally { if (release) await act(async () => release()); }
});
