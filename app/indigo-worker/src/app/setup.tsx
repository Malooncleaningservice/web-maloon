import { tr } from '../lib/i18n.ts';
import { useState } from 'react';
import { Entry } from '@/components/entry';
import { Button, ErrorText, Field } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';

export default function Setup() {
  const { state, refresh, signOut } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const name = state.status === 'setup' ? state.user.worker?.firstName : '';

  async function submit() {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError(tr('Enter your email address.'));
    if (password.length < 8) return setError(tr('Use at least 8 characters for your password.'));
    if (password !== again) return setError(tr('The two passwords don’t match.'));
    setError('');
    setBusy(true);
    try {
      await api.finishSetup(email.trim(), password);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <Entry title={name ? tr('Welcome, {name}', { name }) : tr('Welcome')} intro={tr('Choose the email and password you’ll sign in with from now on.')}>
      <Field label={tr('Email')} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username" autoComplete="email" />
      <Field label={tr('Password, at least 8 characters')} value={password} onChangeText={setPassword} secureTextEntry textContentType="newPassword" autoComplete="new-password" />
      <Field label={tr('Password again')} value={again} onChangeText={setAgain} secureTextEntry textContentType="newPassword" autoComplete="new-password" />
      <ErrorText text={error} />
      <Button label={tr('Save and continue')} busy={busy} onPress={submit} />
      <Button kind="quiet" label={tr('Sign out')} disabled={busy} onPress={() => signOut().catch((e: Error) => setError(e.message))} />
    </Entry>
  );
}
