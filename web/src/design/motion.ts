import { useEffect, useState } from 'react';

// AndroidX Material 3 Expressive springs
export const SPRINGS = {
  spatialFast: { type: 'spring' as const, stiffness: 800, damping: 34, mass: 1 },
  spatialDefault: { type: 'spring' as const, stiffness: 380, damping: 24, mass: 1 },
  spatialSlow: { type: 'spring' as const, stiffness: 200, damping: 18, mass: 1 },
  effectsFast: { type: 'spring' as const, stiffness: 1600, damping: 80, mass: 1 },
  effectsDefault: { type: 'spring' as const, stiffness: 800, damping: 57, mass: 1 },
  standard: { type: 'spring' as const, stiffness: 420, damping: 36, mass: 1 },
};

/**
 * Generates an easing function (t: 0..1 -> progress) solving a damped harmonic spring
 * for Recharts animations.
 */
export function springEasing(dampingRatio = 0.72, stiffness = 320): (t: number) => number {
  const omega0 = Math.sqrt(stiffness);
  const zeta = Math.max(0.05, dampingRatio);
  const duration = 0.9;
  const evalAt = (s: number) => {
    if (zeta < 1) {
      const omegaD = omega0 * Math.sqrt(1 - zeta * zeta);
      const decay = Math.exp(-zeta * omega0 * s);
      const coef = (zeta * omega0) / omegaD;
      return 1 - decay * (Math.cos(omegaD * s) + coef * Math.sin(omegaD * s));
    }
    const decay = Math.exp(-omega0 * s);
    return 1 - decay * (1 + omega0 * s);
  };
  const endVal = evalAt(duration) || 1;
  return (t: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return evalAt(t * duration) / endVal;
  };
}

let framesPaused = false;
const listeners = new Set<(paused: boolean) => void>();

export function areFramesPaused(): boolean {
  return framesPaused;
}

/**
 * Watches requestAnimationFrame health. When background tabs or occluded windows
 * throttle rAF, sets <html data-frames="paused"> so [data-settle] elements reveal immediately.
 */
export function startFrameWatchdog(): () => void {
  if (typeof window === 'undefined') return () => {};
  let lastTick = performance.now();
  let rafId = 0;

  const setPaused = (next: boolean) => {
    if (framesPaused === next) return;
    framesPaused = next;
    document.documentElement.dataset.frames = next ? 'paused' : 'active';
    for (const l of listeners) l(next);
  };

  const loop = () => {
    lastTick = performance.now();
    if (framesPaused) setPaused(false);
    rafId = requestAnimationFrame(loop);
  };

  const onVis = () => {
    if (document.hidden) setPaused(true);
    else {
      lastTick = performance.now();
      setPaused(false);
    }
  };

  const checker = window.setInterval(() => {
    if (document.hidden || performance.now() - lastTick > 700) {
      setPaused(true);
    }
  }, 400);

  document.documentElement.dataset.frames = 'active';
  document.addEventListener('visibilitychange', onVis);
  rafId = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(rafId);
    window.clearInterval(checker);
    document.removeEventListener('visibilitychange', onVis);
  };
}

export function useFramesPaused(): boolean {
  const [paused, setPaused] = useState(framesPaused);
  useEffect(() => {
    listeners.add(setPaused);
    return () => {
      listeners.delete(setPaused);
    };
  }, []);
  return paused;
}
