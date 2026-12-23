import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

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
  const [params, setParams] = useSearchParams();
  const [stored, setStored] = useState<string>(defaultMonth);
  const fromUrl = params.get('month');
  const month = fromUrl && /^\d{4}-\d{2}$/.test(fromUrl) ? fromUrl : stored;

  const setMonth = useCallback(
    (next: string) => {
      if (!/^\d{4}-\d{2}$/.test(next)) return;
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

  const shiftMonth = useCallback(
    (delta: number) => setMonth(shiftMonthStr(month, delta)),
    [month, setMonth],
  );

  return <Ctx.Provider value={{ month, setMonth, shiftMonth }}>{children}</Ctx.Provider>;
}

export function useMonth(): MonthCtx {
  return useContext(Ctx);
}
