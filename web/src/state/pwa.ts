import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  for (const fn of listeners) fn();
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    notify();
  });
}

function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as { standalone?: boolean }).standalone === true
  );
}

export function usePwaInstall() {
  const [, setTick] = useState(0);
  const [installed, setInstalled] = useState(isRunningStandalone);

  useEffect(() => {
    const onChange = () => {
      setInstalled(isRunningStandalone());
      setTick((t) => t + 1);
    };
    listeners.add(onChange);
    const mq = window.matchMedia('(display-mode: standalone)');
    mq.addEventListener('change', onChange);
    return () => {
      listeners.delete(onChange);
      mq.removeEventListener('change', onChange);
    };
  }, []);

  const install = useCallback(async (): Promise<boolean> => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    deferredPrompt = null;
    notify();
    if (choice.outcome === 'accepted') {
      setInstalled(true);
      return true;
    }
    return false;
  }, []);

  return {
    canInstall: Boolean(deferredPrompt) && !installed,
    installed,
    install,
  };
}
