import { renderReadyRouter as renderRouter } from './router-fixture';
import { getGreeting } from '../src/greeting/greeting';
import { testUser as greetingUser } from './auth-fixture';
import { authenticated, anonymous } from './auth-fixture';
import { act, screen } from 'expo-router/testing-library';
import { Dimensions } from 'react-native';
import { appRoutes } from './router-fixture';
import { usePreferences } from '../src/state/preferences';
import { useDemoStore } from '../src/demo/store';
import { palettes } from '../src/theme/tokens';
import { copy as c } from '../src/i18n';
import { shoppingCopy as shopping } from '../src/shopping/copy';
import { householdCopy as h } from '../src/households/copy';
import { taskCopy as tasks } from '../src/tasks/copy';
import { uxCopy } from '../src/i18n/runtime';

const routes = [
  ['/', c.welcomeTitle.replace('\n', ' ')], ['/sign-in', c.signInTitle], ['/sign-up', c.signUpTitle],
  ['/household-setup', 'Haneni kur'], ['/today', c.greetingNeutral],
  ['/shopping', shopping.title], ['/list/77777777-7777-4777-8777-777777777777', 'Haftalık alışveriş'],
  ['/tasks', c.taskTitle.replace('\n', ' ')], ['/task/edit', c.newTask],
  ['/household', h.title], ['/notifications', c.notifications], ['/settings', c.profile],
] as const;

function luminance(hex: string) {
  const rgb = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}
function contrast(foreground: string, background: string) {
  const a = luminance(foreground); const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

describe.each(['light', 'dark'] as const)('%s tema', (theme) => {
  beforeEach(async () => {
    await act(async () => { usePreferences.setState({ theme }); useDemoStore.getState().reset(); useDemoStore.getState().setNotice(null); });
  });
  it.each(routes)('%s ekranı Türkçe başlık ve DEMO sınırıyla açılır', async (route, title) => {
    const publicRoute = ['/', '/sign-in', '/sign-up'].includes(route);
    if (publicRoute) await anonymous(); else await authenticated();
    await renderRouter(appRoutes, { initialUrl: route });
    expect(screen.getByRole('header', { name: route === '/today' ? getGreeting(new Date(), greetingUser.displayName) : title })).toBeOnTheScreen();
    expect(screen.getAllByText(publicRoute ? 'Gerçek hesap' : route === '/today' ? tasks.mixed : route.startsWith('/task') ? tasks.real : route === '/shopping' || route.startsWith('/list/') ? shopping.real : ['/household', '/household-setup'].includes(route) ? h.real : uxCopy.application).length).toBeGreaterThan(0);
  });
  it('metin ve anlam taşıyan renk çiftleri en az WCAG AA 4.5:1 kontrast sağlar', () => {
    const colors = palettes[theme];
    const pairs = [
      [colors.text, colors.background], [colors.text, colors.surface], [colors.secondary, colors.background],
      [colors.secondary, colors.surface], [colors.onAccent, colors.accent], [colors.accent, colors.accentSoft],
      [colors.danger, colors.dangerSoft], [colors.warning, colors.warningSoft], [colors.onHero, colors.hero],
      [colors.heroMuted, colors.hero],
    ];
    for (const [foreground, background] of pairs) expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.controlBorder, colors.surface)).toBeGreaterThanOrEqual(3);
  });
  it.each([{ width: 320, fontScale: 2 }, { width: 412, fontScale: 1 }])('$width dp ve $fontScale yazı ölçeğinde ana görünüm açılır', async ({ width, fontScale }) => {
    const original = Dimensions.get('window');
    try {
      await act(async () => Dimensions.set({ window: { ...original, width, height: 720, fontScale } }));
      await authenticated();
      await renderRouter(appRoutes, { initialUrl: '/today' });
      expect(screen.getByRole('header', { name: getGreeting(new Date(), greetingUser.displayName) })).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: c.quickAdd })).toBeOnTheScreen();
    } finally {
      await act(async () => Dimensions.set({ window: original }));
    }
  });
});
