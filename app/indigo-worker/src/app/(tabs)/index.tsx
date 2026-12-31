import { tr, locale } from '../../lib/i18n.ts';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { JobList } from '@/components/job-list';
import { Button, Empty, Group, Loading, Page, StaleNotice } from '@/components/ui';
import { api } from '@/lib/api';
import { crewLabel, groupJobs, hasTime, formatTime, progress, whenLabel, dayOffset } from '@/lib/jobs';
import { openDirections } from '@/lib/maps';
import { useWorker } from '@/lib/session';
import { c } from '@/lib/theme';
import type { Job } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

export default function Today() {
  const { firstName, workerId } = useWorker();
  const { data: jobs, error, reload, refreshing, pull } = useLoad(api.jobs);
  const now = new Date();
  const date = now.toLocaleDateString(locale(), { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <Page title={firstName || tr('Today')} above={date} onRefresh={pull} refreshing={refreshing}>
      {jobs ? <><StaleNotice error={error} /><Day jobs={jobs} now={now} workerId={workerId} /></> : <Loading error={error} onRetry={reload} />}
    </Page>
  );
}

function Day({ jobs, now, workerId }: { jobs: Job[]; now: Date; workerId: string }) {
  const g = groupJobs(jobs, now);
  const finishedToday = g.today.some((j) => j.status === 'completed');
  return (
    <>
      {g.current ? <CurrentJob job={g.current} now={now} workerId={workerId} /> : (
        <View style={s.free}><Text style={s.freeText}>{finishedToday ? tr('You’re done for today.') : tr('No jobs today.')}</Text></View>
      )}
      {g.laterToday.length > 0 ? (
        <Group title={tr('Also today')}><JobList jobs={g.laterToday} /></Group>
      ) : (
        <Group title={tr('Next job')}>
          {g.upcoming.length > 0 ? <JobList jobs={g.upcoming.slice(0, 1)} /> : <Empty text={tr('Nothing else scheduled yet.')} />}
        </Group>
      )}
    </>
  );
}

function CurrentJob({ job, now, workerId }: { job: Job; now: Date; workerId: string }) {
  const active = job.status === 'in_progress';
  const p = progress(job);
  const start = job.scheduledDate ? new Date(job.scheduledDate) : null;
  const next = start && dayOffset(start, now) === 0 && hasTime(start) ? tr('Next, at {time}', { time: formatTime(start) }) : tr('Not started, {when}', { when: whenLabel(job, now) });
  const crew = crewLabel(job, workerId);
  return (
    <View style={s.hero}>
      <View>
        <Text style={s.heroLabel}>{active ? tr('In progress') : next}</Text>
        <Text style={s.heroTitle}>{job.clientName}</Text>
        <Text style={s.heroSub}>{job.address}</Text>
        <Text style={s.heroSub}>{crew[0].toUpperCase() + crew.slice(1)}</Text>
      </View>
      {active && p.total > 0 ? (
        <View style={{ gap: 8 }}>
          <View style={s.track}><View style={[s.fill, { width: `${(100 * p.done) / p.total}%` }]} /></View>
          <Text style={{ color: '#ffffff', fontSize: 15, lineHeight: 20 }}>{tr('{done} of {total} tasks done', { done: p.done, total: p.total })}</Text>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Button kind="onDark" label={active ? tr('Continue job') : tr('See the job')} style={{ flexGrow: 1 }} onPress={() => router.push(`/job/${job.id}`)} />
        <Button kind="onDarkQuiet" label={tr('Directions')} onPress={() => openDirections(job.address)} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  hero: { backgroundColor: c.heading, borderRadius: 20, padding: 20, gap: 18 },
  heroLabel: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: c.onDark },
  heroTitle: { fontSize: 26, lineHeight: 32, fontWeight: '800', letterSpacing: -0.3, color: '#ffffff', marginVertical: 4 },
  heroSub: { fontSize: 16, lineHeight: 22, color: c.onDark },
  track: { height: 8, borderRadius: 4, backgroundColor: c.muted, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: '#ffffff' },
  free: { backgroundColor: c.doneBg, borderRadius: 20, padding: 20 },
  freeText: { fontSize: 20, lineHeight: 27, fontWeight: '700', color: c.doneInk },
});
