import { tr } from './i18n.ts';
import { lang } from './i18n.ts';
import './language.ts';
import type { Dispatch, Job, JobStatus, JobSummary, ProfileChange, Quote, QuoteStatus, Today, User, Worker } from './types';

// The address of the Indigo server. Set EXPO_PUBLIC_INDIGO_URL to use another one, such as a local copy.
const BASE = (
  process.env.EXPO_PUBLIC_INDIGO_URL ?? 'https://discerning-nourishment-production-bba8.up.railway.app'
).replace(/\/$/, '');

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

export const OFFLINE = 0;

let onSignedOut: () => void = () => {};
/** Called whenever the server says the session has ended (they last 7 days). */
export function setSignedOutHandler(fn: () => void) {
  onSignedOut = fn;
}

// The session is an httpOnly cookie, which iOS stores and sends for us.
async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 20_000): Promise<T> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  let status: number;
  let body: any;
  try {
    // The server writes its messages in the app's language.
    const headers = { ...(init.headers as Record<string, string>), 'Accept-Language': lang };
    const res = await fetch(BASE + path, { ...init, headers, credentials: 'include', signal: abort.signal });
    status = res.status;
    body = await res.json().catch(() => null);
  } catch {
    throw new ApiError(tr('No connection. Check your signal and try again.'), OFFLINE);
  } finally {
    clearTimeout(timer);
  }
  if (status >= 200 && status < 300) return body as T;
  if (status === 401 && path !== '/api/auth/login') onSignedOut();
  // Server faults can carry internal details, so only messages meant for people are shown.
  const message = status < 500 && typeof body?.error === 'string' ? body.error : tr('Something went wrong. Try again.');
  throw new ApiError(message, status, body?.code);
}

function send<T>(method: 'POST' | 'PATCH' | 'DELETE', path: string, data: unknown): Promise<T> {
  return request<T>(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
}

export const api = {
  me: () => request<User>('/api/auth/me'),
  signIn: (email: string, password: string) => send('POST', '/api/auth/login', { email, password }),
  finishSetup: (email: string, password: string) => send('POST', '/api/auth/setup', { email, password }),
  signOut: () => send('POST', '/api/auth/logout', {}),
  /** Says where to send this person's alerts. Signing out removes it. */
  addPhone: (token: string) => send('POST', '/api/push-devices', { token, app: 'admin', language: lang }),

  today: () => request<Today>('/api/dashboard/stats'),
  day: (date: string) => request<Dispatch>(`/api/dispatch?date=${date}`),
  week: (monday: string) => request<Dispatch>(`/api/dispatch?weekStart=${monday}`),
  undatedJobs: () => request<{ jobs: JobSummary[] }>('/api/jobs?scheduled=none&status=pending').then((r) => r.jobs),

  job: (id: string) => request<Job>(`/api/jobs/${id}`),
  setStatus: (id: string, status: JobStatus) => send('PATCH', `/api/jobs/${id}`, { status }),
  /** Answers with plain sentences about any crew member the new time doesn't suit. */
  setDate: (id: string, when: Date) =>
    send<{ warnings?: string[] }>('PATCH', `/api/jobs/${id}`, { scheduledDate: when.toISOString() }).then((r) => r.warnings ?? []),
  assign: (jobId: string, workerId: string) => send('POST', `/api/jobs/${jobId}/assign`, { workerId }),
  unassign: (jobId: string, assignmentId: string) => send('DELETE', `/api/jobs/${jobId}/assign`, { assignmentId }),
  setTask: (sectionId: string, taskId: string, completed: boolean, completedBy: string | null) =>
    send('PATCH', `/api/sections/${sectionId}/tasks`, { taskId, completed, completedBy: completed ? completedBy : null }),
  setPrepTask: (jobId: string, taskId: string, completed: boolean, completedBy: string | null) =>
    send('PATCH', `/api/jobs/${jobId}/start-with`, { taskId, completed, completedBy: completed ? completedBy : null }),

  quotes: () => request<Quote[]>('/api/quotes'),
  setQuoteStatus: (id: string, status: QuoteStatus) => send('PATCH', `/api/quotes/${id}`, { status }),
  createJob: (quoteId: string) => send<{ id: string }>('POST', `/api/quotes/${quoteId}/convert`, {}),

  workers: () => request<Worker[]>('/api/workers'),
  pendingChanges: () => request<ProfileChange[]>('/api/profile-changes?status=pending'),
  decideChange: (id: string, status: 'approved' | 'rejected') => send('PATCH', `/api/profile-changes/${id}`, { status }),
};
