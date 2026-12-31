import { tr } from '../lib/i18n.ts';
import { createContext, type ReactNode, use, useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, Pressable, type PressableProps, RefreshControl, ScrollView, type StyleProp,
  StyleSheet, Text, TextInput, type TextInputProps, View, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { c } from '@/lib/theme';

export const t = StyleSheet.create({
  title: { fontSize: 32, lineHeight: 38, fontWeight: '800', letterSpacing: -0.5, color: c.heading },
  heading: { fontSize: 17, lineHeight: 23, fontWeight: '700', color: c.heading },
  body: { fontSize: 17, lineHeight: 23, color: c.ink },
  sub: { fontSize: 14, lineHeight: 19, color: c.muted },
  card: { backgroundColor: c.card, borderRadius: 16, overflow: 'hidden' },
});

const BUTTONS = {
  primary: { bg: c.primary, ink: '#ffffff' },
  done: { bg: c.done, ink: '#ffffff' },
  quiet: { bg: c.card, ink: c.heading },
  blocked: { bg: c.line, ink: c.muted },
  onDark: { bg: '#ffffff', ink: c.heading },
  onDarkQuiet: { bg: c.primaryDark, ink: '#ffffff' },
};

export function Button({ label, kind = 'primary', busy, style, disabled, ...rest }: Omit<PressableProps, 'style' | 'children'> & {
  label: string; kind?: keyof typeof BUTTONS; busy?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const { bg, ink } = BUTTONS[kind];
  return (
    <Pressable
      accessibilityRole="button" accessibilityState={{ busy: !!busy, disabled: !!disabled || !!busy }} disabled={disabled || busy}
      style={({ pressed }) => [s.button, { backgroundColor: bg, opacity: pressed ? 0.8 : 1 }, style]} {...rest}
    >
      {busy ? <ActivityIndicator color={ink} accessibilityLabel={label} /> : <Text style={[s.buttonText, { color: ink }]}>{label}</Text>}
    </Pressable>
  );
}

/** A scrolling page with the title at the top, clear of the notch. */
export function Page({ children, title, above, onRefresh, refreshing = false }: {
  children: ReactNode; title: string; above?: string; onRefresh?: () => void; refreshing?: boolean;
}) {
  const top = useSafeAreaInsets().top;
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled" // also covers sheets opened from the page: one tap saves, not two
      style={{ backgroundColor: c.ground }} contentContainerStyle={{ paddingTop: top + 16, paddingHorizontal: 16, paddingBottom: 28, gap: 20 }}
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.primary} /> : undefined}
    >
      <View style={{ paddingHorizontal: 4 }}>
        {above ? <Text style={[t.sub, { fontWeight: '600' }]}>{above}</Text> : null}
        <Text accessibilityRole="header" style={t.title}>{title}</Text>
      </View>
      {children}
    </ScrollView>
  );
}

export function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <View style={{ paddingHorizontal: 4 }}>
        <Text accessibilityRole="header" style={t.heading}>{title}</Text>
        {hint ? <Text style={[t.sub, { marginTop: 2 }]}>{hint}</Text> : null}
      </View>
      {children}
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  return <View style={[t.card, { padding: 18 }]}><Text style={[t.body, { color: c.muted }]}>{text}</Text></View>;
}

/** What shows before anything has loaded: a spinner, or the problem and a way to try again. */
export function Loading({ error, onRetry }: { error: string; onRetry: () => void }) {
  if (!error) return <ActivityIndicator color={c.primary} style={{ marginTop: 40 }} accessibilityLabel={tr('Loading')} />;
  return (
    <View style={[t.card, { padding: 18, gap: 14 }]}>
      <Text style={t.body}>{error}</Text>
      <Button label={tr('Try again')} onPress={onRetry} />
    </View>
  );
}

/** Shown above content that is still on screen but could not be refreshed. */
export function StaleNotice({ error }: { error: string }) {
  if (!error) return null;
  return <View accessibilityRole="alert" style={s.notice}><Text style={s.noticeText}>{error} {tr('You may be seeing older information.')}</Text></View>;
}

export function ErrorText({ text }: { text: string }) {
  return text ? <Text accessibilityRole="alert" style={{ fontSize: 16, lineHeight: 22, color: c.error, paddingHorizontal: 4 }}>{text}</Text> : null;
}

export function Field({ label, ...rest }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={[t.sub, { fontSize: 15, paddingHorizontal: 4 }]}>{label}</Text>
      <TextInput accessibilityLabel={label} style={s.input} {...rest} />
    </View>
  );
}

const ToastContext = createContext<(message: string) => void>(() => {});
export const useToast = () => use(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const bottom = useSafeAreaInsets().bottom;
  const show = useCallback((m: string) => {
    clearTimeout(timer.current);
    setMessage(m);
    AccessibilityInfo.announceForAccessibility(m);
    timer.current = setTimeout(() => setMessage(''), 3500);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <ToastContext value={show}>
      {children}
      {message ? (
        <View pointerEvents="none" style={[s.toast, { bottom: bottom + 88 }]}><Text style={s.toastText}>{message}</Text></View>
      ) : null}
    </ToastContext>
  );
}

const s = StyleSheet.create({
  button: { minHeight: 52, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 17, lineHeight: 23, fontWeight: '700', textAlign: 'center' },
  input: { minHeight: 54, borderWidth: 1, borderColor: c.ring, borderRadius: 12, paddingHorizontal: 14, fontSize: 18, backgroundColor: '#ffffff', color: c.ink },
  notice: { backgroundColor: c.attentionBg, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 16 },
  noticeText: { fontSize: 16, lineHeight: 22, color: c.attentionInk },
  toast: { position: 'absolute', left: 16, right: 16, backgroundColor: c.ink, borderRadius: 14, paddingVertical: 14, paddingHorizontal: 16 },
  toastText: { color: '#ffffff', fontSize: 16, lineHeight: 22 },
});
