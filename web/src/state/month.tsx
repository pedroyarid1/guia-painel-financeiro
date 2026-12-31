import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useMeta } from './meta.tsx';

interface MonthCtx {
  month: string;
  setMonth: (m: string) => void;
  shiftMonth: (delta: number) => void;
}

const Ctx = createContext<MonthCtx>({
  month: '2026-12',
  setMonth: () => {},
  shiftMonth: () => {},
});

function defaultMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function shiftMonthStr(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function MonthProvider({ children }: { children: ReactNode }) {
  const { meta } = useMeta();
  const [params, setParams] = useSearchParams();
  const [stored, setStored] = useState<string>(defaultMonth);
  const userPickedRef = useRef(false);
  const fromUrl = params.get('month');
  const month = fromUrl && /^\d{4}-\d{2}$/.test(fromUrl) ? fromUrl : stored;

  useEffect(() => {
    if (!meta?.currentMonth) return;
    if (fromUrl || userPickedRef.current) return;
    if (stored !== meta.currentMonth) {
      setStored(meta.currentMonth);
    }
  }, [meta?.currentMonth, fromUrl, stored]);

  const setMonth = useCallback(
    (next: string) => {
      if (!/^\d{4}-\d{2}$/.test(next)) return;
      userPickedRef.current = true;
      setStored(next);
      setParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          p.set('month', next);
          return p;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  const shiftMonth = useCallback((delta: number) => setMonth(shiftMonthStr(month, delta)), [month, setMonth]);

  return <Ctx.Provider value={{ month, setMonth, shiftMonth }}>{children}</Ctx.Provider>;
}

export function useMonth(): MonthCtx {
  return useContext(Ctx);
}
