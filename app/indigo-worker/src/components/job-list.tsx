import { tr } from '../lib/i18n.ts';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { Icon } from './icons';
import { t } from './ui';
import { dayLabel, formatTime, progress, whenLabel } from '@/lib/jobs';
import { c } from '@/lib/theme';
import type { Job } from '@/lib/types';

function statusLine(job: Job, now: Date): { text: string; color: string } {
  if (job.status === 'completed') {
    const at = job.completedAt ? new Date(job.completedAt) : null;
    return { text: at ? tr('{day}, finished at {time}', { day: dayLabel(at, now), time: formatTime(at) }) : tr('Finished'), color: c.done };
  }
  if (job.status === 'in_progress') {
    const p = progress(job);
    return { text: p.total ? tr('In progress, {done} of {total} tasks', { done: p.done, total: p.total }) : tr('In progress'), color: c.primary };
  }
  return { text: whenLabel(job, now), color: c.heading };
}

export function JobList({ jobs }: { jobs: Job[] }) {
  const now = new Date();
  return (
    <View style={t.card}>
      {jobs.map((job, i) => {
        const line = statusLine(job, now);
        return (
          <Pressable
            key={job.id} accessibilityRole="button" onPress={() => router.push(`/job/${job.id}`)}
            style={({ pressed }) => ({
              flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, paddingLeft: 16, paddingRight: 14, minHeight: 68,
              borderTopWidth: i ? 1 : 0, borderTopColor: c.line, backgroundColor: pressed ? c.line : c.card,
            })}
          >
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={[t.body, { fontWeight: '600' }]}>{job.clientName}</Text>
              <Text style={t.sub}>{job.address}</Text>
              <Text style={[t.sub, { fontWeight: '600', color: line.color }]}>{line.text}</Text>
            </View>
            <Icon name="forward" color={c.ring} size={16} weight={2.2} />
          </Pressable>
        );
      })}
    </View>
  );
}
