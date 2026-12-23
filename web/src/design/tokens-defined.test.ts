import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function walkCss(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkCss(p));
    else if (entry.name.endsWith('.css')) out.push(p);
  }
  return out;
}

describe('CSS custom property integrity', () => {
  it('defines every var(--...) used across web/src CSS files', () => {
    const files = walkCss(path.resolve('web/src'));
    const defined = new Set<string>();
    const used = new Set<string>();

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      for (const m of content.matchAll(/(--[a-z0-9-]+)\s*:/gi)) defined.add(m[1]);
      for (const m of content.matchAll(/var\((--[a-z0-9-]+)/gi)) used.add(m[1]);
    }

    const missing = [...used].filter((name) => !defined.has(name));
    expect(missing).toEqual([]);
  });
});
