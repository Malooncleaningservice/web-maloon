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
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter your email address.');
    if (password.length < 8) return setError('Use at least 8 characters for your password.');
    if (password !== again) return setError('The two passwords don’t match.');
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
    <Entry title={name ? `Welcome, ${name}` : 'Welcome'} intro="Choose the email and password you’ll sign in with from now on.">
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username" autoComplete="email" />
      <Field label="Password, at least 8 characters" value={password} onChangeText={setPassword} secureTextEntry textContentType="newPassword" autoComplete="new-password" />
      <Field label="Password again" value={again} onChangeText={setAgain} secureTextEntry textContentType="newPassword" autoComplete="new-password" />
      <ErrorText text={error} />
      <Button label="Save and continue" busy={busy} onPress={submit} />
      <Button kind="quiet" label="Sign out" disabled={busy} onPress={() => signOut().catch((e: Error) => setError(e.message))} />
    </Entry>
  );
}
