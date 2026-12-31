import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canTake, chartHours, crewLine, dayKey, inSentence, placeBlocks, plainWarning, splitToday, timeChoices, weekStart, whenLabel } from './schedule.ts';
import type { DayWorker, TodayJob } from './types.ts';

const now = new Date(2026, 11, 30, 10, 40); // a Wednesday
const at = (day: number, h = 9, m = 0) => new Date(2026, 11, day, h, m);
const person = (id: string) => ({ id, workerId: id, worker: { id, firstName: id, lastName: 'X' } });
const job = (id: string, x: Partial<TodayJob> = {}): TodayJob => ({
  id, clientName: id, address: '1 Sample Street', status: 'pending', scheduledDate: at(30).toISOString(), completedAt: null, assignments: [person('Tess')], sections: [], ...x,
});
const worker = (x: Partial<DayWorker> = {}): DayWorker => ({ id: 'w', firstName: 'Tess', lastName: 'X', assignments: [], availability: [], ...x });
const busy = (h: number, m = 0, status: 'pending' | 'cancelled' = 'pending') => ({ id: 'a', jobId: 'other', clientName: 'Yoga', status, scheduledDate: at(30, h, m).toISOString() });

test('a job with nobody on it is flagged unless it is finished or cancelled, oldest first', () => {
  const r = splitToday(
    [job('ok'), job('gap', { assignments: [] }), job('done', { assignments: [], status: 'completed' }), job('off', { assignments: [], status: 'cancelled' })],
    [job('late', { assignments: [], scheduledDate: at(28).toISOString() }), job('ok'), job('next', { assignments: [], scheduledDate: at(31).toISOString() })],
    now,
  );
  assert.deepEqual(r.today.map((j) => j.id), ['ok', 'gap', 'done']);
  assert.deepEqual(r.earlier.map((j) => j.id), ['late']);
  assert.deepEqual(r.gaps.map((j) => j.id), ['late', 'gap']);
});

test('two jobs need two hours between them', () => {
  assert.equal(canTake(worker({ assignments: [busy(14, 30)] }), 'j', at(30, 13)).ok, false);
  assert.equal(canTake(worker({ assignments: [busy(15)] }), 'j', at(30, 13)).ok, true);
  assert.equal(canTake(worker({ assignments: [busy(14, 30, 'cancelled')] }), 'j', at(30, 13)).ok, true);
  assert.equal(canTake(worker({ assignments: [busy(14, 30)] }), 'other', at(30, 13)).ok, true);
});

test('a job with no time takes the whole day', () => {
  assert.equal(canTake(worker({ assignments: [busy(17)] }), 'j', at(30, 0)).ok, false);
  assert.equal(canTake(worker({ assignments: [busy(0)] }), 'j', at(30, 13)).ok, false);
});

test('availability counts on its own weekday only, and a job with no time ignores it', () => {
  const w = worker({ availability: [{ dayOfWeek: 3, startTime: '08:00', endTime: '12:00' }] });
  assert.deepEqual(canTake(w, 'j', at(30, 13)), { ok: false, why: 'Available 8 AM to 12 PM' });
  assert.equal(canTake(w, 'j', at(30, 12)).ok, true);
  assert.equal(canTake(w, 'j', at(31, 13)).ok, true);
  assert.equal(canTake(w, 'j', at(30, 0)).ok, true);
});

test('blocks sit at their start time, and ones that would overlap go on a second row', () => {
  const blocks = placeBlocks([{ jobId: 'b', at: at(30, 10) }, { jobId: 'a', at: at(30, 8) }, { jobId: 'c', at: at(30, 13) }], { from: 8, to: 18 }, 300, 96);
  assert.deepEqual(blocks, [{ jobId: 'a', x: 0, row: 0 }, { jobId: 'b', x: 60, row: 1 }, { jobId: 'c', x: 150, row: 0 }]);
});

test('the chart stretches so early and late jobs fit at their own time', () => {
  assert.deepEqual(chartHours([job('a')], [], at(30), 0.3), { from: 8, to: 18 });
  for (const [h, m] of [[6, 30], [15, 30], [17, 0], [20, 0]]) {
    const range = chartHours([job('a', { scheduledDate: at(30, h, m).toISOString() })], [], at(30), 96 / 300);
    const [block] = placeBlocks([{ jobId: 'a', at: at(30, h, m) }], range, 300, 96);
    assert.ok(range.from <= h && block.x >= 0 && block.x + 96 <= 300, `${h}:${m} fits`);
  }
  // Someone's own time on a job counts too.
  const w = worker({ assignments: [{ ...busy(17), jobId: 'a' }] });
  assert.ok(chartHours([job('a')], [w], at(30), 0.3).to > 18);
});

test('server warnings read as plain sentences', () => {
  assert.equal(plainWarning('Marisol: Worker is not available at this time on this day'), 'Marisol is not available at this time on this day');
  assert.equal(plainWarning('Tess: Worker has another job within 2 hours of this time'), 'Tess has another job within 2 hours of this time');
  assert.equal(plainWarning('Tess: Worker already assigned to another job on this date'), 'Tess is already assigned to another job on this date');
  assert.equal(plainWarning('Tess: No connection. Check your signal.'), 'Tess: No connection. Check your signal.');
});

test('days, times and names', () => {
  assert.equal(dayKey(weekStart(at(30))), '2026-12-28');
  assert.equal(dayKey(weekStart(new Date(2027, 0, 3))), '2026-12-28'); // a Sunday
  assert.equal(whenLabel(at(31, 8, 30).toISOString(), now), 'Tomorrow at 8:30 AM');
  assert.equal(whenLabel(at(30, 0).toISOString(), now), 'Today');
  assert.equal(whenLabel(null, now), 'No date yet');
  assert.equal(inSentence('Tomorrow at 8:30 AM'), 'tomorrow at 8:30 AM');
  assert.equal(inSentence('Mon, Jan 4 at 9:00 AM'), 'Mon, Jan 4 at 9:00 AM');
  assert.equal(timeChoices(at(30, 9, 15)).includes(9 * 60 + 15), true);
  assert.equal(crewLine(job('j', { assignments: [person('A'), person('B'), person('C')] })), 'A, B and C');
  assert.equal(crewLine(job('j', { assignments: [] })), 'No one assigned');
});
