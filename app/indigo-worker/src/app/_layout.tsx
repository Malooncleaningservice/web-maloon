import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Loading, ToastProvider } from '@/components/ui';
import { SessionProvider, useSession } from '@/lib/session';
import { c } from '@/lib/theme';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <ToastProvider>
          <StatusBar style="auto" />
          <Screens />
        </ToastProvider>
      </SessionProvider>
    </SafeAreaProvider>
  );
}

function Screens() {
  const { state, refresh } = useSession();
  if (state.status === 'loading' || state.status === 'offline') {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 16, backgroundColor: c.ground }}>
        <Loading error={state.status === 'offline' ? state.message : ''} onRetry={refresh} />
      </View>
    );
  }
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.ground } }}>
      <Stack.Protected guard={state.status === 'signedIn'}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="job/[id]" />
        <Stack.Screen name="photo/[taskId]" options={{ presentation: 'fullScreenModal' }} />
      </Stack.Protected>
      <Stack.Protected guard={state.status === 'signedOut'}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
      <Stack.Protected guard={state.status === 'setup'}>
        <Stack.Screen name="setup" />
      </Stack.Protected>
    </Stack>
  );
}
