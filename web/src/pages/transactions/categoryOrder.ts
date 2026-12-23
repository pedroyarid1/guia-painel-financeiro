import type { CategoryNode } from '../../../../shared/types.ts';

export function flattenCategoryNodes(nodes: CategoryNode[]): CategoryNode[] {
  const out: CategoryNode[] = [];
  for (const n of nodes) {
    out.push(n);
    for (const ch of n.children) out.push(ch);
  }
  return out;
}

export function orderCategoriesFor(
  nodes: CategoryNode[],
  currentId: string,
  frequentIds: string[] = [],
): CategoryNode[] {
  const flat = flattenCategoryNodes(nodes);
  const byId = new Map(flat.map((c) => [c.id, c]));
  const result: CategoryNode[] = [];
  const seen = new Set<string>();

  const push = (id: string) => {
    if (seen.has(id)) return;
    const hit = byId.get(id);
    if (hit) {
      seen.add(id);
      result.push(hit);
    }
  };

  push(currentId);
  for (const f of frequentIds.slice(0, 3)) push(f);
  for (const c of flat) push(c.id);
  return result;
}
