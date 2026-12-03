import { useLocale } from '../../i18n/runtime';
import { Tabs } from 'expo-router';
import { Icon } from '../../components/ui';
import { useAppTheme } from '../../theme/useAppTheme';
import { copy as c } from '../../i18n';

export const unstable_settings = { anchor: 'today' };

export default function MainTabs() {
  useLocale();
  const { colors } = useAppTheme();
  return <Tabs backBehavior="initialRoute" screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.accent, tabBarInactiveTintColor: colors.secondary, tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border, minHeight: 72, paddingTop: 8 }, tabBarLabelStyle: { fontSize: 12, fontWeight: '600' } }}>
    <Tabs.Screen name="today" options={{ title: c.today, tabBarAccessibilityLabel: c.today, tabBarIcon: ({ color }) => <Icon name="home" color={color} /> }} />
    <Tabs.Screen name="shopping" options={{ title: c.shopping, tabBarAccessibilityLabel: c.shopping, tabBarIcon: ({ color }) => <Icon name="bag" color={color} /> }} />
    <Tabs.Screen name="tasks" options={{ title: c.tasks, tabBarAccessibilityLabel: c.tasks, tabBarIcon: ({ color }) => <Icon name="check" color={color} /> }} />
    <Tabs.Screen name="settings" options={{ title: c.settings, tabBarAccessibilityLabel: c.settings, tabBarIcon: ({ color }) => <Icon name="settings" color={color} /> }} />
  </Tabs>;
}
