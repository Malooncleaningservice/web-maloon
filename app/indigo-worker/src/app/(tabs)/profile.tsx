import { tr } from '../../lib/i18n.ts';
import { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Linking, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, ErrorText, Field, Group, Loading, Page, StaleNotice, t, useToast } from '@/components/ui';
import { useAlertsOff } from '@/lib/alerts';
import { api } from '@/lib/api';
import { useSession, useWorker } from '@/lib/session';
import { c } from '@/lib/theme';
import type { ProfileChange, WorkerProfile } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

type Key = 'phone' | 'email' | 'firstName' | 'lastName';
const FIELDS: Record<Key, { label: string; approval: boolean }> = {
  phone: { label: 'Phone', approval: false },
  email: { label: 'Email', approval: false },
  firstName: { label: 'First name', approval: true },
  lastName: { label: 'Last name', approval: true },
};

export default function Profile() {
  const me = useWorker();
  const { signOut } = useSession();
  const toast = useToast();
  const [editing, setEditing] = useState<Key | null>(null);
  const alertsOff = useAlertsOff();
  const [leaving, setLeaving] = useState(false);
  const load = useCallback(async () => {
    const [profile, changes] = await Promise.all([api.profile(), api.profileChanges()]);
    return { profile, changes };
  }, []);
  const { data, error, reload, refreshing, pull } = useLoad(load);
  const name = data ? `${data.profile.firstName} ${data.profile.lastName}` : `${me.firstName} ${me.lastName}`;

  async function leave() {
    setLeaving(true);
    try {
      await signOut();
    } catch (e) {
      setLeaving(false);
      toast((e as Error).message);
    }
  }

  return (
    <Page title={name.trim()} onRefresh={pull} refreshing={refreshing}>
      {data ? (
        <>
          <StaleNotice error={error} />
          <Group title={tr('Contact')} hint={tr('Changes save right away.')}>
            <Rows keys={['phone', 'email']} {...data} onEdit={setEditing} />
          </Group>
          <Group title={tr('Legal name')} hint={tr('The office approves changes to your name.')}>
            <Rows keys={['firstName', 'lastName']} {...data} onEdit={setEditing} />
          </Group>
        </>
      ) : <Loading error={error} onRetry={reload} />}
      {alertsOff ? (
        <View style={[t.card, { padding: 16, gap: 14 }]}>
          <Text style={t.body}>{tr('Alerts are off, so you won’t hear about new or changed jobs.')}</Text>
          <Button kind="quiet" label={tr('Turn on in Settings')} onPress={() => Linking.openSettings()} />
        </View>
      ) : null}
      <Button kind="quiet" label={tr('Sign out')} busy={leaving} onPress={leave} />
      {editing && data ? (
        <Edit
          field={editing} profile={data.profile} onClose={() => setEditing(null)}
          onSaved={(message) => { setEditing(null); toast(message); reload(); }}
        />
      ) : null}
    </Page>
  );
}

function Rows({ keys, profile, changes, onEdit }: { keys: Key[]; profile: WorkerProfile; changes: ProfileChange[]; onEdit: (k: Key) => void }) {
  return (
    <View style={t.card}>
      {keys.map((key, i) => {
        const waiting = changes.find((x) => x.field === key && x.status === 'pending');
        const latest = changes.find((x) => x.field === key); // newest first
        const label = tr(FIELDS[key].label);
        return (
          <Pressable
            key={key} accessibilityRole="button" disabled={!!waiting} onPress={() => onEdit(key)}
            accessibilityLabel={`${label}, ${profile[key] || tr('Not set')}. ${waiting ? tr('Waiting for approval: {value}', { value: waiting.newValue }) : tr('Change')}`}
            style={({ pressed }) => [s.row, { borderTopWidth: i ? 1 : 0, backgroundColor: pressed ? c.line : c.card }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={t.sub}>{label}</Text>
              <Text style={[t.body, { fontWeight: '600' }]}>{profile[key] || tr('Not set')}</Text>
              {waiting ? <Text style={s.waiting}>{tr('Waiting for approval: {value}', { value: waiting.newValue })}</Text> : null}
              {latest?.status === 'rejected' ? <Text style={s.waiting}>{tr('The office declined: {value}', { value: latest.newValue })}</Text> : null}
            </View>
            {waiting ? null : <Text style={s.change}>{tr('Change')}</Text>}
          </Pressable>
        );
      })}
    </View>
  );
}

function Edit({ field, profile, onClose, onSaved }: { field: Key; profile: WorkerProfile; onClose: () => void; onSaved: (message: string) => void }) {
  const { approval } = FIELDS[field];
  const label = tr(FIELDS[field].label);
  const [value, setValue] = useState(profile[field] ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const bottom = useSafeAreaInsets().bottom;

  async function save() {
    const next = value.trim();
    if (next === (profile[field] ?? '')) return onClose();
    if (!next && approval) return setError(tr('{field} can’t be empty.', { field: label }));
    setBusy(true);
    try {
      if (field === 'firstName' || field === 'lastName') {
        await api.requestChange(field, profile[field], next);
        onSaved(tr('Request sent to the office.'));
      } else {
        await api.saveContact({ phone: profile.phone, email: profile.email, notes: profile.notes, [field]: next || null });
        onSaved(tr('Saved.'));
      }
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.backdrop}>
        <View style={[s.sheet, { paddingBottom: bottom + 16 }]}>
          <View style={{ paddingHorizontal: 4 }}>
            <Text accessibilityRole="header" style={s.sheetTitle}>{tr('Change {field}', { field: label.toLowerCase() })}</Text>
            <Text style={[t.sub, { fontSize: 16, lineHeight: 22 }]}>{approval ? tr('The office has to approve this first.') : tr('The office will see the new one.')}</Text>
          </View>
          <Field
            label={label} value={value} onChangeText={setValue} autoFocus autoCorrect={false}
            autoCapitalize={approval ? 'words' : 'none'} keyboardType={field === 'phone' ? 'phone-pad' : field === 'email' ? 'email-address' : 'default'}
          />
          <ErrorText text={error} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button kind="quiet" label={tr('Cancel')} style={{ flex: 1 }} disabled={busy} onPress={onClose} />
            <Button label={approval ? tr('Send request') : tr('Save')} style={{ flex: 1 }} busy={busy} onPress={save} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  row: { minHeight: 64, paddingVertical: 10, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopColor: c.line },
  waiting: { fontSize: 14, lineHeight: 19, fontWeight: '600', color: c.attention },
  change: { fontSize: 15, fontWeight: '700', color: c.primary },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(13, 17, 56, 0.55)' },
  sheet: { backgroundColor: c.ground, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 22, paddingHorizontal: 16, gap: 16 },
  sheetTitle: { fontSize: 22, lineHeight: 28, fontWeight: '800', color: c.heading },
});
