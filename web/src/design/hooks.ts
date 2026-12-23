import { useEffect, useState } from 'react';
import { useFramesPaused } from './motion.ts';

export type WindowSizeClass = 'compact' | 'medium' | 'expanded';

function computeSizeClass(width: number): WindowSizeClass {
  if (width < 600) return 'compact';
  if (width < 1200) return 'medium';
  return 'expanded';
}

export function useWindowSizeClass(): WindowSizeClass {
  const [cls, setCls] = useState<WindowSizeClass>(() =>
    typeof window === 'undefined' ? 'expanded' : computeSizeClass(window.innerWidth),
  );
  useEffect(() => {
    const onResize = () => setCls(computeSizeClass(window.innerWidth));
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return cls;
}

export function useIsCompact(): boolean {
  return useWindowSizeClass() === 'compact';
}

export function useInstantMotion(): boolean {
  const paused = useFramesPaused();
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
  );
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return paused || reduced;
}

export function useDebouncedValue<T>(value: T, delayMs = 180): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(t);
  }, [value, delayMs]);
  return debounced;
}
