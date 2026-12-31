import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/icons';
import { AssignSheet } from '@/components/sheets';
import { Button, Empty, Group, Loading, Page, StaleNotice, t, useToast } from '@/components/ui';
import { useAlertsOff } from '@/lib/alerts';
import { api } from '@/lib/api';
import { crewLine, dayLabel, formatTime, inSentence, splitToday, taskCount, timeLabel, whenLabel } from '@/lib/schedule';
import { useMe, useSession } from '@/lib/session';
import { c } from '@/lib/theme';
import type { TodayJob } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

export default function Today() {
  const { data, error, reload, refreshing, pull } = useLoad(api.today);
  const { signOut } = useSession();
  const me = useMe();
  const toast = useToast();
  const alertsOff = useAlertsOff();
  const [assigning, setAssigning] = useState('');
  const now = new Date();

  if (!data) return <Page title="Today" above={longDate(now)}><Loading error={error} onRetry={reload} /></Page>;

  const { today, earlier, gaps } = splitToday(data.todayJobs, data.upcomingJobs, now);
  const finished = today.filter((j) => j.status === 'completed').length;
  const sheetJob = [...today, ...earlier].find((j) => j.id === assigning);
  return (
    <Page title="Today" above={longDate(now)} onRefresh={pull} refreshing={refreshing}>
      <StaleNotice error={error} />
      {gaps.length > 0 ? <Gap job={gaps[0]} more={gaps.length - 1} now={now} onChoose={() => setAssigning(gaps[0].id)} /> : null}
      {gaps.length === 0 && today.length > 0 ? <View style={s.covered}><Text style={s.coveredText}>Every job today has a worker.</Text></View> : null}
      <Group title="Jobs" note={today.length > 0 ? `${finished} of ${today.length} finished` : undefined}>
        {today.length > 0 ? <JobRows jobs={today} now={now} /> : <Empty text="Nothing is scheduled today." />}
      </Group>
      {earlier.length > 0 ? <Group title="Unfinished from earlier days"><JobRows jobs={earlier} now={now} withDay /></Group> : null}
      {alertsOff ? (
        <View style={[t.card, { padding: 16, gap: 14 }]}>
          <Text style={t.body}>Alerts are off, so you won’t hear when a job is finished or Ada changes something.</Text>
          <Button kind="quiet" label="Turn on in Settings" onPress={() => Linking.openSettings()} />
        </View>
      ) : null}
      <View style={s.account}>
        <Text style={[t.sub, { flex: 1 }]}>Signed in as {me?.displayName || me?.email}</Text>
        <Pressable accessibilityRole="button" onPress={() => signOut().catch((e: Error) => toast(e.message))} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={{ fontSize: 15, fontWeight: '600', color: c.primary }}>Sign out</Text>
        </Pressable>
      </View>
      {sheetJob ? <AssignSheet job={sheetJob} onChanged={reload} onClose={() => setAssigning('')} /> : null}
    </Page>
  );
}

function longDate(d: Date): string {
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

function Gap({ job, more, now, onChoose }: { job: TodayJob; more: number; now: Date; onChoose: () => void }) {
  return (
    <View style={s.gap}>
      <View style={{ gap: 6 }}>
        <Text style={s.gapTitle}>No one is assigned to {job.clientName}</Text>
        <Text style={s.gapSub}>{whenLabel(job.scheduledDate, now)}, {job.address}</Text>
        {more > 0 ? <Text style={s.gapSub}>{more} more {more === 1 ? 'job has' : 'jobs have'} no one assigned.</Text> : null}
      </View>
      <Button kind="onDark" label="Choose a worker" onPress={onChoose} />
    </View>
  );
}

function JobRows({ jobs, now, withDay }: { jobs: TodayJob[]; now: Date; withDay?: boolean }) {
  return (
    <View style={t.card}>
      {jobs.map((job, i) => {
        const p = taskCount(job.sections);
        const at = job.completedAt ? new Date(job.completedAt) : null;
        return (
          <Pressable key={job.id} accessibilityRole="button" onPress={() => router.push(`/job/${job.id}`)} style={({ pressed }) => [s.row, { borderTopWidth: i ? 1 : 0, backgroundColor: pressed ? c.line : c.card }]}>
            <Text maxFontSizeMultiplier={1.15} style={s.time}>{withDay ? new Date(job.scheduledDate!).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : timeLabel(job.scheduledDate)}</Text>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[t.body, { fontWeight: '600' }]}>{job.clientName}</Text>
              <Text style={[t.sub, job.assignments.length === 0 && { color: c.attention }]}>{crewLine(job)}</Text>
              {job.status === 'in_progress' ? (
                p.total > 0 ? (
                  <View style={s.progress}>
                    <View style={s.track}><View style={[s.fill, { width: `${(100 * p.done) / p.total}%` }]} /></View>
                    <Text style={t.sub}>{p.done} of {p.total} tasks</Text>
                  </View>
                ) : <Text style={t.sub}>In progress</Text>
              ) : null}
              {job.status === 'completed' ? <Text style={[t.sub, { fontWeight: '600', color: c.done }]}>{at ? `Finished ${dayLabel(at, now) === 'Today' ? '' : `${inSentence(dayLabel(at, now))} `}at ${formatTime(at)}` : 'Finished'}</Text> : null}
            </View>
            <View style={{ height: 23, justifyContent: 'center' }}><Icon name="forward" color={c.ring} size={16} weight={2.2} /></View>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  gap: { backgroundColor: c.heading, borderRadius: 20, padding: 20, gap: 18 },
  gapTitle: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: '#ffffff' },
  gapSub: { fontSize: 15, lineHeight: 21, color: c.onDark },
  covered: { backgroundColor: c.doneBg, borderRadius: 16, paddingVertical: 16, paddingHorizontal: 18 },
  coveredText: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: c.doneInk },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 14, paddingLeft: 16, paddingRight: 14, borderTopColor: c.line },
  time: { width: 74, fontSize: 15, lineHeight: 23, fontWeight: '700', color: c.heading, fontVariant: ['tabular-nums'] },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  track: { flex: 1, height: 6, borderRadius: 3, backgroundColor: c.line, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: c.primary },
  account: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4 },
});
