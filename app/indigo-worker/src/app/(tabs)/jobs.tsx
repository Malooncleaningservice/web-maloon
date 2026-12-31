import { tr } from '../../lib/i18n.ts';
import { JobList } from '@/components/job-list';
import { Empty, Group, Loading, Page, StaleNotice } from '@/components/ui';
import { api } from '@/lib/api';
import { groupJobs } from '@/lib/jobs';
import type { Job } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

export default function Jobs() {
  const { data: jobs, error, reload, refreshing, pull } = useLoad(api.jobs);
  return (
    <Page title={tr('Jobs')} onRefresh={pull} refreshing={refreshing}>
      {jobs ? <><StaleNotice error={error} /><Groups jobs={jobs} /></> : <Loading error={error} onRetry={reload} />}
    </Page>
  );
}

function Groups({ jobs }: { jobs: Job[] }) {
  const g = groupJobs(jobs, new Date());
  const groups = [[tr('Today'), g.today], [tr('Coming up'), g.upcoming], [tr('Finished'), g.finished]] as const;
  const shown = groups.filter(([, list]) => list.length > 0);
  if (shown.length === 0) return <Empty text={tr('You have no jobs yet. They show up here when the office assigns you.')} />;
  return shown.map(([title, list]) => <Group key={title} title={title}><JobList jobs={[...list]} /></Group>);
}
