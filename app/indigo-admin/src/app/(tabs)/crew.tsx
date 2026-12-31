import { tr } from '../../lib/i18n.ts';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/icons';
import { Button, Empty, Group, Loading, Page, StaleNotice, t, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { call } from '@/lib/open';
import { dayKey, timeLabel } from '@/lib/schedule';
import { c } from '@/lib/theme';
import type { DayAssignment, ProfileChange } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

const load = () => Promise.all([api.workers(), api.day(dayKey(new Date())), api.pendingChanges()])
  .then(([workers, today, changes]) => ({ workers: workers.filter((w) => w.status === 'active'), today, changes }));

export default function Crew() {
  const { data, error, reload, refreshing, pull } = useLoad(load);
  const [busy, setBusy] = useState('');
  const toast = useToast();
  if (!data) return <Page title={tr('Crew')} above=" "><Loading error={error} onRetry={reload} /></Page>;

  const jobsOf = (id: string) => data.today.workers.find((w) => w.id === id)?.assignments ?? [];
  const working = data.workers.filter((w) => jobsOf(w.id).some((a) => a.status === 'in_progress')).length;
  const names = data.changes.filter((x) => x.field === 'firstName' || x.field === 'lastName');
  // W-9 details are reviewed on the website, so each person gets one line here however many fields changed.
  const w9 = [...new Map(data.changes.filter((x) => x.field.startsWith('w9')).map((x) => [x.worker.id, x.worker])).values()];

  async function decide(change: ProfileChange, status: 'approved' | 'rejected') {
    setBusy(change.id);
    try {
      await api.decideChange(change.id, status);
      const name = change.worker.firstName;
      toast(status === 'approved' ? tr('Approved. {name} will see it in Indigo.', { name }) : tr('Declined. {name} will see it in Indigo.', { name }));
    } catch (e) {
      toast((e as Error).message);
    }
    await reload();
    setBusy('');
  }

  return (
    <Page title={tr('Crew')} above={tr('{n} of {total} on a job now', { n: working, total: data.workers.length })} onRefresh={pull} refreshing={refreshing}>
      <StaleNotice error={error} />
      {names.length + w9.length > 0 ? (
        <Group title={tr('Waiting on you')}>
          {names.map((x) => (
            <View key={x.id} style={[t.card, { padding: 16, gap: 14 }]}>
              <View style={{ gap: 4 }}>
                <Text style={[t.body, { fontWeight: '600' }]}>{x.field === 'firstName' ? tr('{name} wants to change their first name', { name: `${x.worker.firstName} ${x.worker.lastName}` }) : tr('{name} wants to change their last name', { name: `${x.worker.firstName} ${x.worker.lastName}` })}</Text>
                <Text style={s.change}>{tr('From {value}', { value: x.oldValue || x.worker[x.field as 'firstName' | 'lastName'] })}</Text>
                <Text style={s.change}>{tr('To')} <Text style={{ fontWeight: '700', color: c.ink }}>{x.newValue}</Text></Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button label={tr('Approve')} busy={busy === x.id} disabled={!!busy} style={{ flex: 1 }} onPress={() => decide(x, 'approved')} />
                <Button kind="quiet" label={tr('Decline')} disabled={!!busy} style={{ flex: 1 }} onPress={() => decide(x, 'rejected')} />
              </View>
            </View>
          ))}
          {w9.map((w) => <Empty key={w.id} text={tr('{name} changed their W-9 details. Review them on the Indigo website.', { name: `${w.firstName} ${w.lastName}` })} />)}
        </Group>
      ) : null}
      <Group title={tr('Everyone')}>
        {data.workers.length === 0 ? <Empty text={tr('No active workers yet. Add them on the Indigo website.')} /> : (
          <View style={t.card}>
            {data.workers.map((w, i) => (
              <View key={w.id} style={[s.person, { borderTopWidth: i ? 1 : 0 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[t.body, { fontWeight: '600' }]}>{w.firstName} {w.lastName}</Text>
                  <Text style={t.sub}>{nowLine(jobsOf(w.id))}</Text>
                  {!w.w9Reviewed ? <Text style={[t.sub, { fontWeight: '600', color: c.attention }]}>{tr('W-9 not reviewed')}</Text> : null}
                </View>
                {w.phone ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={tr('Call {name}', { name: `${w.firstName} ${w.lastName}` })} onPress={async () => { if (!(await call(w.phone!))) toast(tr('This device can’t make calls. The number is {phone}.', { phone: w.phone ?? '' })); }} style={({ pressed }) => [s.call, { opacity: pressed ? 0.7 : 1 }]}>
                    <Icon name="phone" color={c.heading} size={22} />
                  </Pressable>
                ) : null}
              </View>
            ))}
          </View>
        )}
      </Group>
    </Page>
  );
}

function nowLine(today: DayAssignment[]): string {
  const live = today.filter((a) => a.status !== 'cancelled');
  const current = live.find((a) => a.status === 'in_progress');
  if (current) return tr('At {client} now', { client: current.clientName });
  const next = live.filter((a) => a.status === 'pending').sort((a, b) => (a.scheduledDate ?? '').localeCompare(b.scheduledDate ?? ''))[0];
  if (next) {
    const time = timeLabel(next.scheduledDate);
    return tr('Next: {client}, {time}', { client: next.clientName, time: time === tr('Any time') ? time.toLowerCase() : time });
  }
  return live.length > 0 ? tr('Done for today') : tr('No jobs today');
}

const s = StyleSheet.create({
  change: { fontSize: 15, lineHeight: 22, color: c.muted },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingLeft: 16, paddingRight: 12, borderTopColor: c.line },
  call: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint },
});
