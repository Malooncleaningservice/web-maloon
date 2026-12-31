import { tr } from '../lib/i18n.ts';
import { useState } from 'react';
import { Entry } from '@/components/entry';
import { Button, ErrorText, Field } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';

export default function SignIn() {
  const { state, refresh } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const notice = state.status === 'signedOut' ? state.notice : undefined;
  const ready = !!email.trim() && !!password;

  async function submit() {
    setError('');
    setBusy(true);
    try {
      await api.signIn(email.trim(), password);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <Entry title="Indigo Admin" intro={tr('Sign in with the email and password you use on the Indigo website.')}>
      <Field label={tr('Email')} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username" autoComplete="email" />
      <Field label={tr('Password')} value={password} onChangeText={setPassword} secureTextEntry textContentType="password" autoComplete="current-password" onSubmitEditing={() => ready && submit()} />
      <ErrorText text={error || (busy ? '' : notice ?? '')} />
      <Button label={tr('Sign in')} busy={busy} disabled={!ready} kind={ready ? 'primary' : 'blocked'} onPress={submit} />
    </Entry>
  );
}
