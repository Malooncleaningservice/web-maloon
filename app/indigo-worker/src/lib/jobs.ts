// Rules about jobs, kept free of React so they can be tested on their own.
import type { Job } from './types';

export function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Whole calendar days from `now` to `d`: 0 is today, 1 tomorrow, -1 yesterday. */
export function dayOffset(d: Date, now: Date): number {
  return Math.round((startOfDay(d) - startOfDay(now)) / 86_400_000);
}

export function formatTime(d: Date): string {
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\u202f/g, ' ');
}

export function dayLabel(d: Date, now: Date): string {
  const n = dayOffset(d, now);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (Math.abs(n) < 7) return d.toLocaleDateString('en-US', { weekday: 'long' });
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/** The portal stores a date with no time as midnight, so midnight means "no time set". */
export function hasTime(d: Date): boolean {
  return d.getHours() !== 0 || d.getMinutes() !== 0;
}

export function whenLabel(job: Job, now: Date): string {
  if (!job.scheduledDate) return 'No date yet';
  const d = new Date(job.scheduledDate);
  return hasTime(d) ? `${dayLabel(d, now)} at ${formatTime(d)}` : dayLabel(d, now);
}

export type Progress = { total: number; done: number; left: number; photosNeeded: number };

/** Mirrors the server's rule for finishing: every task, every prep item and every required photo. */
export function progress(job: Job): Progress {
  const tasks = job.sections.flatMap((s) => s.tasks);
  const total = tasks.length + job.startWithTasks.length;
  const done = tasks.filter((t) => t.completed).length + job.startWithTasks.filter((t) => t.completed).length;
  const photosNeeded = tasks.filter((t) => t.requiredPhoto && t.photos.length === 0).length;
  return { total, done, left: total - done, photosNeeded };
}

export function canFinish(p: Progress): boolean {
  return p.left === 0 && p.photosNeeded === 0;
}

export function leftLabel(p: Progress): string {
  const photos = `${p.photosNeeded} ${p.photosNeeded === 1 ? 'needs' : 'need'} a photo`;
  if (p.left === 0) return p.photosNeeded === 1 ? '1 task still needs a photo' : `${p.photosNeeded} tasks still need a photo`;
  const tasks = `${p.left} ${p.left === 1 ? 'task' : 'tasks'} left`;
  return p.photosNeeded > 0 ? `${tasks}, ${photos}` : tasks;
}

function byDate(a: Job, b: Job): number {
  const at = a.scheduledDate ? new Date(a.scheduledDate).getTime() : Infinity;
  const bt = b.scheduledDate ? new Date(b.scheduledDate).getTime() : Infinity;
  return at === bt ? 0 : at - bt;
}

export type Groups = { current: Job | null; today: Job[]; upcoming: Job[]; finished: Job[]; laterToday: Job[] };

/**
 * `today` is everything on today's list, finished or not, plus open work from earlier days
 * so that an unfinished job never drops out of sight.
 */
export function groupJobs(jobs: Job[], now: Date): Groups {
  const live = jobs.filter((j) => j.status !== 'cancelled').sort(byDate);
  const open = live.filter((j) => j.status !== 'completed');
  const isFuture = (j: Job) => !j.scheduledDate || dayOffset(new Date(j.scheduledDate), now) > 0;
  const doneToday = (j: Job) =>
    j.status === 'completed' && !!j.scheduledDate && sameDay(new Date(j.scheduledDate), now);

  const openNow = open.filter((j) => j.status === 'in_progress' || !isFuture(j));
  const current = openNow.find((j) => j.status === 'in_progress') ?? openNow[0] ?? null;
  return {
    current,
    laterToday: openNow.filter((j) => j !== current),
    today: live.filter((j) => openNow.includes(j) || doneToday(j)),
    upcoming: open.filter((j) => !openNow.includes(j)),
    finished: live.filter((j) => j.status === 'completed' && !doneToday(j)).reverse(),
  };
}

export function crewLabel(job: Job, workerId: string): string {
  const others = job.assignments
    .filter((a) => a.workerId !== workerId)
    .map((a) => `${a.worker.firstName} ${a.worker.lastName}`.trim());
  if (others.length === 0) return 'on your own';
  if (others.length === 1) return `with ${others[0]}`;
  return `with ${others.slice(0, -1).join(', ')} and ${others[others.length - 1]}`;
}

export const PHOTO_RADIUS_METERS = 150; // same limit as the server

export function distanceMeters(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = (x: number) => (x * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

/** Jobs whose address could not be found on a map have no coordinates, and the server skips the check. */
export function tooFar(job: Job, here: { lat: number; lon: number }): boolean {
  if (job.latitude == null || job.longitude == null) return false;
  return distanceMeters(here, { lat: job.latitude, lon: job.longitude }) > PHOTO_RADIUS_METERS;
}
