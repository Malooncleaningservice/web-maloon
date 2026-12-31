import { tr } from '../../lib/i18n.ts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/icons';
import { Button, Loading, StaleNotice, t, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { canFinish, crewLabel, dayLabel, dayOffset, formatTime, leftLabel, progress, whenLabel } from '@/lib/jobs';
import { openDirections } from '@/lib/maps';
import { useWorker } from '@/lib/session';
import { c } from '@/lib/theme';
import type { Job, Photo, PrepTask, Task } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

type Item = PrepTask & Partial<Pick<Task, 'requiredPhoto' | 'photos'>>;

export default function JobScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { workerId } = useWorker();
  const { top, bottom } = useSafeAreaInsets();
  const toast = useToast();
  const { data: job, setData: setJob, error, reload, refreshing, pull } = useLoad(useCallback(() => api.job(id), [id]));
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const [viewing, setViewing] = useState<{ task: Item; photo: Photo } | null>(null);
  const [saving, setSaving] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const now = new Date();

  // Check the item off straight away, and put it back if the server says no.
  async function toggle(item: Item, prep: boolean) {
    if (saving.has(item.id)) return;
    const done = !item.completed;
    const apply = (values: Partial<PrepTask>) => setJob((j) => j && patchItem(j, item.id, values));
    setSaving((x) => new Set(x).add(item.id));
    apply({ completed: done, completedBy: done ? workerId : null, completedAt: done ? new Date().toISOString() : null });
    try {
      await (prep ? api.setPrepTask(item.id, done) : api.setTask(item.id, done));
    } catch (e) {
      apply({ completed: item.completed, completedBy: item.completedBy, completedAt: item.completedAt });
      toast((e as Error).message);
    }
    setSaving((x) => { const next = new Set(x); next.delete(item.id); return next; });
  }

  function tap(item: Item, prep: boolean) {
    if (job?.status === 'completed') return toast(tr('This job is finished.'));
    if (job?.status !== 'in_progress') return toast(tr('Tap Start job first.'));
    if (item.requiredPhoto && !item.photos?.length) return takePhoto(item);
    toggle(item, prep);
  }

  function takePhoto(item: Item) {
    if (job?.status !== 'in_progress') return toast(tr('Tap Start job first.'));
    router.push({ pathname: '/photo/[taskId]', params: { taskId: item.id, jobId: id } });
  }

  async function setStatus(status: 'in_progress' | 'completed') {
    setBusy(true);
    try {
      await api.setStatus(id, status);
      if (status === 'completed') {
        toast(tr('Job finished. The office can see it now.'));
        router.dismissTo('/');
        return;
      }
      await reload();
    } catch (e) {
      toast((e as Error).message);
      reload(); // someone else on the crew may have changed the job
    }
    setBusy(false);
  }

  const p = job && progress(job);
  const start = job?.scheduledDate ? new Date(job.scheduledDate) : null;
  const early = !!start && dayOffset(start, now) > 0;

  const section = (key: string, name: string, items: Item[], prep = false) => {
    if (items.length === 0 || !job) return null;
    const done = items.filter((i) => i.completed).length;
    const full = done === items.length;
    const open = opened[key] ?? (!full || job.status === 'completed');
    return (
      <View key={key} style={t.card}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpened({ ...opened, [key]: !open })} style={s.sectionHead}>
          <Text style={[t.heading, { flex: 1 }]}>{name}</Text>
          <Text style={{ fontSize: 15, fontWeight: '600', color: full ? c.done : c.muted }}>{full ? tr('Done') : tr('{done} of {total}', { done, total: items.length })}</Text>
          <Icon name={open ? 'down' : 'forward'} color={c.ring} size={16} weight={2.2} />
        </Pressable>
        {open ? items.map((item) => (
          <TaskRow
            key={item.id} item={item} who={nameOf(job, item.completedBy, workerId)} now={now}
            onTap={() => tap(item, prep)} onCamera={() => takePhoto(item)} onPhoto={(photo) => setViewing({ task: item, photo })}
          />
        )) : null}
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.ground }}>
      <Stack.Screen options={{ statusBarStyle: viewing ? 'light' : 'dark', gestureEnabled: !viewing }} />
      <ScrollView
        contentContainerStyle={{ paddingTop: top + 4, paddingHorizontal: 16, paddingBottom: 24, gap: 14 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={c.primary} />}
      >
        <Pressable accessibilityRole="button" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={s.back}>
          <Icon name="back" color={c.primary} size={20} weight={2.2} /><Text style={{ fontSize: 17, color: c.primary }}>{tr('Back')}</Text>
        </Pressable>
        {!job ? <Loading error={error} onRetry={reload} /> : (
          <>
            <View style={{ paddingHorizontal: 4, marginTop: -8 }}>
              <Text accessibilityRole="header" style={[t.title, { fontSize: 28, lineHeight: 34 }]}>{job.clientName}</Text>
              <Text style={[t.sub, { fontSize: 16, lineHeight: 22, marginTop: 2 }]}>{whenLabel(job, now)}, {crewLabel(job, workerId)}</Text>
            </View>
            <StaleNotice error={error} />
            <Pressable accessibilityRole="button" accessibilityLabel={tr('Directions to {address}', { address: job.address })} onPress={() => openDirections(job.address)} style={[t.card, s.address]}>
              <Icon name="pin" color={c.heading} size={20} />
              <Text style={[t.body, { flex: 1, fontWeight: '600', color: c.heading }]}>{job.address}</Text>
              <Text style={{ fontSize: 15, fontWeight: '700', color: c.primary }}>{tr('Directions')}</Text>
            </Pressable>
            {job.notes ? <View style={s.note}><Text style={{ fontSize: 16, lineHeight: 22, color: c.attentionInk }}>{job.notes}</Text></View> : null}
            {section('prep', tr('Before you start'), job.startWithTasks, true)}
            {job.sections.map((x) => section(x.id, x.name, x.tasks))}
            {p?.total === 0 ? <View style={[t.card, { padding: 18 }]}><Text style={[t.body, { color: c.muted }]}>{tr('The office hasn’t added any tasks yet.')}</Text></View> : null}
          </>
        )}
      </ScrollView>
      {job && p ? (
        <View style={[s.footer, { paddingBottom: Math.max(bottom, 12) }]}>
          {job.status === 'pending' ? (
            early ? <Button kind="blocked" label={tr('You can start this {when}', { when: lowerDay(dayLabel(start, now)) })} disabled />
              : <Button label={tr('Start job')} busy={busy} onPress={() => setStatus('in_progress')} />
          ) : null}
          {job.status === 'in_progress' ? (
            canFinish(p) ? <Button kind="done" label={tr('Finish job')} busy={busy || saving.size > 0} onPress={() => setStatus('completed')} />
              : <Button kind="blocked" label={leftLabel(p)} disabled />
          ) : null}
          {job.status === 'completed' ? (
            <Text style={s.finished}>{job.completedAt ? tr('Finished {when}, {time}', { when: lowerDay(dayLabel(new Date(job.completedAt), now)), time: formatTime(new Date(job.completedAt)) }) : tr('Finished')}</Text>
          ) : null}
          {job.status === 'cancelled' ? <Text style={[s.finished, { color: c.attention }]}>{tr('This job was cancelled')}</Text> : null}
        </View>
      ) : null}
      {viewing && job ? <PhotoView {...viewing} onClose={() => setViewing(null)} /> : null}
    </View>
  );
}

function lowerDay(label: string): string {
  return [tr('Today'), tr('Tomorrow'), tr('Yesterday')].includes(label) ? label.toLowerCase() : tr('on {day}', { day: label });
}

function patchItem(job: Job, id: string, values: Partial<PrepTask>): Job {
  const patch = <T extends { id: string }>(x: T): T => (x.id === id ? { ...x, ...values } : x);
  return { ...job, startWithTasks: job.startWithTasks.map(patch), sections: job.sections.map((x) => ({ ...x, tasks: x.tasks.map(patch) })) };
}

function nameOf(job: Job, id: string | null, me: string): string {
  if (id === me) return tr('You');
  return job.assignments.find((a) => a.workerId === id)?.worker.firstName ?? tr('Done');
}

function TaskRow({ item, who, now, onTap, onCamera, onPhoto }: {
  item: Item; who: string; now: Date; onTap: () => void; onCamera: () => void; onPhoto: (p: Photo) => void;
}) {
  const needsPhoto = !!item.requiredPhoto && !item.photos?.length;
  const at = item.completedAt ? new Date(item.completedAt) : null;
  const doneLine = at ? `${who}, ${dayOffset(at, now) === 0 ? '' : `${dayLabel(at, now)} `}${formatTime(at)}` : who;
  const sub = needsPhoto ? tr('Needs a photo') : item.completed ? doneLine : '';
  return (
    <View style={s.task}>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: item.completed }} accessibilityLabel={[item.description, sub].filter(Boolean).join(', ')} onPress={onTap} style={s.taskTap}>
        <View style={[s.check, item.completed ? { backgroundColor: c.done } : { borderWidth: 2, borderColor: c.ring }]}>
          {item.completed ? <Icon name="check" color="#ffffff" size={18} weight={3} /> : null}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={t.body}>{item.description}</Text>
          {sub ? <Text style={[t.sub, needsPhoto && { color: c.attention }]}>{sub}</Text> : null}
        </View>
      </Pressable>
      {needsPhoto ? (
        <Pressable accessibilityRole="button" accessibilityLabel={tr('Take photo: {task}', { task: item.description })} onPress={onCamera} style={[s.thumb, { backgroundColor: c.attentionBg }]}>
          <Icon name="camera" color={c.attention} />
        </Pressable>
      ) : null}
      {item.photos?.map((photo) => (
        <Pressable key={photo.id} accessibilityRole="button" accessibilityLabel={tr('View photo: {task}', { task: item.description })} onPress={() => onPhoto(photo)} style={[s.thumb, { backgroundColor: c.border }]}>
          {photo.url ? <Image source={{ uri: photo.url }} style={StyleSheet.absoluteFill} /> : <Icon name="picture" color={c.heading} />}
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
      <View style={{ flex: 1, backgroundColor: c.camera, paddingTop: top + 4, paddingBottom: bottom + 16, paddingHorizontal: 16, gap: 16 }}>
        {/* Close stays up here: at the bottom, a double tap would land on Finish job underneath. */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <Text accessibilityRole="header" style={[s.photoTitle, { flex: 1 }]}>{task.description}</Text>
          <Pressable accessibilityRole="button" onPress={onClose} hitSlop={8} style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: '#ffffff' }}>{tr('Close')}</Text>
          </Pressable>
        </View>
        <Image source={{ uri: photo.url }} resizeMode="contain" accessibilityLabel={tr('Photo by {name}', { name: photo.takenByName ?? tr('the crew') })} style={{ flex: 1 }} />
        {photo.takenByName ? <Text style={{ fontSize: 15, lineHeight: 20, color: c.onDark }}>{tr('Taken by {name}', { name: photo.takenByName })}</Text> : null}
        {photo.comment ? <Text style={{ fontSize: 17, lineHeight: 24, color: '#ffffff' }}>{photo.comment}</Text> : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  back: { alignSelf: 'flex-start', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingRight: 12 },
  address: { minHeight: 56, paddingVertical: 8, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  note: { backgroundColor: c.attentionBg, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 16 },
  sectionHead: { minHeight: 54, paddingVertical: 8, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
  task: { flexDirection: 'row', alignItems: 'center', gap: 6, borderTopWidth: 1, borderTopColor: c.line, paddingRight: 12 },
  taskTap: { flex: 1, minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8, paddingLeft: 14 },
  check: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  thumb: { width: 52, height: 48, borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  footer: { backgroundColor: c.card, borderTopWidth: 1, borderTopColor: c.border, paddingTop: 12, paddingHorizontal: 16 },
  finished: { textAlign: 'center', fontSize: 17, lineHeight: 23, fontWeight: '700', color: c.done, paddingVertical: 14 },
  photoTitle: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: '#ffffff' },
});
