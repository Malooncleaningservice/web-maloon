import { tr } from '../lib/i18n.ts';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { Entry } from '@/components/entry';
import { Button, ErrorText, Field } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useSession } from '@/lib/session';
import { c } from '@/lib/theme';

export default function SignIn() {
  const { state, refresh } = useSession();
  const [withCode, setWithCode] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const notice = state.status === 'signedOut' ? state.notice : undefined;

  async function submit() {
    setError('');
    setBusy(true);
    try {
      if (withCode) await api.signInWithCode(code.trim().toUpperCase());
      else await api.signIn(email.trim(), password);
      await refresh();
    } catch (e) {
      const refused = withCode && e instanceof ApiError && e.status === 401;
      setError(refused ? tr('That code didn’t work. Check it with the office.') : (e as Error).message);
    }
    setBusy(false);
  }

  const ready = withCode ? code.trim() : email.trim() && password;
  return (
    <Entry title="Indigo" intro={withCode ? tr('Enter the code the office gave you. It starts with MLN.') : tr('Sign in to see your jobs.')}>
      {withCode ? (
        <Field key="code" label={tr('Sign-in code')} value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} />
      ) : (
        <>
          <Field label={tr('Email')} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username" autoComplete="email" />
          <Field label={tr('Password')} value={password} onChangeText={setPassword} secureTextEntry textContentType="password" autoComplete="current-password" onSubmitEditing={() => ready && submit()} />
        </>
      )}
      <ErrorText text={error || (busy ? '' : notice ?? '')} />
      <Button label={tr('Sign in')} busy={busy} disabled={!ready} kind={ready ? 'primary' : 'blocked'} onPress={submit} />
      <Pressable accessibilityRole="button" onPress={() => { setWithCode(!withCode); setError(''); }} style={{ minHeight: 48, justifyContent: 'center', alignItems: 'center' }}>
        <Text style={{ fontSize: 17, fontWeight: '600', color: c.primary }}>{withCode ? tr('Use email and password') : tr('First time? Use a sign-in code')}</Text>
      </Pressable>
    </Entry>
  );
}
