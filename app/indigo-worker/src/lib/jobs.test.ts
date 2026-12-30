import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canFinish, crewLabel, groupJobs, leftLabel, progress, tooFar, whenLabel } from './jobs.ts';
import type { Job, Task } from './types.ts';

const now = new Date(2026, 11, 30, 10, 40);
const at = (day: number, h = 9, m = 0) => new Date(2026, 11, day, h, m).toISOString();
const task = (x: Partial<Task> = {}): Task => ({
  id: 't', description: 'Mop floors', completed: false, requiredPhoto: false, completedBy: null, completedAt: null, photos: [], ...x,
});
const job = (id: string, x: Partial<Job> = {}): Job => ({
  id, clientName: id, address: '1 Sample Street', latitude: 40, longitude: -75, status: 'pending', scheduledDate: at(30),
  completedAt: null, notes: null, sections: [], startWithTasks: [], assignments: [], ...x,
});
const ids = (l: Job[]) => l.map((j) => j.id);

test('the job in progress comes before an earlier job that has not started', () => {
  const g = groupJobs([job('early', { scheduledDate: at(30, 8) }), job('mine', { status: 'in_progress', scheduledDate: at(30, 9) })], now);
  assert.equal(g.current?.id, 'mine');
  assert.deepEqual(ids(g.laterToday), ['early']);
});

test('unfinished work from yesterday stays on today, cancelled jobs disappear', () => {
  const g = groupJobs([job('old', { scheduledDate: at(29) }), job('gone', { status: 'cancelled' }), job('next', { scheduledDate: at(31) })], now);
  assert.equal(g.current?.id, 'old');
  assert.deepEqual(ids(g.today), ['old']);
  assert.deepEqual(ids(g.upcoming), ['next']);
});

test('finished jobs split into today and earlier, newest first; undated jobs are upcoming', () => {
  const g = groupJobs([
    job('a', { status: 'completed', scheduledDate: at(27) }), job('b', { status: 'completed', scheduledDate: at(28) }),
    job('c', { status: 'completed' }), job('d', { scheduledDate: null }),
  ], now);
  assert.equal(g.current, null);
  assert.deepEqual(ids(g.today), ['c']);
  assert.deepEqual(ids(g.finished), ['b', 'a']);
  assert.deepEqual(ids(g.upcoming), ['d']);
});

test('finishing needs tasks, prep items and required photos', () => {
  const j = job('j', {
    sections: [{ id: 's', name: 'Restrooms', tasks: [task({ completed: true }), task({ requiredPhoto: true })] }],
    startWithTasks: [{ id: 'p', description: 'Get the key', completed: false, completedBy: null, completedAt: null }],
  });
  assert.equal(leftLabel(progress(j)), '2 tasks left, 1 needs a photo');
  assert.equal(canFinish(progress(j)), false);
  j.startWithTasks[0].completed = true;
  j.sections[0].tasks[1].completed = true;
  assert.equal(leftLabel(progress(j)), '1 task still needs a photo');
  assert.equal(canFinish(progress(j)), false);
  j.sections[0].tasks[1].photos = [{ id: 'ph' }];
  assert.equal(canFinish(progress(j)), true);
});

test('labels', () => {
  assert.equal(whenLabel(job('j', { scheduledDate: at(31, 8, 30) }), now), 'Tomorrow at 8:30 AM');
  assert.equal(whenLabel(job('j', { scheduledDate: at(30, 0) }), now), 'Today');
  const w = (id: string, firstName: string) => ({ workerId: id, worker: { id, firstName, lastName: 'X' } });
  assert.equal(crewLabel(job('j', { assignments: [w('1', 'A')] }), '1'), 'on your own');
  assert.equal(crewLabel(job('j', { assignments: [w('1', 'A'), w('2', 'B'), w('3', 'C')] }), '1'), 'with B X and C X');
});

test('photos work within 150 meters, or anywhere when the job has no coordinates', () => {
  assert.equal(tooFar(job('j'), { lat: 40.001, lon: -75 }), false); // about 111 m
  assert.equal(tooFar(job('j'), { lat: 40.002, lon: -75 }), true); // about 222 m
  assert.equal(tooFar(job('j', { latitude: null }), { lat: 0, lon: 0 }), false);
});
