import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import type { ThemeMode } from '../color.ts';

export type ThemePreference = 'auto' | ThemeMode;

interface ThemeCtx {
  preference: ThemePreference;
  theme: ThemeMode;
  setPreference: (p: ThemePreference) => void;
  toggle: () => void;
}

const Ctx = createContext<ThemeCtx>({
  preference: 'auto',
  theme: 'light',
  setPreference: () => {},
  toggle: () => {},
});

function systemTheme(): ThemeMode {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPrefState] = useState<ThemePreference>(() => {
    if (typeof localStorage === 'undefined') return 'auto';
    const saved = localStorage.getItem('pf_theme');
    return saved === 'light' || saved === 'dark' || saved === 'auto' ? saved : 'auto';
  });
  const [sys, setSys] = useState<ThemeMode>(systemTheme);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const onChange = (e: MediaQueryListEvent) => setSys(e.matches ? 'dark' : 'light');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const theme: ThemeMode = preference === 'auto' ? sys : preference;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? '#11131A' : '#4F46E5');
    }
  }, [theme]);

  const setPreference = useCallback((p: ThemePreference) => {
    setPrefState(p);
    try {
      localStorage.setItem('pf_theme', p);
    } catch {}
  }, []);

  const toggle = useCallback(() => {
    setPreference(theme === 'dark' ? 'light' : 'dark');
  }, [theme, setPreference]);

  return <Ctx.Provider value={{ preference, theme, setPreference, toggle }}>{children}</Ctx.Provider>;
}

export function useTheme(): ThemeCtx {
  return useContext(Ctx);
}
