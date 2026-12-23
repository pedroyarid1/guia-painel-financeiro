import type { CategoryKind, CategoryNode } from '../../../shared/types.ts';
import type { CategoryRecord } from './types.ts';

export const UNCATEGORIZED_ID = '99000000';
export const INVESTMENTS_ID = '03000000';
export const OWN_TRANSFER_ID = '04000000';
export const TRANSFERS_ID = '05000000';
export const BILL_PAYMENT_ID = '05100000';
export const INCOME_ID = '01000000';
export const INVESTMENT_INCOME_ID = '01060000';

export interface CategorySeed {
  id: string;
  name: string;
  color: string;
  icon: string;
  kind?: CategoryKind;
  isMovement?: boolean;
  children: Array<[string, string]>;
}

export const CATEGORY_TREE: CategorySeed[] = [
  {
    id: '01000000',
    name: 'Renda',
    color: '#2E7D32',
    icon: 'payments',
    kind: 'income',
    children: [
      ['01010000', 'Salário'],
      ['01020000', 'Aposentadoria'],
      ['01030000', 'Atividade autônoma'],
      ['01040000', 'Auxílio do governo'],
      ['01050000', 'Renda não recorrente'],
      ['01060000', 'Rendimentos de investimentos'],
    ],
  },
  {
    id: '02000000',
    name: 'Empréstimos e financiamentos',
    color: '#6D4C41',
    icon: 'account_balance',
    children: [
      ['02010000', 'Juros e cheque especial'],
      ['02020000', 'Juros cobrados'],
      ['02030000', 'Empréstimos'],
      ['02040000', 'Financiamento imobiliário'],
      ['02050000', 'Financiamento de veículo'],
      ['02060000', 'Financiamento estudantil'],
    ],
  },
  {
    id: '03000000',
    name: 'Investimentos',
    color: '#00838F',
    icon: 'trending_up',
    kind: 'movement',
    isMovement: true,
    children: [
      ['03010000', 'Aplicação automática'],
      ['03020000', 'Renda fixa'],
      ['03030000', 'Fundos'],
      ['03040000', 'Renda variável'],
      ['03050000', 'Margem'],
      ['03060000', 'Proventos e juros'],
      ['03070000', 'Previdência'],
    ],
  },
  {
    id: '04000000',
    name: 'Transferência entre contas próprias',
    color: '#78909C',
    icon: 'sync_alt',
    kind: 'movement',
    isMovement: true,
    children: [
      ['04010000', 'Mesma titularidade - dinheiro'],
      ['04020000', 'Mesma titularidade - PIX'],
      ['04030000', 'Mesma titularidade - TED'],
    ],
  },
  {
    id: '05000000',
    name: 'Transferências',
    color: '#546E7A',
    icon: 'swap_horiz',
    children: [
      ['05010000', 'Boleto'],
      ['05020000', 'Dinheiro'],
      ['05030000', 'Cheque'],
      ['05040000', 'DOC'],
      ['05050000', 'Câmbio'],
      ['05060000', 'Transferência interna'],
      ['05070000', 'PIX'],
      ['05080000', 'TED'],
      ['05090000', 'Transferência para terceiros'],
      ['05100000', 'Pagamento de cartão'],
    ],
  },
  {
    id: '06000000',
    name: 'Obrigações legais',
    color: '#8D6E63',
    icon: 'gavel',
    children: [
      ['06010000', 'Saldo bloqueado'],
      ['06020000', 'Pensão'],
    ],
  },
  {
    id: '07000000',
    name: 'Serviços',
    color: '#5E35B1',
    icon: 'home_repair_service',
    children: [
      ['07010000', 'Telecomunicações'],
      ['07020000', 'Educação'],
      ['07030000', 'Academia e bem-estar'],
      ['07040000', 'Ingressos e eventos'],
    ],
  },
  {
    id: '08000000',
    name: 'Compras',
    color: '#D81B60',
    icon: 'shopping_bag',
    children: [
      ['08010000', 'Compras online'],
      ['08020000', 'Eletrônicos'],
      ['08030000', 'Pet'],
      ['08040000', 'Roupas'],
      ['08050000', 'Infantil e brinquedos'],
      ['08060000', 'Livraria'],
      ['08070000', 'Artigos esportivos'],
      ['08080000', 'Papelaria'],
      ['08090000', 'Cashback'],
    ],
  },
  {
    id: '09000000',
    name: 'Serviços digitais',
    color: '#3949AB',
    icon: 'subscriptions',
    children: [
      ['09010000', 'Jogos'],
      ['09020000', 'Streaming de vídeo'],
      ['09030000', 'Streaming de música'],
      ['09040000', 'Apps e armazenamento'],
    ],
  },
  {
    id: '10000000',
    name: 'Mercado',
    color: '#43A047',
    icon: 'shopping_cart',
    children: [
      ['10010000', 'Supermercado'],
      ['10020000', 'Padaria e hortifrúti'],
    ],
  },
  {
    id: '11000000',
    name: 'Alimentação',
    color: '#FB8C00',
    icon: 'restaurant',
    children: [
      ['11010000', 'Restaurantes e bares'],
      ['11020000', 'Delivery'],
    ],
  },
  {
    id: '12000000',
    name: 'Viagem',
    color: '#039BE5',
    icon: 'flight',
    children: [
      ['12010000', 'Passagens aéreas'],
      ['12020000', 'Hospedagem'],
      ['12030000', 'Programas de milhas'],
      ['12040000', 'Ônibus'],
    ],
  },
  {
    id: '13000000',
    name: 'Doações',
    color: '#AD1457',
    icon: 'volunteer_activism',
    children: [['13010000', 'Doações']],
  },
  {
    id: '14000000',
    name: 'Apostas',
    color: '#6A1B9A',
    icon: 'casino',
    children: [
      ['14010000', 'Loteria'],
      ['14020000', 'Apostas online'],
    ],
  },
  {
    id: '15000000',
    name: 'Impostos',
    color: '#795548',
    icon: 'receipt_long',
    children: [
      ['15010000', 'Imposto de renda'],
      ['15020000', 'Impostos sobre investimentos'],
      ['15030000', 'IOF'],
    ],
  },
  {
    id: '16000000',
    name: 'Tarifas bancárias',
    color: '#9E9D24',
    icon: 'credit_score',
    children: [
      ['16010000', 'Tarifa de conta'],
      ['16020000', 'Tarifa de transferência e saque'],
      ['16030000', 'Tarifas de cartão'],
    ],
  },
  {
    id: '17000000',
    name: 'Moradia',
    color: '#F4511E',
    icon: 'home',
    children: [
      ['17010000', 'Aluguel'],
      ['17020000', 'Casa e utensílios'],
      ['17030000', 'IPTU'],
      ['17040000', 'Água'],
      ['17050000', 'Energia'],
      ['17060000', 'Gás'],
      ['17070000', 'Condomínio'],
    ],
  },
  {
    id: '18000000',
    name: 'Saúde',
    color: '#E53935',
    icon: 'medical_services',
    children: [
      ['18010000', 'Dentista'],
      ['18020000', 'Farmácia'],
      ['18030000', 'Ótica'],
      ['18040000', 'Clínicas e exames'],
    ],
  },
  {
    id: '19000000',
    name: 'Transporte',
    color: '#1E88E5',
    icon: 'directions_car',
    children: [
      ['19010000', 'Transporte público'],
      ['19020000', 'Aluguel de carro'],
      ['19030000', 'Bicicleta'],
      ['19050000', 'Táxi e aplicativos'],
      ['19060000', 'Combustível'],
      ['19070000', 'Estacionamento'],
      ['19080000', 'Pedágio'],
      ['19090000', 'IPVA e taxas'],
      ['19100000', 'Manutenção do veículo'],
      ['19110000', 'Multas'],
    ],
  },
  {
    id: '20000000',
    name: 'Seguros',
    color: '#00897B',
    icon: 'shield',
    children: [
      ['20010000', 'Seguro de vida'],
      ['20020000', 'Seguro residencial'],
      ['20030000', 'Plano de saúde'],
      ['20040000', 'Seguro de veículo'],
    ],
  },
  {
    id: '21000000',
    name: 'Lazer',
    color: '#C0CA33',
    icon: 'celebration',
    children: [['21010000', 'Lazer']],
  },
  {
    id: UNCATEGORIZED_ID,
    name: 'Sem categoria',
    color: '#9E9E9E',
    icon: 'help',
    children: [],
  },
];

export interface CustomCategoryInput {
  id: string;
  name?: string;
  color?: string;
  icon?: string;
  kind?: CategoryKind;
  parentId?: string;
  children?: Array<{ id: string; name: string; icon?: string }>;
}

const VALID_ID = /^\d{8}$/;
const VALID_HEX = /^#[0-9a-fA-F]{6}$/;

export function parentOf(categoryId: string): string {
  if (!VALID_ID.test(categoryId)) return UNCATEGORIZED_ID;
  return `${categoryId.slice(0, 2)}000000`;
}

export function isMovementParent(categoryId: string): boolean {
  const p = parentOf(categoryId);
  return p === INVESTMENTS_ID || p === OWN_TRANSFER_ID;
}

export function parseCustomCategories(raw: unknown): CustomCategoryInput[] {
  if (!Array.isArray(raw)) return [];
  const valid: CustomCategoryInput[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim() : '';
    if (!VALID_ID.test(id) || id === UNCATEGORIZED_ID) continue;
    const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : undefined;
    const color = typeof obj.color === 'string' && VALID_HEX.test(obj.color) ? obj.color : undefined;
    const icon = typeof obj.icon === 'string' && /^[a-z0-9_]+$/.test(obj.icon) ? obj.icon : undefined;
    const kind: CategoryKind | undefined =
      obj.kind === 'income' || obj.kind === 'movement' || obj.kind === 'expense' ? obj.kind : undefined;
    const parentId =
      typeof obj.parentId === 'string' && VALID_ID.test(obj.parentId) ? obj.parentId : undefined;
    const children: Array<{ id: string; name: string; icon?: string }> = [];
    if (Array.isArray(obj.children)) {
      for (const ch of obj.children) {
        if (!ch || typeof ch !== 'object') continue;
        const c = ch as Record<string, unknown>;
        const cid = typeof c.id === 'string' ? c.id.trim() : '';
        const cname = typeof c.name === 'string' ? c.name.trim() : '';
        const cicon = typeof c.icon === 'string' && /^[a-z0-9_]+$/.test(c.icon) ? c.icon : undefined;
        if (!VALID_ID.test(cid) || !cname) continue;
        children.push({ id: cid, name: cname, icon: cicon });
      }
    }
    valid.push({ id, name, color, icon, kind, parentId, children });
  }
  return valid;
}

export function flatCategories(custom: CustomCategoryInput[] = []): CategoryRecord[] {
  const byParent = new Map<string, CategorySeed>();
  for (const seed of CATEGORY_TREE) {
    byParent.set(seed.id, { ...seed, children: [...seed.children] });
  }
  const extraParents: CategorySeed[] = [];
  const extraChildIcons = new Map<string, string>();
  const builtInParentMap = new Map(CATEGORY_TREE.map((c) => [c.id, c]));

  for (const entry of custom) {
    // Allow adding custom subcategories under an existing built-in parent
    if (entry.parentId && builtInParentMap.has(entry.parentId) && entry.name) {
      const target = byParent.get(entry.parentId)!;
      if (!target.children.some(([cid]) => cid === entry.id)) {
        target.children.push([entry.id, entry.name]);
      }
      if (entry.icon) extraChildIcons.set(entry.id, entry.icon);
      continue;
    }
    if (builtInParentMap.has(entry.id)) {
      const target = byParent.get(entry.id)!;
      for (const ch of entry.children ?? []) {
        if (!target.children.some(([cid]) => cid === ch.id)) {
          target.children.push([ch.id, ch.name]);
        }
        if (ch.icon) extraChildIcons.set(ch.id, ch.icon);
      }
      continue;
    }
    if (!entry.name) continue;
    extraParents.push({
      id: entry.id,
      name: entry.name,
      color: entry.color ?? '#558B2F',
      icon: entry.icon ?? 'label',
      kind: entry.kind ?? 'expense',
      isMovement: entry.kind === 'movement',
      children: (entry.children ?? []).map((ch) => {
        if (ch.icon) extraChildIcons.set(ch.id, ch.icon);
        return [ch.id, ch.name] as [string, string];
      }),
    });
  }

  const ordered: CategorySeed[] = [];
  for (const seed of CATEGORY_TREE) {
    if (seed.id === UNCATEGORIZED_ID) {
      ordered.push(...extraParents);
    }
    ordered.push(byParent.get(seed.id)!);
  }

  const rows: CategoryRecord[] = [];
  let sort = 10;
  for (const parent of ordered) {
    const kind: CategoryKind = parent.kind ?? (parent.isMovement ? 'movement' : 'expense');
    const isMovement = Boolean(parent.isMovement || kind === 'movement');
    rows.push({
      id: parent.id,
      name: parent.name,
      parentId: null,
      color: parent.color,
      sort,
      isMovement,
      icon: parent.icon,
      kind,
    });
    sort += 10;
    for (const [cid, cname] of parent.children) {
      rows.push({
        id: cid,
        name: cname,
        parentId: parent.id,
        color: parent.color,
        sort,
        isMovement,
        icon: extraChildIcons.get(cid) ?? parent.icon,
        kind,
      });
      sort += 1;
    }
  }
  return rows;
}

export function categoryTree(records: CategoryRecord[]): CategoryNode[] {
  const parents = new Map<string, CategoryNode>();
  const ordered = [...records].sort((a, b) => a.sort - b.sort);
  for (const rec of ordered) {
    if (rec.parentId === null) {
      parents.set(rec.id, {
        id: rec.id,
        name: rec.name,
        parentId: null,
        color: rec.color,
        icon: rec.icon,
        kind: rec.kind,
        isMovement: rec.isMovement,
        children: [],
      });
    }
  }
  for (const rec of ordered) {
    if (rec.parentId !== null) {
      const parent = parents.get(rec.parentId);
      if (parent) {
        parent.children.push({
          id: rec.id,
          name: rec.name,
          parentId: rec.parentId,
          color: rec.color,
          icon: rec.icon,
          kind: rec.kind,
          isMovement: rec.isMovement,
          children: [],
        });
      }
    }
  }
  return [...parents.values()];
}

export function mapPluggyCategory(
  pluggyCategoryId: string | null | undefined,
  knownIds: Set<string>,
): string | null {
  if (!pluggyCategoryId) return null;
  const clean = pluggyCategoryId.trim();
  if (!VALID_ID.test(clean)) return null;
  if (knownIds.has(clean)) return clean;
  const p = parentOf(clean);
  if (knownIds.has(p)) return p;
  return null;
}
