export type SheetStop = 'half' | 'full' | 'closed';

/**
 * Resolves the resting stop for a draggable bottom sheet based on vertical drag offset and velocity.
 */
export function resolveSheetStop(deltaY: number, velocityY: number, viewportHeight: number): SheetStop {
  if (velocityY > 0.65 || deltaY > viewportHeight * 0.28) return 'closed';
  if (velocityY < -0.55 || deltaY < -viewportHeight * 0.14) return 'full';
  return 'half';
}

export function clampPullDistance(deltaY: number, maxPx = 96): number {
  if (deltaY <= 0) return 0;
  return Math.min(maxPx, deltaY * 0.55);
}
