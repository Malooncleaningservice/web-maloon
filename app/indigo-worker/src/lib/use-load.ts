import { useFocusEffect } from 'expo-router';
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
      if (mine === latest.current) setError(e instanceof Error ? e.message : 'Something went wrong.');
    }
  }, [load]);

  useFocusEffect(useCallback(() => void reload(), [reload]));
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
