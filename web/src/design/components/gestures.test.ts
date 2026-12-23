import { describe, expect, it } from 'vitest';
import { clampPullDistance, resolveSheetStop } from './gestures.ts';

describe('touch gesture math', () => {
  it('resolves sheet stops and clamps pull distance', () => {
    expect(resolveSheetStop(250, 0.2, 800)).toBe('closed');
    expect(resolveSheetStop(10, 0.9, 800)).toBe('closed');
    expect(resolveSheetStop(-150, -0.2, 800)).toBe('full');
    expect(resolveSheetStop(10, 0, 800)).toBe('half');
    expect(clampPullDistance(-20)).toBe(0);
    expect(clampPullDistance(500)).toBe(96);
  });
});
