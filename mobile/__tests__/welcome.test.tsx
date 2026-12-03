import { act, renderRouter, screen } from 'expo-router/testing-library';
import { appRoutes } from './router-fixture';
import { usePreferences } from '../src/state/preferences';

describe('Başlangıç ekranı', () => {
  afterEach(async () => {
    await act(async () => usePreferences.setState({ theme: 'system', locale: 'tr' }));
  });

  it.each(['light', 'dark'] as const)('%s temada Türkçe başlangıç durumunu gösterir', async (theme) => {
    usePreferences.setState({ theme });
    await renderRouter(appRoutes, { initialUrl: '/' });
    expect(screen.getByRole('header', { name: 'Ev hayatına birlikte yer aç.' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Hesap oluştur' })).toBeOnTheScreen();
    expect(screen.getByText('Gerçek hesap')).toBeOnTheScreen();
  });
});
