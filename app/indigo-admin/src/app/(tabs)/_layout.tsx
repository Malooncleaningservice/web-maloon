import { tr } from '../../lib/i18n.ts';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/icons';
import { useAlerts } from '@/lib/alerts';
import { c } from '@/lib/theme';

export default function TabLayout() {
  useAlerts();
  const bottom = useSafeAreaInsets().bottom;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.heading,
        tabBarInactiveTintColor: c.tabIdle,
        tabBarStyle: { backgroundColor: c.card, borderTopColor: c.border, height: 58 + bottom, paddingTop: 4 },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600', lineHeight: 16 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: tr('Today'), tabBarIcon: ({ color }) => <Icon name="today" color={String(color)} /> }} />
      <Tabs.Screen name="schedule" options={{ title: tr('Schedule'), tabBarIcon: ({ color }) => <Icon name="calendar" color={String(color)} /> }} />
      <Tabs.Screen name="quotes" options={{ title: tr('Quotes'), tabBarIcon: ({ color }) => <Icon name="quote" color={String(color)} /> }} />
      <Tabs.Screen name="crew" options={{ title: tr('Crew'), tabBarIcon: ({ color }) => <Icon name="crew" color={String(color)} /> }} />
    </Tabs>
  );
}
