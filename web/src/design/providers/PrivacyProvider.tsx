import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { CurrencyCode } from '../../../../shared/types.ts';
import { formatMoney } from '../format.ts';

interface PrivacyCtx {
  hidden: boolean;
  toggle: () => void;
  setHidden: (next: boolean) => void;
}

const Ctx = createContext<PrivacyCtx>({
  hidden: false,
  toggle: () => {},
  setHidden: () => {},
});

export function PrivacyProvider({ children }: { children: ReactNode }) {
  const [hidden, setHiddenState] = useState<boolean>(() => {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem('pf_privacy') === '1';
  });

  const setHidden = useCallback((next: boolean) => {
    setHiddenState(next);
    try {
      localStorage.setItem('pf_privacy', next ? '1' : '0');
    } catch {}
  }, []);

  const toggle = useCallback(() => {
    setHiddenState((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('pf_privacy', next ? '1' : '0');
      } catch {}
      return next;
    });
  }, []);

  useEffect(() => {
    document.documentElement.dataset.privacy = hidden ? 'hidden' : 'visible';
  }, [hidden]);

  return <Ctx.Provider value={{ hidden, toggle, setHidden }}>{children}</Ctx.Provider>;
}

export function usePrivacy(): PrivacyCtx {
  return useContext(Ctx);
}

const MASK_SYMBOL: Record<CurrencyCode, string> = {
  BRL: 'R$ •••••',
  USD: 'US$ •••••',
  EUR: '€ •••••',
};

export function useMoneyText(): (cents: number, currency?: CurrencyCode, signed?: boolean) => string {
  const { hidden } = usePrivacy();
  return useCallback(
    (cents: number, currency: CurrencyCode = 'BRL', signed = false) =>
      hidden ? (MASK_SYMBOL[currency] ?? 'R$ •••••') : formatMoney(cents, currency, signed),
    [hidden],
  );
}
