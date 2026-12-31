import { tr } from '../../lib/i18n.ts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/icons';
import { AssignSheet, DateSheet, movedMessage } from '@/components/sheets';
import { Button, Loading, Sheet, StaleNotice, t, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { call, openDirections } from '@/lib/open';
import { crewLine, dayLabel, formatTime, inSentence, missingPhotos, whenLabel } from '@/lib/schedule';
import { useMe } from '@/lib/session';
import { c } from '@/lib/theme';
import type { Job, Photo, PrepTask, Task } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

type Item = PrepTask & Partial<Pick<Task, 'requiredPhoto' | 'photos'>>;

export default function JobScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const { top, bottom } = useSafeAreaInsets();
  const toast = useToast();
  const { data: job, setData: setJob, error, reload, refreshing, pull } = useLoad(useCallback(() => api.job(id), [id]));
  const [sheet, setSheet] = useState<'assign' | 'date' | 'finish' | null>(null);
  const [viewing, setViewing] = useState<{ task: Item; photo: Photo } | null>(null);
  const [moved, setMoved] = useState('');
  const [saving, setSaving] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const now = new Date();

  // Check the item off straight away, and put it back if the server says no.
  async function toggle(item: Item, sectionId: string | null) {
    if (job?.status === 'completed') return toast(tr('This job is finished.'));
    if (job?.status !== 'in_progress') return toast(tr('Start the job to check off tasks.'));
    if (saving.has(item.id)) return;
    const done = !item.completed;
    const by = me?.workerId ?? null;
    const apply = (values: Partial<PrepTask>) => setJob((j) => j && patchItem(j, item.id, values));
    setSaving((x) => new Set(x).add(item.id));
    apply({ completed: done, completedBy: done ? by : null, completedAt: done ? new Date().toISOString() : null });
    try {
      await (sectionId ? api.setTask(sectionId, item.id, done, by) : api.setPrepTask(id, item.id, done, by));
    } catch (e) {
      apply({ completed: item.completed, completedBy: item.completedBy, completedAt: item.completedAt });
      toast((e as Error).message);
    }
    setSaving((x) => { const next = new Set(x); next.delete(item.id); return next; });
  }

  async function setStatus(status: 'in_progress' | 'completed') {
    setSheet(null);
    setBusy(true);
    try {
      await api.setStatus(id, status);
    } catch (e) {
      toast((e as Error).message);
    }
    await reload(); // also after a refusal, since the crew may have changed the job
    setBusy(false);
  }

  const tasks = job?.sections.flatMap((x) => x.tasks) ?? [];
  const left = tasks.filter((x) => !x.completed).length;
  const phone = job?.clientPhone || job?.client?.phone;
  const open = job?.status === 'pending' || job?.status === 'in_progress';

  const section = (name: string, items: Item[], sectionId: string | null) => {
    if (items.length === 0 || !job) return null;
    return (
      <View key={sectionId ?? 'prep'} style={{ gap: 8 }}>
        <View style={s.sectionHead}>
          <Text accessibilityRole="header" style={[t.heading, { flex: 1 }]}>{name}</Text>
          <Text style={t.sub}>{tr('{done} of {total}', { done: items.filter((i) => i.completed).length, total: items.length })}</Text>
        </View>
        <View style={t.card}>
          {items.map((item, i) => (
            <TaskRow key={item.id} item={item} first={i === 0} who={nameOf(job, item.completedBy)} now={now} onTap={() => toggle(item, sectionId)} onPhoto={(photo) => setViewing({ task: item, photo })} />
          ))}
        </View>
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.ground }}>
      <Stack.Screen options={{ statusBarStyle: viewing ? 'light' : 'dark', gestureEnabled: !viewing }} />
      <ScrollView
        contentContainerStyle={{ paddingTop: top + 4, paddingHorizontal: 16, paddingBottom: 24, gap: 18 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={c.primary} />}
      >
        <Pressable accessibilityRole="button" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={s.back}>
          <Icon name="back" color={c.primary} size={20} weight={2.2} /><Text style={{ fontSize: 17, color: c.primary }}>{tr('Back')}</Text>
        </Pressable>
        {!job ? <Loading error={error} onRetry={reload} /> : (
          <>
            <View style={{ paddingHorizontal: 4, marginTop: -12 }}>
              <Text accessibilityRole="header" style={[t.title, { fontSize: 28, lineHeight: 34 }]}>{job.clientName}</Text>
              {job.address ? <Text style={[t.sub, { fontSize: 16, lineHeight: 22, marginTop: 2 }]}>{job.address}</Text> : null}
            </View>
            <StaleNotice error={error} />
            {phone || job.address ? <View style={{ flexDirection: 'row', gap: 10 }}>
              {phone ? <Button kind="quiet" label={tr('Call client')} style={{ flex: 1 }} onPress={async () => { if (!(await call(phone))) toast(tr('This device can’t make calls. The number is {phone}.', { phone })); }} /> : null}
              {job.address ? <Button kind="quiet" label={tr('Directions')} style={{ flex: 1 }} onPress={() => openDirections(job.address)} /> : null}
            </View> : null}
            <View style={t.card}>
              <Fact label={tr('When')} value={whenLabel(job.scheduledDate, now)} missing={!job.scheduledDate} action={open ? (job.scheduledDate ? tr('Change') : tr('Set date')) : undefined} onPress={() => setSheet('date')} />
              <View style={{ height: 1, backgroundColor: c.line }} />
              <Fact label={tr('Crew')} value={crewLine(job)} missing={job.assignments.length === 0} action={open ? (job.assignments.length ? tr('Change') : tr('Assign')) : undefined} onPress={() => setSheet('assign')} />
            </View>
            {moved && open ? <View accessibilityRole="alert" style={s.note}><Text style={s.noteText}>{moved}</Text></View> : null}
            {job.notes ? <View style={s.note}><Text style={s.noteText}>{job.notes}</Text></View> : null}
            {section(tr('Before starting'), job.startWithTasks, null)}
            {job.sections.map((x) => section(x.name, x.tasks, x.id))}
            {tasks.length === 0 ? <View style={[t.card, { padding: 18 }]}><Text style={[t.body, { color: c.muted }]}>{tr('This job has no tasks. Add them on the Indigo website.')}</Text></View> : null}
          </>
        )}
      </ScrollView>
      {job ? (
        <View style={[s.footer, { paddingBottom: Math.max(bottom, 12) }]}>
          {job.status === 'pending' ? <Button label={tr('Start job')} busy={busy} onPress={() => setStatus('in_progress')} /> : null}
          {job.status === 'in_progress' ? (
            left > 0 ? <Button kind="blocked" label={left === 1 ? tr('1 task left before you can finish') : tr('{n} tasks left before you can finish', { n: left })} disabled />
              : <Button kind="done" label={tr('Mark job complete')} busy={busy || saving.size > 0} onPress={() => setSheet('finish')} />
          ) : null}
          {job.status === 'completed' ? <Text style={s.finished}>{job.completedAt ? tr('Finished {when} at {time}', { when: inSentence(dayLabel(new Date(job.completedAt), now)), time: formatTime(new Date(job.completedAt)) }) : tr('Finished')}</Text> : null}
          {job.status === 'cancelled' ? <Text style={[s.finished, { color: c.attention }]}>{tr('This job was cancelled')}</Text> : null}
        </View>
      ) : null}
      {viewing && job ? <PhotoView {...viewing} onClose={() => setViewing(null)} /> : null}
      {job && sheet === 'assign' ? <AssignSheet job={job} onChanged={reload} onClose={() => setSheet(null)} /> : null}
      {job && sheet === 'date' ? (
        <DateSheet job={job} onClose={() => setSheet(null)} onSaved={(warnings) => { setSheet(null); setMoved(warnings.length ? movedMessage(job, warnings) : ''); reload(); }} />
      ) : null}
      {job && sheet === 'finish' ? (
        <Sheet title={tr('Mark this job complete?')} sub={tr('A finished job can’t be reopened.')} onClose={() => setSheet(null)}>
          <FinishWarning job={job} />
          <Button kind="done" label={tr('Mark job complete')} onPress={() => setStatus('completed')} />
          <Button kind="quiet" label={tr('Not yet')} onPress={() => setSheet(null)} />
        </Sheet>
      ) : null}
    </View>
  );
}

/** The office may finish a job without these. Cleaning staff can't, so they are worth pointing out. */
function FinishWarning({ job }: { job: Job }) {
  const photos = missingPhotos(job);
  const prep = job.startWithTasks.filter((x) => !x.completed).length;
  const parts = [
    photos === 0 ? '' : photos === 1 ? tr('1 required photo is missing') : tr('{n} required photos are missing', { n: photos }),
    prep === 0 ? '' : prep === 1 ? tr('1 “before starting” item isn’t checked off') : tr('{n} “before starting” items aren’t checked off', { n: prep }),
  ].filter(Boolean);
  return parts.length ? <View style={s.note}><Text style={s.noteText}>{parts.join(tr(', and '))}.</Text></View> : null;
}

function patchItem(job: Job, id: string, values: Partial<PrepTask>): Job {
  const patch = <T extends { id: string }>(x: T): T => (x.id === id ? { ...x, ...values } : x);
  return { ...job, startWithTasks: job.startWithTasks.map(patch), sections: job.sections.map((x) => ({ ...x, tasks: x.tasks.map(patch) })) };
}

/** Office accounts often have no worker record, so an unnamed check came from the office. */
function nameOf(job: Job, workerId: string | null): string {
  if (!workerId) return tr('Office');
  return job.assignments.find((a) => a.workerId === workerId)?.worker.firstName ?? tr('Done');
}

function Fact({ label, value, missing, action, onPress }: { label: string; value: string; missing: boolean; action?: string; onPress: () => void }) {
  return (
    <View style={s.fact}>
      <View style={{ flex: 1 }}>
        <Text style={t.sub}>{label}</Text>
        <Text style={[t.body, { fontWeight: '600' }, missing && { color: c.attention }]}>{value}</Text>
      </View>
      {action ? <Button kind="soft" label={action} accessibilityLabel={`${action}: ${label.toLowerCase()}`} style={{ minHeight: 44, paddingVertical: 8 }} onPress={onPress} /> : null}
    </View>
  );
}

function TaskRow({ item, first, who, now, onTap, onPhoto }: { item: Item; first: boolean; who: string; now: Date; onTap: () => void; onPhoto: (p: Photo) => void }) {
  const at = item.completedAt ? new Date(item.completedAt) : null;
  const day = at ? dayLabel(at, now) : tr('Today');
  const missing = !!item.requiredPhoto && !item.photos?.length;
  const doneLine = item.completed ? (at ? `${who}, ${day === tr('Today') ? '' : `${day} `}${formatTime(at)}` : who) : '';
  return (
    <View style={[s.task, { borderTopWidth: first ? 0 : 1 }]}>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: item.completed }} accessibilityLabel={[item.description, doneLine, missing ? tr('photo required') : ''].filter(Boolean).join(', ')} onPress={onTap} style={s.taskTap}>
        <View style={[s.check, item.completed ? { backgroundColor: c.done } : { borderWidth: 2, borderColor: c.ring }]}>
          {item.completed ? <Icon name="check" color="#ffffff" size={16} weight={3} /> : null}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, lineHeight: 21, color: c.ink }}>{item.description}</Text>
          {doneLine ? <Text style={t.sub}>{doneLine}</Text> : null}
          {missing ? <Text style={[t.sub, { color: c.attention }]}>{item.completed ? tr('Photo missing') : tr('Photo required')}</Text> : null}
        </View>
      </Pressable>
      {item.photos?.map((photo) => (
        <Pressable key={photo.id} accessibilityRole="button" accessibilityLabel={tr('View photo: {task}', { task: item.description })} onPress={() => onPhoto(photo)} style={s.thumb}>
          <Image source={{ uri: photo.url }} style={StyleSheet.absoluteFill} />
        </Pressable>
      ))}
    </View>
  );
}

function PhotoView({ task, photo, onClose }: { task: Item; photo: Photo; onClose: () => void }) {
  const { top, bottom } = useSafeAreaInsets();
  return (
    // Drawn over the screen rather than in a Modal, which can't change the color of the clock and battery.
    <View accessibilityViewIsModal style={StyleSheet.absoluteFill}>
      <View style={{ flex: 1, backgroundColor: c.photo, paddingTop: top + 16, paddingBottom: bottom + 16, paddingHorizontal: 16, gap: 16 }}>
        <Text accessibilityRole="header" style={s.photoTitle}>{task.description}</Text>
        <Image source={{ uri: photo.url }} resizeMode="contain" accessibilityLabel={tr('Photo by {name}', { name: photo.takenByName ?? tr('the crew') })} style={{ flex: 1 }} />
        {photo.takenByName ? <Text style={{ fontSize: 15, lineHeight: 20, color: c.onDark }}>{tr('Taken by {name}', { name: photo.takenByName })}</Text> : null}
        {photo.comment ? <Text style={{ fontSize: 17, lineHeight: 24, color: '#ffffff' }}>{photo.comment}</Text> : null}
        <Button kind="onDark" label={tr('Close')} onPress={onClose} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  back: { alignSelf: 'flex-start', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingRight: 12 },
  fact: { minHeight: 68, paddingVertical: 12, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  note: { backgroundColor: c.attentionBg, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 16 },
  noteText: { fontSize: 16, lineHeight: 22, color: c.attentionInk },
  sectionHead: { flexDirection: 'row', alignItems: 'baseline', gap: 12, paddingHorizontal: 4 },
  task: { flexDirection: 'row', alignItems: 'center', gap: 6, borderTopColor: c.line, paddingRight: 12 },
  taskTap: { flex: 1, minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingLeft: 14 },
  check: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  thumb: { width: 48, height: 48, borderRadius: 10, overflow: 'hidden', backgroundColor: c.border },
  footer: { backgroundColor: c.card, borderTopWidth: 1, borderTopColor: c.border, paddingTop: 12, paddingHorizontal: 16 },
  finished: { textAlign: 'center', fontSize: 17, lineHeight: 23, fontWeight: '700', color: c.done, paddingVertical: 14 },
  photoTitle: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: '#ffffff' },
});
