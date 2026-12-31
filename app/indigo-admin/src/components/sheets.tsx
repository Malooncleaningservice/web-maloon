import { tr, locale } from '../lib/i18n.ts';
import { useCallback, useRef, useState } from 'react';
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, View } from 'react-native';
import { Icon } from './icons';
import { Button, ErrorText, Loading, Sheet, t } from './ui';
import { api } from '@/lib/api';
import { addDays, canTake, dayKey, dayLabel, dayOffset, formatTime, hasTime, inSentence, plainWarning, timeChoices, whenLabel } from '@/lib/schedule';
import { c } from '@/lib/theme';
import type { DayWorker, JobSummary } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

/** Puts people on a job and takes them off. Each tap is saved straight away. */
export function AssignSheet({ job, onChanged, onClose }: { job: JobSummary; onChanged: () => Promise<void>; onClose: () => void }) {
  const when = job.scheduledDate ? new Date(job.scheduledDate) : null;
  const key = dayKey(when ?? new Date());
  const { data, error: loadError, reload } = useLoad(useCallback(() => api.day(key), [key]));
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');

  async function toggle(worker: DayWorker, assignmentId?: string) {
    setSaving(worker.id);
    setError('');
    try {
      await (assignmentId ? api.unassign(job.id, assignmentId) : api.assign(job.id, worker.id));
    } catch (e) {
      setError(plainWarning(`${worker.firstName}: ${(e as Error).message}`));
    }
    await Promise.all([onChanged(), reload()]);
    setSaving('');
  }

  return (
    <Sheet title={tr('Choose a worker')} sub={`${job.clientName}, ${inSentence(whenLabel(job.scheduledDate, new Date()))}`} onClose={onClose}>
      {!data ? <Loading error={loadError} onRetry={reload} /> : (
        <ScrollView style={[t.card, { flexGrow: 0 }]}>
          {data.workers.map((w, i) => {
            const mine = job.assignments.find((a) => a.workerId === w.id);
            const { ok, why } = when ? canTake(w, job.id, when) : { ok: true, why: tr('Set a date to see who is free') };
            const open = ok || !!mine;
            return (
              <Pressable
                key={w.id} accessibilityRole="checkbox" accessibilityState={{ checked: !!mine, disabled: !open || !!saving, busy: saving === w.id }}
                disabled={!open || !!saving} onPress={() => toggle(w, mine?.id)}
                style={({ pressed }) => [s.worker, { borderTopWidth: i ? 1 : 0, backgroundColor: pressed ? c.line : open ? c.card : c.lane, opacity: saving === w.id ? 0.5 : 1 }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[t.body, { fontWeight: '600', color: open ? c.ink : c.tabIdle }]}>{w.firstName} {w.lastName}</Text>
                  <Text style={[t.sub, !ok && { color: c.attention }]}>{why}</Text>
                </View>
                <View style={[s.check, mine ? { backgroundColor: c.primary } : { borderWidth: 2, borderColor: open ? c.ring : c.border }]}>
                  {mine ? <Icon name="check" color="#ffffff" size={16} weight={3} /> : null}
                </View>
              </Pressable>
            );
          })}
          {data.workers.length === 0 ? <Text style={[t.body, { color: c.muted, padding: 18 }]}>{tr('There are no active workers yet. Add them on the Indigo website.')}</Text> : null}
        </ScrollView>
      )}
      <ErrorText text={error} />
      <Button label={tr('Done')} busy={!!saving} onPress={onClose} />
    </Sheet>
  );
}

const DAYS_SHOWN = 28;

export function DateSheet({ job, onSaved, onClose }: { job: JobSummary; onSaved: (warnings: string[]) => void; onClose: () => void }) {
  const now = new Date();
  const current = job.scheduledDate ? new Date(job.scheduledDate) : null;
  const [day, setDay] = useState(() => addDays(current && dayOffset(current, now) >= 0 ? current : addDays(now, current ? 0 : 1), 0));
  const [time, setTime] = useState<number | null>(() => (!current ? 9 * 60 : hasTime(current) ? current.getHours() * 60 + current.getMinutes() : null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const days = Array.from({ length: DAYS_SHOWN }, (_, i) => addDays(now, i));
  if (current && dayOffset(current, now) >= DAYS_SHOWN) days.push(addDays(current, 0));
  const at = (minutes: number | null) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor((minutes ?? 0) / 60), (minutes ?? 0) % 60);
  const chosen = whenLabel(at(time).toISOString(), now);

  async function save() {
    setBusy(true);
    setError('');
    try {
      onSaved(await api.setDate(job.id, at(time)));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  // Opens with the chosen day and time in view.
  const times = [null, ...timeChoices(current)];
  const dayList = useRef<ScrollViewInstance>(null);
  const timeList = useRef<ScrollViewInstance>(null);
  const shown = useRef({ day: false, time: false });
  function showDay(width: number) {
    if (shown.current.day) return;
    shown.current.day = true;
    const i = days.findIndex((d) => dayKey(d) === dayKey(day));
    dayList.current?.scrollTo({ x: Math.max(0, i - 2) * ((width - 26) / days.length), animated: false });
  }
  function showTime(height: number) {
    if (shown.current.time) return;
    shown.current.time = true;
    const rows = Math.ceil(times.length / 3);
    timeList.current?.scrollTo({ y: Math.max(0, Math.floor(times.indexOf(time) / 3) - 1) * ((height + 6) / rows), animated: false });
  }

  const chip = (on: boolean) => [s.chip, { backgroundColor: on ? c.heading : c.card }];
  const ink = (on: boolean) => ({ color: on ? '#ffffff' : c.heading });
  return (
    <Sheet title={tr('Choose a date and time')} sub={job.clientName} onClose={onClose}>
      <ScrollView ref={dayList} onContentSizeChange={showDay} horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -16 }} contentContainerStyle={{ gap: 6, paddingHorizontal: 16 }}>
        {days.map((d) => {
          const on = dayKey(d) === dayKey(day);
          return (
            <Pressable key={dayKey(d)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={d.toLocaleDateString(locale(), { weekday: 'long', month: 'long', day: 'numeric' })} onPress={() => setDay(d)} style={[chip(on), { minWidth: 58, minHeight: 72, padding: 6 }]}>
              <Text style={[s.small, ink(on)]}>{d.toLocaleDateString(locale(), { weekday: 'short' })}</Text>
              <Text style={[s.number, ink(on)]}>{d.getDate()}</Text>
              <Text style={[s.small, ink(on)]}>{d.toLocaleDateString(locale(), { month: 'short' })}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <ScrollView ref={timeList} onContentSizeChange={(_, height) => showTime(height)} style={{ maxHeight: 232, flexShrink: 1, flexGrow: 0 }} contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {times.map((m) => (
          <Pressable key={String(m)} accessibilityRole="button" accessibilityState={{ selected: time === m }} onPress={() => setTime(m)} style={[chip(time === m), { minHeight: 46, flexBasis: '31%', flexGrow: 1 }]}>
            <Text style={[{ fontSize: 16, fontWeight: '600' }, ink(time === m)]}>{m === null ? tr('Any time') : formatTime(at(m))}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <ErrorText text={error} />
      <Button label={tr('Save for {when}', { when: inSentence(chosen) })} busy={busy} onPress={save} />
    </Sheet>
  );
}

/** What to tell people after a job moves. */
export function movedMessage(job: JobSummary, warnings: string[]): string {
  const notes = warnings.map((w) => plainWarning(w).replace(/\.$/, '')).join('. ');
  return notes ? tr('{client} was moved. {notes}.', { client: job.clientName, notes }) : tr('{client} has a new date.', { client: job.clientName });
}

const s = StyleSheet.create({
  worker: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 16, borderTopColor: c.line },
  check: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  chip: { borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  small: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  number: { fontSize: 20, lineHeight: 25, fontWeight: '700' },
});
