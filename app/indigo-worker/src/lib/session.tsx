import { tr } from './i18n.ts';
import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiError, setSignedOutHandler } from './api';
import type { User } from './types';

type State =
  | { status: 'loading' }
  | { status: 'offline'; message: string }
  | { status: 'signedOut'; notice?: string }
  | { status: 'setup'; user: User }
  | { status: 'signedIn'; user: User; workerId: string };

type Session = {
  state: State;
  /** Asks the server who is signed in, then opens the right screens. */
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
};

const Context = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: 'loading' });

  const refresh = useCallback(async () => {
    try {
      const user = await api.me();
      if (!user.workerId) {
        await api.signOut().catch(() => {});
        setState({ status: 'signedOut', notice: tr('This app is for cleaning staff. Office accounts sign in on the Indigo website.') });
      } else if (user.mustResetPassword) {
        setState({ status: 'setup', user });
      } else {
        setState({ status: 'signedIn', user, workerId: user.workerId });
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setState({ status: 'signedOut' });
      else setState({ status: 'offline', message: e instanceof Error ? e.message : tr('Something went wrong.') });
    }
  }, []);

  const signOut = useCallback(async () => {
    await api.signOut();
    setState({ status: 'signedOut' });
  }, []);

  useEffect(() => {
    setSignedOutHandler(() =>
      setState((s) => (s.status === 'signedIn' || s.status === 'setup'
        ? { status: 'signedOut', notice: tr('You were signed out. Sign in again to continue.') }
        : s)),
    );
    refresh();
  }, [refresh]);

  const value = useMemo(() => ({ state, refresh, signOut }), [state, refresh, signOut]);
  return <Context value={value}>{children}</Context>;
}

export function useSession(): Session {
  const s = use(Context);
  if (!s) throw new Error('useSession needs a SessionProvider');
  return s;
}

/** For screens that only show when someone is signed in. */
export function useWorker(): { workerId: string; firstName: string; lastName: string } {
  const { state } = useSession();
  if (state.status !== 'signedIn') return { workerId: '', firstName: '', lastName: '' };
  return { workerId: state.workerId, firstName: state.user.worker?.firstName ?? '', lastName: state.user.worker?.lastName ?? '' };
}
