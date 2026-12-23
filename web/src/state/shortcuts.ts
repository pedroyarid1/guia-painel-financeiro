import { useEffect } from 'react';
import { usePrivacy } from '../design/providers/PrivacyProvider.tsx';
import { useMonth } from './month.tsx';
import { useSyncAction } from './syncAction.ts';

export function useGlobalShortcuts(): void {
  const { toggle: togglePrivacy } = usePrivacy();
  const { shiftMonth } = useMonth();
  const { triggerSync } = useSyncAction();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.altKey && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        togglePrivacy();
        return;
      }
      if (inInput || e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === '[') {
        e.preventDefault();
        shiftMonth(-1);
      } else if (e.key === ']') {
        e.preventDefault();
        shiftMonth(1);
      } else if (e.key === 'r') {
        e.preventDefault();
        void triggerSync();
      } else if (e.key === '/') {
        const search = document.querySelector<HTMLInputElement>('input[type="search"]');
        if (search) {
          e.preventDefault();
          search.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePrivacy, shiftMonth, triggerSync]);
}
