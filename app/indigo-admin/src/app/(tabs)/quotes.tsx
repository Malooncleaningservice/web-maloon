import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, Empty, Loading, Page, StaleNotice, t, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { c } from '@/lib/theme';
import type { Quote, QuoteStatus } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

const STATUS: Record<QuoteStatus, { label: string; color: string }> = {
  sent: { label: 'Sent', color: c.sent },
  draft: { label: 'Draft', color: c.tabIdle },
  accepted: { label: 'Accepted', color: c.done },
  rejected: { label: 'Rejected', color: c.error },
};
const ORDER: QuoteStatus[] = ['sent', 'draft', 'accepted', 'rejected'];

export default function Quotes() {
  const { data, error, reload, refreshing, pull } = useLoad(api.quotes);
  const [busy, setBusy] = useState('');
  const toast = useToast();

  async function run(quote: Quote, action: () => Promise<unknown>) {
    setBusy(quote.id);
    try {
      await action();
    } catch (e) {
      toast((e as Error).message);
    }
    await reload();
    setBusy('');
  }

  const createJob = (quote: Quote) => run(quote, async () => {
    const job = await api.createJob(quote.id);
    toast('Job created. Give it a date and a worker.');
    router.push(`/job/${job.id}`);
  });
  const setStatus = (quote: Quote, status: QuoteStatus) => run(quote, () => api.setQuoteStatus(quote.id, status));

  const waiting = data?.filter((q) => q.status === 'sent').length ?? 0;
  const quotes = data ? ORDER.flatMap((status) => data.filter((q) => q.status === status)) : [];
  return (
    <Page title="Quotes" above={data ? (waiting ? `${waiting} waiting for an answer` : 'None waiting for an answer') : ' '} onRefresh={pull} refreshing={refreshing}>
      {!data ? <Loading error={error} onRetry={reload} /> : <StaleNotice error={error} />}
      {data && quotes.length === 0 ? <Empty text="No quotes yet. Write them on the Indigo website." /> : null}
      {quotes.map((q) => {
        const canCreate = !q.job && (q.status === 'sent' || q.status === 'accepted');
        const locked = !!busy;
        return (
          <View key={q.id} style={[t.card, { padding: 16, gap: 14 }]}>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[t.body, { fontWeight: '600' }]}>{q.clientName || 'No client name'}</Text>
                <Text style={t.sub}>{describe(q)}</Text>
                <Text style={[t.sub, { fontWeight: '600', color: STATUS[q.status]?.color }]}>{q.job ? 'Accepted, job created' : STATUS[q.status]?.label}</Text>
              </View>
              <Text style={s.total}>{money(q.total)}</Text>
            </View>
            {canCreate ? (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button label="Create job" busy={busy === q.id} disabled={locked} style={{ flex: 1 }} onPress={() => createJob(q)} />
                {q.status === 'sent' ? <Button kind="quiet" label="Rejected" accessibilityLabel={`Mark as rejected: ${q.clientName}`} disabled={locked} onPress={() => setStatus(q, 'rejected')} /> : null}
              </View>
            ) : null}
            {q.status === 'draft' && !q.job ? <Button kind="quiet" label="Mark as sent" busy={busy === q.id} disabled={locked} onPress={() => setStatus(q, 'sent')} /> : null}
            {q.status === 'rejected' && !q.job ? <Button kind="quiet" label="Move back to draft" busy={busy === q.id} disabled={locked} onPress={() => setStatus(q, 'draft')} /> : null}
            {q.job ? <Button kind="quiet" label="See the job" onPress={() => router.push(`/job/${q.job!.id}`)} /> : null}
          </View>
        );
      })}
    </Page>
  );
}

function describe(q: Quote): string {
  const names = q.quoteLineItems.map((x) => x.name);
  const more = names.length > 2 ? ` and ${names.length - 2} more` : '';
  return [names.slice(0, 2).join(', ') + more, q.squareFootage ? `${q.squareFootage.toLocaleString('en-US')} sq ft` : ''].filter(Boolean).join(', ') || 'No services listed';
}

function money(n: number): string {
  return n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: Number.isInteger(n) ? 0 : 2 });
}

const s = StyleSheet.create({
  total: { fontSize: 20, lineHeight: 24, fontWeight: '700', color: c.heading, fontVariant: ['tabular-nums'] },
});
