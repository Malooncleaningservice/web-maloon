import { tr } from './i18n.ts';
import { Platform } from 'react-native';
import { filePart } from './file-part';
import { lang } from './i18n.ts';
import './language.ts';
import type { Job, Photo, ProfileChange, User, WorkerProfile } from './types';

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

function send<T>(method: 'POST' | 'PATCH', path: string, data: unknown): Promise<T> {
  return request<T>(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
}

export const api = {
  me: () => request<User>('/api/auth/me'),
  signIn: (email: string, password: string) => send('POST', '/api/auth/login', { email, password }),
  signInWithCode: (identifierToken: string) => send('POST', '/api/auth/login', { identifierToken }),
  finishSetup: (email: string, password: string) => send('POST', '/api/auth/setup', { email, password }),
  signOut: () => send('POST', '/api/auth/logout', {}),
  /** Says where to send this person's alerts. Signing out removes it. */
  addPhone: (token: string) => send('POST', '/api/push-devices', { token, app: 'worker', language: lang }),

  jobs: () => request<Job[]>('/api/worker/jobs'),
  job: (id: string) => request<Job>(`/api/worker/jobs/${id}`),
  setStatus: (id: string, status: 'in_progress' | 'completed') => send('PATCH', `/api/worker/jobs/${id}`, { status }),
  setTask: (taskId: string, completed: boolean) => send('PATCH', '/api/worker/tasks', { taskId, completed }),
  setPrepTask: (taskId: string, completed: boolean) => send('PATCH', '/api/worker/start-with', { taskId, completed }),

  profile: () => request<WorkerProfile>('/api/worker/me'),
  // The server overwrites all three contact fields together, so all three are always sent.
  saveContact: (p: Pick<WorkerProfile, 'phone' | 'email' | 'notes'>) => send('PATCH', '/api/worker/me', p),
  profileChanges: () => request<ProfileChange[]>('/api/worker/profile-changes'),
  requestChange: (field: 'firstName' | 'lastName', oldValue: string, newValue: string) =>
    send('POST', '/api/worker/profile-changes', { field, oldValue, newValue }),

  async uploadPhoto(p: { taskId: string; uri: string; lat: number; lon: number; accuracy: number; takenAt: string; note: string }) {
    const form = new FormData();
    form.append('file', await filePart(p.uri));
    form.append('latitude', String(p.lat));
    form.append('longitude', String(p.lon));
    form.append('accuracy', String(p.accuracy));
    form.append('photoTakenAt', p.takenAt);
    if (p.note) form.append('comment', p.note);
    // The server refuses form uploads whose Origin is not its own address. Browsers set it themselves.
    const headers: Record<string, string> = Platform.OS === 'web' ? {} : { Origin: BASE };
    return request<{ photo: Photo }>(
      `/api/upload?type=task-photo&taskId=${encodeURIComponent(p.taskId)}`,
      { method: 'POST', headers, body: form },
      90_000,
    );
  },
};
