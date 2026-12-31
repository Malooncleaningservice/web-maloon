import { tr, locale } from '../../lib/i18n.ts';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { DateSheet, movedMessage } from '@/components/sheets';
import { Button, Empty, Group, Loading, Page, StaleNotice, t, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { addDays, bands, chartHours, dayKey, fromDayKey, hoursLabel, placeBlocks, timeLabel, weekStart } from '@/lib/schedule';
import { c } from '@/lib/theme';
import type { DayWorker, JobStatus, JobSummary } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

const BLOCK = { width: 96, height: 46 };
const BLOCK_COLOR: Record<JobStatus, string> = { pending: c.primary, in_progress: c.heading, completed: c.done, cancelled: c.tabIdle };

export default function Schedule() {
  const [day, setDay] = useState(() => dayKey(new Date()));
  const monday = dayKey(weekStart(fromDayKey(day)));
  const load = useCallback(
    () => Promise.all([api.week(monday), api.undatedJobs()]).then(([week, undated]) => ({ week, undated })),
    [monday],
  );
  const { data, error, reload, refreshing, pull } = useLoad(load);
  const [dating, setDating] = useState<JobSummary | null>(null);
  const toast = useToast();

  const first = fromDayKey(monday);
  const move = (days: number) => setDay(dayKey(addDays(fromDayKey(day), days)));
  const week = data?.week.date === monday ? data.week : null; // not the week shown before
  const jobsOn = (key: string) => (week?.days?.find((d) => d.date === key)?.jobs ?? []).filter((j) => j.status !== 'cancelled');
  const jobs = jobsOn(day);

  return (
    <Page title={tr('Schedule')} above={tr('{from} to {to}', { from: monthDay(first), to: monthDay(addDays(first, 6)) })} onRefresh={pull} refreshing={refreshing}>
      <View style={s.weekNav}>
        <Button kind="quiet" label={tr('Previous')} accessibilityLabel={tr('Previous week')} style={s.navButton} onPress={() => move(-7)} />
        <Button kind="quiet" label={tr('Today')} style={s.navButton} onPress={() => setDay(dayKey(new Date()))} />
        <Button kind="quiet" label={tr('Next')} accessibilityLabel={tr('Next week')} style={s.navButton} onPress={() => move(7)} />
      </View>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {Array.from({ length: 7 }, (_, i) => addDays(first, i)).map((d) => {
          const key = dayKey(d);
          const on = key === day;
          const n = jobsOn(key).length;
          const ink = { color: on ? '#ffffff' : c.heading };
          const count = n === 0 ? tr('none') : n === 1 ? tr('1 job') : tr('{n} jobs', { n });
          return (
            <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${d.toLocaleDateString(locale(), { weekday: 'long', month: 'long', day: 'numeric' })}, ${week ? count : ''}`} onPress={() => setDay(key)} style={[s.day, { backgroundColor: on ? c.heading : c.card }]}>
              <Text maxFontSizeMultiplier={1.15} style={[s.weekday, ink]}>{d.toLocaleDateString(locale(), { weekday: 'short' })}</Text>
              <Text maxFontSizeMultiplier={1.15} style={[s.date, ink]}>{d.getDate()}</Text>
              <Text maxFontSizeMultiplier={1.15} style={[s.count, ink]}>{week ? count : ' '}</Text>
            </Pressable>
          );
        })}
      </View>
      {!week ? <Loading error={error} onRetry={reload} /> : (
        <>
          <StaleNotice error={error} />
          {jobs.length > 0 ? <DayChart jobs={jobs} workers={week.workers} day={fromDayKey(day)} /> : <Empty text={tr('Nothing is scheduled this day.')} />}
          {data!.undated.length > 0 ? (
            <Group title={tr('Needs a date')}>
              <View style={t.card}>
                {data!.undated.map((job, i) => (
                  <View key={job.id} style={[s.undated, { borderTopWidth: i ? 1 : 0 }]}>
                    <Pressable accessibilityRole="button" onPress={() => router.push(`/job/${job.id}`)} style={{ flex: 1, minHeight: 44, justifyContent: 'center' }}>
                      <Text style={[t.body, { fontWeight: '600' }]}>{job.clientName}</Text>
                      <Text style={t.sub}>{job.address}</Text>
                    </Pressable>
                    <Button kind="soft" label={tr('Set date')} accessibilityLabel={tr('Set date: {client}', { client: job.clientName })} style={{ minHeight: 44, paddingVertical: 8 }} onPress={() => setDating(job)} />
                  </View>
                ))}
              </View>
            </Group>
          ) : null}
        </>
      )}
      {dating ? (
        <DateSheet job={dating} onClose={() => setDating(null)} onSaved={(warnings) => { toast(movedMessage(dating, warnings)); setDating(null); reload(); }} />
      ) : null}
    </Page>
  );
}

function monthDay(d: Date): string {
  return d.toLocaleDateString(locale(), { month: 'long', day: 'numeric' });
}

/** One row for each person: when they are available, and the jobs they have, at their start times. */
function DayChart({ jobs, workers, day }: { jobs: JobSummary[]; workers: DayWorker[]; day: Date }) {
  const width = useWindowDimensions().width - 32 - 28; // page and card padding
  const range = chartHours(jobs, workers, day, BLOCK.width / width);
  const unassigned = jobs.filter((j) => j.assignments.length === 0);
  const step = range.to - range.from > 12 ? 3 : 2;
  const hours = Array.from({ length: Math.ceil((range.to - range.from) / step) }, (_, i) => range.from + i * step).filter((h) => h < 24);
  const firstPm = hours.find((h) => h >= 12);

  const row = (key: string, name: string, info: string, rowJobs: { job: JobSummary; at: string }[], worker?: DayWorker) => {
    const blocks = placeBlocks(rowJobs.map((x) => ({ jobId: x.job.id, at: new Date(x.at) })), range, width, BLOCK.width);
    const rows = Math.max(1, ...blocks.map((b) => b.row + 1));
    return (
      <View key={key} style={{ gap: 5 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <Text style={{ fontSize: 15, lineHeight: 20, fontWeight: '600', color: worker ? c.ink : c.attention }}>{name}</Text>
          <Text style={[t.sub, { fontSize: 13, lineHeight: 20 }]}>{info}</Text>
        </View>
        <View style={[s.lane, { height: rows * (BLOCK.height + 2) - 2, backgroundColor: worker ? c.lane : c.attentionBg }]}>
          {worker ? bands(worker, day, range).map((b) => <View key={b.left} style={[s.band, { left: b.left * width, width: b.width * width }]} />) : null}
          {blocks.map((b) => {
            const { job, at } = rowJobs.find((x) => x.job.id === b.jobId)!;
            return (
              <Pressable
                key={b.jobId} accessibilityRole="button" accessibilityLabel={`${job.clientName}, ${timeLabel(at)}, ${name}`} onPress={() => router.push(`/job/${job.id}`)}
                style={({ pressed }) => [s.block, { left: b.x, top: b.row * (BLOCK.height + 2), backgroundColor: worker ? BLOCK_COLOR[job.status] : c.attention, opacity: pressed ? 0.8 : 1 }]}
              >
                <Text numberOfLines={1} style={s.blockText}>{timeLabel(at)}</Text>
                <Text numberOfLines={1} style={s.blockText}>{job.clientName}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  };

  return (
    <View style={{ gap: 10 }}>
      <View style={[t.card, { padding: 14, gap: 14 }]}>
        <View style={{ height: 16 }} accessible={false}>
          {hours.map((h) => (
            <Text key={h} style={[s.hour, { left: ((h - range.from) / (range.to - range.from)) * width }]}>
              {h % 12 || 12}{h === firstPm ? ' PM' : h === range.from ? ' AM' : ''}
            </Text>
          ))}
        </View>
        {unassigned.length > 0 ? row('none', tr('No one assigned'), '', unassigned.map((job) => ({ job, at: job.scheduledDate! }))) : null}
        {workers.map((w) => {
          const mine = jobs.filter((j) => j.assignments.some((a) => a.workerId === w.id))
            .map((job) => ({ job, at: w.assignments.find((a) => a.jobId === job.id)?.scheduledDate ?? job.scheduledDate! }));
          return row(w.id, `${w.firstName} ${w.lastName}`, hoursLabel(w, day), mine, w);
        })}
      </View>
      {workers.some((w) => hoursLabel(w, day)) ? <Text style={[t.sub, { paddingHorizontal: 4 }]}>{tr('The tinted band is when each person is available.')}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  weekNav: { flexDirection: 'row', gap: 8, marginTop: -4 },
  navButton: { flex: 1, minHeight: 44, paddingHorizontal: 6, paddingVertical: 8 },
  day: { flex: 1, height: 74, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  weekday: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  date: { fontSize: 19, lineHeight: 24, fontWeight: '700' },
  count: { fontSize: 11, lineHeight: 15 },
  hour: { position: 'absolute', fontSize: 12, lineHeight: 16, color: c.muted },
  lane: { borderRadius: 10, overflow: 'hidden' },
  band: { position: 'absolute', top: 0, bottom: 0, backgroundColor: c.band },
  block: { position: 'absolute', width: BLOCK.width, height: BLOCK.height, borderRadius: 10, paddingHorizontal: 7, justifyContent: 'center' },
  blockText: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: '#ffffff' },
  undated: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16, borderTopColor: c.line },
});
