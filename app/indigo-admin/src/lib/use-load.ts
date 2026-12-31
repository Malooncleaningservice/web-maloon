import { tr } from './i18n.ts';
import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

/** Loads when the screen opens, and again when the person comes back to it or to the app. */
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const next = await load();
      if (mine === latest.current) {
        setData(next);
        setError('');
      }
    } catch (e) {
      if (mine === latest.current) setError(e instanceof Error ? e.message : tr('Something went wrong.'));
    }
  }, [load]);

  // Not useFocusEffect: after signing out and in again it never runs on the reopened screens.
  // A screen's first load doesn't wait to be told it is in front, for the same reason.
  const focused = useIsFocused();
  const opened = useRef(false);
  useEffect(() => {
    if (focused || !opened.current) void reload();
    opened.current = true;
  }, [focused, reload]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && reload());
    return () => sub.remove();
  }, [reload]);

  const pull = useCallback(async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }, [reload]);

  return { data, setData, error, reload, refreshing, pull };
}
