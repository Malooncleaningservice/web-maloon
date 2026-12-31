import { tr, locale } from './i18n.ts';
// Rules about days, times and who can take a job, kept free of React so they can be tested on their own.
import type { DayWorker, Job, JobSummary, TodayJob } from './types';

const HOUR = 60;
const TWO_HOURS = 2 * 60 * 60 * 1000; // same gap as the server

export function addDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}

/** "2026-12-31", the way the server names a day. */
export function dayKey(d: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

export function fromDayKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Weeks run Monday to Sunday, as on the website. */
export function weekStart(d: Date): Date {
  return addDays(d, -((d.getDay() + 6) % 7));
}

/** Whole calendar days from `now` to `d`: 0 is today, 1 tomorrow, -1 yesterday. */
export function dayOffset(d: Date, now: Date): number {
  return Math.round((addDays(d, 0).getTime() - addDays(now, 0).getTime()) / 86_400_000);
}

export function dayLabel(d: Date, now: Date): string {
  const n = dayOffset(d, now);
  if (n === 0) return tr('Today');
  if (n === 1) return tr('Tomorrow');
  if (n === -1) return tr('Yesterday');
  return d.toLocaleDateString(locale(), { weekday: 'short', month: 'short', day: 'numeric' });
}

export function formatTime(d: Date): string {
  return d.toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' }).replace(/\u202f/g, ' ');
}

/** Indigo stores a date with no time as midnight, so midnight means "no time set". */
export function hasTime(d: Date): boolean {
  return d.getHours() !== 0 || d.getMinutes() !== 0;
}

export function timeLabel(iso: string | null): string {
  const d = iso ? new Date(iso) : null;
  return d && hasTime(d) ? formatTime(d) : tr('Any time');
}

export function whenLabel(iso: string | null, now: Date): string {
  if (!iso) return tr('No date yet');
  const d = new Date(iso);
  return hasTime(d) ? tr('{day} at {time}', { day: dayLabel(d, now), time: formatTime(d) }) : dayLabel(d, now);
}

/** The same label in the middle of a sentence: "today at 9:00 AM", but still "Mon, Jan 4". */
export function inSentence(label: string): string {
  const words = [tr('Today'), tr('Tomorrow'), tr('Yesterday'), tr('No date yet')];
  return words.some((w) => label.startsWith(w)) ? label.charAt(0).toLowerCase() + label.slice(1) : label;
}

export function joinNames(names: string[]): string {
  if (names.length < 2) return names.join('');
  return tr('{names} and {last}', { names: names.slice(0, -1).join(', '), last: names[names.length - 1] });
}

export function crewLine(job: JobSummary): string {
  return joinNames(job.assignments.map((a) => a.worker.firstName)) || tr('No one assigned');
}

export function taskCount(sections: { tasks: { completed: boolean }[] }[]): { total: number; done: number } {
  const tasks = sections.flatMap((s) => s.tasks);
  return { total: tasks.length, done: tasks.filter((t) => t.completed).length };
}

export function missingPhotos(job: Job): number {
  return job.sections.flatMap((s) => s.tasks).filter((t) => t.requiredPhoto && t.photos.length === 0).length;
}

/** Today's jobs, unfinished ones from earlier days, and the jobs in either that have nobody on them. */
export function splitToday(todayJobs: TodayJob[], openJobs: TodayJob[], now: Date) {
  const today = todayJobs.filter((j) => j.status !== 'cancelled');
  const earlier = openJobs.filter((j) => j.scheduledDate && dayOffset(new Date(j.scheduledDate), now) < 0);
  const gaps = [...earlier, ...today].filter((j) => j.assignments.length === 0 && j.status !== 'completed');
  return { today, earlier, gaps };
}

function minutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * HOUR + m;
}

function clock(time: string): string {
  const m = minutes(time);
  return formatTime(new Date(2000, 0, 1, Math.floor(m / HOUR), m % HOUR)).replace(':00', '');
}

export function hoursLabel(worker: DayWorker, day: Date): string {
  const hours = worker.availability.filter((a) => a.dayOfWeek === day.getDay());
  return hours.map((a) => tr('{from} to {to}', { from: clock(a.startTime), to: clock(a.endTime) })).join(', ');
}

/** Whether someone can take a job at `when`, by the server's rules. The server checks again. */
export function canTake(worker: DayWorker, jobId: string, when: Date): { ok: boolean; why: string } {
  const others = worker.assignments
    .filter((a) => a.jobId !== jobId && a.status !== 'cancelled' && a.scheduledDate)
    .map((a) => ({ ...a, at: new Date(a.scheduledDate!) }));
  const clash = others.find((a) => !hasTime(when) || !hasTime(a.at) || Math.abs(a.at.getTime() - when.getTime()) < TWO_HOURS);
  if (clash) return { ok: false, why: hasTime(clash.at) ? tr('At {client} at {time}', { client: clash.clientName, time: formatTime(clash.at) }) : tr('At {client} that day', { client: clash.clientName }) };

  const hours = worker.availability.filter((a) => a.dayOfWeek === when.getDay());
  const m = when.getHours() * HOUR + when.getMinutes();
  if (hours.length > 0 && hasTime(when) && !hours.some((a) => m >= minutes(a.startTime) && m <= minutes(a.endTime))) {
    return { ok: false, why: tr('Available {hours}', { hours: hoursLabel(worker, when) }) };
  }
  if (others.length > 0) return { ok: true, why: tr('Also at {jobs}', { jobs: others.map((a) => `${a.clientName}, ${formatTime(a.at)}`).join('; ') }) };
  return { ok: true, why: tr('No other jobs that day') };
}

/** "Marisol: Worker is not available…" from the server, as people would say it. */
export function plainWarning(text: string): string {
  return text.replace(/^([^:]+): Worker already/, '$1 is already').replace(/^([^:]+): Worker /, '$1 ').replace(/^([^:]+): El trabajador /, '$1 ');
}

export type Block = { jobId: string; x: number; row: number };

/**
 * The hours a day's chart covers: 8 to 6, stretched to fit earlier or later work.
 * `blockShare` is a block's share of the chart's width, so the last one fits without moving off its time.
 */
export function chartHours(jobs: JobSummary[], workers: DayWorker[], day: Date, blockShare: number): { from: number; to: number } {
  const ids = new Set(jobs.map((j) => j.id));
  const own = workers.flatMap((w) => w.assignments).filter((a) => ids.has(a.jobId)).map((a) => a.scheduledDate);
  const starts = [...jobs.map((j) => j.scheduledDate), ...own].filter((x) => x !== null).map((x) => new Date(x)).filter(hasTime)
    .map((d) => d.getHours() + d.getMinutes() / HOUR);
  const hours = workers.flatMap((w) => w.availability.filter((a) => a.dayOfWeek === day.getDay()));
  const from = Math.min(8, ...starts.map(Math.floor), ...hours.map((a) => Math.floor(minutes(a.startTime) / HOUR)));
  const to = Math.max(18, ...starts.map((h) => Math.ceil(from + (h - from) / (1 - blockShare))), ...hours.map((a) => Math.ceil(minutes(a.endTime) / HOUR)));
  return { from, to };
}

/** Puts each job at its start time, on a lower row when it would cover the one before. */
export function placeBlocks(items: { jobId: string; at: Date }[], range: { from: number; to: number }, width: number, blockWidth: number): Block[] {
  const ends: number[] = [];
  return [...items]
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .map(({ jobId, at }) => {
      const hour = hasTime(at) ? at.getHours() + at.getMinutes() / HOUR : range.from;
      const x = ((hour - range.from) / (range.to - range.from)) * width;
      let row = ends.findIndex((end) => end <= x);
      if (row === -1) row = ends.length;
      ends[row] = x + blockWidth + 2;
      return { jobId, x, row };
    });
}

/** The shaded part of a person's row, as shares of the chart's width. */
export function bands(worker: DayWorker, day: Date, range: { from: number; to: number }): { left: number; width: number }[] {
  const span = (range.to - range.from) * HOUR;
  return worker.availability
    .filter((a) => a.dayOfWeek === day.getDay())
    .map((a) => ({ left: (minutes(a.startTime) - range.from * HOUR) / span, width: (minutes(a.endTime) - minutes(a.startTime)) / span }));
}

/** Half-hour start times from 6 AM to 8 PM, plus the job's own time when it falls between them. */
export function timeChoices(current: Date | null): number[] {
  const list = Array.from({ length: 29 }, (_, i) => 6 * HOUR + i * 30);
  const own = current && hasTime(current) ? current.getHours() * HOUR + current.getMinutes() : null;
  return own === null || list.includes(own) ? list : [...list, own].sort((a, b) => a - b);
}
