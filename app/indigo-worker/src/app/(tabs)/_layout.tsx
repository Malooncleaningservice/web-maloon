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
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.tabIdle,
        tabBarStyle: { backgroundColor: c.card, borderTopColor: c.border, height: 58 + bottom, paddingTop: 4 },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600', lineHeight: 16 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: tr('Today'), tabBarIcon: ({ color }) => <Icon name="home" color={String(color)} /> }} />
      <Tabs.Screen name="jobs" options={{ title: tr('Jobs'), tabBarIcon: ({ color }) => <Icon name="list" color={String(color)} /> }} />
      <Tabs.Screen name="profile" options={{ title: tr('Profile'), tabBarIcon: ({ color }) => <Icon name="person" color={String(color)} /> }} />
    </Tabs>
  );
}
