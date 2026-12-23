import { useCallback, useState } from 'react';

export function useSharedTransition() {
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const runTransition = useCallback((key: string | null, update: () => void) => {
    const prefersReduced =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const canVt =
      typeof document !== 'undefined' &&
      typeof (document as any).startViewTransition === 'function' &&
      !prefersReduced &&
      document.documentElement.dataset.frames !== 'paused';

    setActiveKey(key);
    if (!canVt) {
      update();
      return;
    }
    try {
      (document as any).startViewTransition(() => {
        update();
      });
    } catch {
      update();
    }
  }, []);

  return { activeKey, runTransition };
}
