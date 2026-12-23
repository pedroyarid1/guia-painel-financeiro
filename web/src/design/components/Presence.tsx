import type { ReactNode } from 'react';
import { AnimatePresence } from 'motion/react';
import { useFramesPaused } from '../motion.ts';

export function Presence({
  children,
  mode = 'sync',
}: {
  children: ReactNode;
  mode?: 'sync' | 'popLayout';
}) {
  const paused = useFramesPaused();
  if (paused) return <>{children}</>;
  return <AnimatePresence mode={mode}>{children}</AnimatePresence>;
}
