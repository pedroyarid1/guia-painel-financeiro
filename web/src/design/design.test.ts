import { describe, expect, it } from 'vitest';
import { CATEGORY_TREE } from '../../../server/src/domain/categories.ts';
import { buildThemeScheme, categoryTone, contrastRatio, SEED_COLOR } from './color.ts';
import { springEasing } from './motion.ts';

describe('design system contrast and motion', () => {
  it('guarantees WCAG >= 3:1 mark contrast and >= 4.5:1 chip text contrast for all 22 categories in both themes', () => {
    for (const theme of ['light', 'dark'] as const) {
      const scheme = buildThemeScheme(SEED_COLOR, theme);
      const surfaces = [
        scheme.surface,
        scheme.surfaceContainerLow,
        scheme.surfaceContainer,
        scheme.surfaceContainerHigh,
        scheme.surfaceContainerHighest,
      ];
      for (const cat of CATEGORY_TREE) {
        const tone = categoryTone(cat.color, theme);
        for (const sf of surfaces) {
          expect(
            contrastRatio(tone.color, sf),
            `${theme} ${cat.name} mark vs surface`,
          ).toBeGreaterThanOrEqual(3.0);
        }
        expect(
          contrastRatio(tone.onContainer, tone.container),
          `${theme} ${cat.name} onContainer vs container`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('produces valid bounded springEasing endpoints', () => {
    const ease = springEasing(0.6, 380);
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    expect(ease(0.5)).toBeGreaterThan(0.5);
  });
});
