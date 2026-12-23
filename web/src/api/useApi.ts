import { useCallback, useEffect, useState } from 'react';
import { api } from './client.ts';

const swrCache = new Map<string, { data: unknown; version: number }>();

export function clearApiCache(): void {
  swrCache.clear();
}

/**
 * Stale-While-Revalidate hook keyed by (url, version) with AbortController
 * so switching months quickly never suffers race conditions or screen flicker.
 */
export function useApi<T>(url: string | null, version = 0) {
  const cached = url ? swrCache.get(url) : undefined;
  const [data, setData] = useState<T | null>(cached ? (cached.data as T) : null);
  const [loading, setLoading] = useState<boolean>(Boolean(url) && (!cached || cached.version !== version));
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const reload = useCallback(() => {
    setTick((t) => t + 1);
  }, []);

  useEffect(() => {
    void tick;
    if (!url) {
      setData(null);
      setLoading(false);
      return;
    }
    const hit = swrCache.get(url);
    if (hit) {
      setData(hit.data as T);
    }
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    api
      .getJson<T>(url, ctrl.signal)
      .then((res) => {
        if (ctrl.signal.aborted) return;
        swrCache.set(url, { data: res, version });
        setData(res);
        setLoading(false);
      })
      .catch((err) => {
        if (ctrl.signal.aborted || err?.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Falha ao carregar dados.');
        setLoading(false);
      });
    return () => ctrl.abort();
  }, [url, version, tick]);

  return { data, loading, error, reload, setData };
}
