import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from './ui';
import { c } from '@/lib/theme';

/** The page behind sign-in and account setup. */
export function Entry({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  const { top, bottom } = useSafeAreaInsets();
  const small = useWindowDimensions().height < 700; // so the keyboard leaves the button in view
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.ground }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: top + (small ? 12 : 72), paddingBottom: bottom + 28, paddingHorizontal: 16, gap: small ? 12 : 16 }}>
        <View style={{ paddingHorizontal: 4, marginBottom: 8, gap: 6 }}>
          <Text accessibilityRole="header" style={t.title}>{title}</Text>
          <Text style={[t.body, { color: c.muted }]}>{intro}</Text>
        </View>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
