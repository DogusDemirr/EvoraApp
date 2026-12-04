import { useLocale } from '../../i18n/runtime';
import { Tabs } from 'expo-router';
import { Icon } from '../../components/ui';
import { useAppTheme } from '../../theme/useAppTheme';
import { copy as c } from '../../i18n';
import { useEffect } from 'react';
import { flow } from '../../diagnostics/flow';

export const unstable_settings = { anchor: 'today' };

export default function MainTabs() {
  useLocale();
  const { colors } = useAppTheme();
  useEffect(() => { flow.emit('navigation.tabs.ready', { count: 5 }); }, []);
  return <Tabs backBehavior="initialRoute" screenOptions={{ headerShown: false, tabBarLabelPosition: 'below-icon', tabBarActiveTintColor: colors.accent, tabBarInactiveTintColor: colors.secondary, tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border, minHeight: 72, paddingTop: 8 }, tabBarItemStyle: { minWidth: 0 }, tabBarLabelStyle: { fontSize: 11, fontWeight: '600', textAlign: 'center' } }}>
    <Tabs.Screen name="today" options={{ tabBarButtonTestID: 'tab-today', title: c.today, tabBarAccessibilityLabel: c.today, tabBarIcon: ({ color }) => <Icon name="home" color={color} /> }} />
    <Tabs.Screen name="shopping" options={{ tabBarButtonTestID: 'tab-shopping', title: c.shopping, tabBarAccessibilityLabel: c.shopping, tabBarIcon: ({ color }) => <Icon name="bag" color={color} /> }} />
    <Tabs.Screen name="tasks" options={{ tabBarButtonTestID: 'tab-tasks', title: c.tasks, tabBarAccessibilityLabel: c.tasks, tabBarIcon: ({ color }) => <Icon name="check" color={color} /> }} />
    <Tabs.Screen name="finance" options={{ tabBarButtonTestID: 'tab-finance', title: c.finance, tabBarAccessibilityLabel: c.finance, tabBarIcon: ({ color }) => <Icon name="chart" color={color} /> }} />
    <Tabs.Screen name="more" options={{ tabBarButtonTestID: 'tab-more', title: c.more, tabBarAccessibilityLabel: c.more, tabBarIcon: ({ color }) => <Icon name="settings" color={color} /> }} />
  </Tabs>;
}
