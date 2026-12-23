import type { CategorySource, MovementReason } from '../../../shared/types.ts';
import {
  BILL_PAYMENT_ID,
  INVESTMENT_INCOME_ID,
  INVESTMENTS_ID,
  mapPluggyCategory,
  OWN_TRANSFER_ID,
  UNCATEGORIZED_ID,
} from './categories.ts';
import { normalizeText } from './money.ts';
import { isInvestmentIncome } from './movements.ts';
import type { RuleRecord, TxRecord } from './types.ts';

export const BRAND_RULES: Array<[RegExp, string]> = [
  [/\b(uber ?eats|99 ?food)\b/, '11020000'],
  [/\b(uber|99 ?(?:app|pop|taxi|tecnologia)|cabify|indriver)\b/, '19050000'],
  [/\b(apple music|youtube music|amazon music|spotify|deezer|tidal)\b/, '09030000'],
  [
    /\b(netflix|disney|hbo ?max|hbo|max com|prime video|globoplay|youtube premium|paramount|crunchyroll)\b/,
    '09020000',
  ],
  [/\b(apple com bill|itunes|google one|icloud)\b/, '09040000'],
];

export const KEYWORD_RULES: Array<[RegExp, string]> = [
  [/\b(salario|folha de pagamento|pro labore|holerite)\b/, '01010000'],
  [/\b(ifood|rappi|aiqfome|delivery)\b/, '11020000'],
  [
    /\b(restaurante|hamburgueria|pizzaria|churrascaria|bistro|cafe|cafeteria|lanchonete|bar |boteco|outback|madero|starbucks|mcdonalds|burger king)\b/,
    '11010000',
  ],
  [/\b(padaria|hortifruti|acougue|feira|sacolao|panificadora)\b/, '10020000'],
  [
    /\b(supermercado|mercado|carrefour|pao de acucar|assai|atacadao|extra |sams club|muffato|zaffi|hortifruti)\b/,
    '10010000',
  ],
  [/\b(posto|shell|ipiranga|petrobras|br mania|combustivel|gasolina|etanol|gnv)\b/, '19060000'],
  [/\b(estacionamento|estapar|park|valet)\b/, '19070000'],
  [/\b(pedagio|sem parar|veloe|conectcar|taggy)\b/, '19080000'],
  [/\b(metro|cptm|onibus|bilhete unico|vlt|brt|sptrans|riocard)\b/, '19010000'],
  [/\b(ipva|detran|licenciamento|dpvat)\b/, '19090000'],
  [/\b(oficina|mecanica|pneu|borracharia|lava rapido|auto center)\b/, '19100000'],
  [/\b(farmacia|drogaria|drogasil|droga raia|pacheco|pague menos|panvel|ultrafarma)\b/, '18020000'],
  [/\b(dentista|odontologia|odonto)\b/, '18010000'],
  [/\b(otica|oticas|lentes)\b/, '18030000'],
  [/\b(clinica|hospital|laboratorio|fleury|dasa|exame|consulta|medico|terapia|psicolog)\b/, '18040000'],
  [/\b(plano de saude|unimed|amil|bradesco saude|sulamerica|notredame|hapvida)\b/, '20030000'],
  [/\b(seguro auto|porto seguro|azul seguros|tokio marine)\b/, '20040000'],
  [/\b(seguro de vida|seguro vida)\b/, '20010000'],
  [/\b(aluguel|imobiliaria|quintoandar|loft)\b/, '17010000'],
  [/\b(condominio|cond )\b/, '17070000'],
  [/\b(iptu)\b/, '17030000'],
  [/\b(sabesp|sanepar|cedae|copasa|agua e esgoto)\b/, '17040000'],
  [/\b(enel|cpfl|light|cemig|copel|celesc|energia eletrica|eletropaulo)\b/, '17050000'],
  [/\b(comgas|naturgy|ultragaz|supergasbras|gas)\b/, '17060000'],
  [/\b(leroy merlin|telhanorte|tok stok|camicado|moveis|casa e construcao)\b/, '17020000'],
  [/\b(vivo|claro|tim |oi |internet|fibra|telecom)\b/, '07010000'],
  [/\b(academia|smart fit|bluefit|bio ritmo|wellhub|gympass|totalpass|crossfit|pilates)\b/, '07030000'],
  [/\b(curso|udemy|alura|coursera|faculdade|universidade|escola|colegio|mensalidade escolar)\b/, '07020000'],
  [/\b(sympla|eventim|ingresso|ticketmaster|cinema|cinemark|uci)\b/, '07040000'],
  [
    /\b(amazon|mercado livre|mercadolivre|shopee|shein|aliexpress|magalu|magazine luiza|americanas|casas bahia)\b/,
    '08010000',
  ],
  [/\b(petz|cobasi|petshop|veterinar)\b/, '08030000'],
  [/\b(renner|zara|riachuelo|c&a|cea|hering|nike|adidas)\b/, '08040000'],
  [/\b(livraria|amazon kindle|saraiva|cultura)\b/, '08060000'],
  [/\b(decathlon|centauro|netshoes)\b/, '08070000'],
  [/\b(latam|gol linhas|azul linhas|decolar|smiles|passagem aerea)\b/, '12010000'],
  [/\b(airbnb|booking|hotel|pousada|ibis|hospedagem)\b/, '12020000'],
  [/\b(steam|playstation|xbox|nintendo|riot games|epic games)\b/, '09010000'],
  [/\b(adobe|notion|github|openai|chatgpt|aws|vercel|dropbox|google workspace|microsoft 365)\b/, '09040000'],
  [/\b(iof)\b/, '15030000'],
  [/\b(darf|receita federal|imposto de renda|das mei|simples nacional)\b/, '15010000'],
  [/\b(anuidade|tarifa cartao)\b/, '16030000'],
  [/\b(tarifa|pacote de servicos|manutencao de conta)\b/, '16010000'],
  [/\b(cashback)\b/, '08090000'],
  [/\b(doacao|ong|cruz vermelha|unicef)\b/, '13010000'],
];

const GENERIC_PATTERNS = new Set([
  'pix',
  'ted',
  'doc',
  'compra',
  'compras',
  'compra no debito',
  'compra no credito',
  'debito',
  'credito',
  'pagamento',
  'pagto',
  'pgto',
  'transferencia',
  'mercado pago',
  'pagseguro',
  'picpay',
  'stone',
  'cielo',
  'getnet',
  'rede',
  'paypal',
  'sumup',
  'saque',
  'tarifa',
  'boleto',
  'fatura',
  'cartao',
  'ifood',
  'mp',
  'pg',
]);

export function validateRulePattern(pattern: string): {
  allowed: boolean;
  normalized: string;
  reason: string | null;
} {
  const normalized = normalizeText(pattern);
  if (normalized.length < 3) {
    return { allowed: false, normalized, reason: 'Informe ao menos 3 caracteres para a regra.' };
  }
  if (GENERIC_PATTERNS.has(normalized)) {
    return {
      allowed: false,
      normalized,
      reason: `O termo "${normalized}" é muito genérico e poderia afetar compras não relacionadas.`,
    };
  }
  return { allowed: true, normalized, reason: null };
}

export function suggestedRulePattern(description: string, counterpartName?: string | null): string {
  const raw = counterpartName && counterpartName.trim().length >= 3 ? counterpartName : description;
  let clean = normalizeText(raw);
  clean = clean
    .replace(/^(ifd|mp|pg|pag|ec|ebn|dl|sq|sumup|stone|cielo)\s+/g, '')
    .replace(
      /^(pix enviado|pix recebido|compra no debito|compra cartao|pagamento efetuado|ted recebida|ted enviada)\s+/g,
      '',
    )
    .replace(/\bparc\s*\d+\s*\d+\b/g, '')
    .replace(/\b\d{2}\s*\d{2}\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const parts = clean.split(' ').filter((p) => p.length > 0 && !/^\d+$/.test(p));
  const candidate = parts.slice(0, 3).join(' ');
  return validateRulePattern(candidate).allowed ? candidate : candidate;
}

export function userRuleCategory(
  tx: Pick<TxRecord, 'description' | 'counterpartName'>,
  rules: RuleRecord[],
  knownIds: Set<string>,
): { categoryId: string; pattern: string } | null {
  const hay = normalizeText(`${tx.description} ${tx.counterpartName ?? ''}`);
  if (!hay) return null;
  let best: RuleRecord | null = null;
  let bestLen = -1;
  for (const rule of rules) {
    if (!knownIds.has(rule.categoryId)) continue;
    const pat = normalizeText(rule.pattern);
    if (!pat) continue;
    if (hay.includes(pat) && pat.length > bestLen) {
      best = rule;
      bestLen = pat.length;
    }
  }
  return best ? { categoryId: best.categoryId, pattern: best.pattern } : null;
}

export interface CategorizeInput {
  tx: TxRecord;
  accountKind: 'BANK' | 'CREDIT';
  isMovement: boolean;
  movementReason: MovementReason | null;
  manualCategoryId: string | null;
  rules: RuleRecord[];
  knownIds: Set<string>;
  refundCategoryId: string | null;
}

export interface CategorizeResult {
  categoryId: string;
  source: CategorySource;
  matchedPattern: string | null;
}

export function categorize(input: CategorizeInput): CategorizeResult {
  const { tx, accountKind, isMovement, movementReason, manualCategoryId, rules, knownIds, refundCategoryId } =
    input;

  // 1. Manual override
  if (manualCategoryId && knownIds.has(manualCategoryId)) {
    return { categoryId: manualCategoryId, source: 'manual', matchedPattern: null };
  }

  // 2. User rule (longest pattern wins, checks description + counterpartName)
  const ruleHit = userRuleCategory(tx, rules, knownIds);
  if (ruleHit) {
    return { categoryId: ruleHit.categoryId, source: 'rule', matchedPattern: ruleHit.pattern };
  }

  // 3. Paired refund inherits original purchase category
  if (refundCategoryId && knownIds.has(refundCategoryId)) {
    return { categoryId: refundCategoryId, source: 'refund', matchedPattern: null };
  }

  // 4. Investment income paid into checking account
  if (accountKind === 'BANK' && !isMovement && isInvestmentIncome(tx) && knownIds.has(INVESTMENT_INCOME_ID)) {
    return { categoryId: INVESTMENT_INCOME_ID, source: 'keyword', matchedPattern: 'rendimento' };
  }

  const hay = normalizeText(`${tx.description} ${tx.descriptionRaw ?? ''} ${tx.counterpartName ?? ''}`);

  // 5. Known brand rules override noisy bank guesses for expenses
  if (tx.spendCents > 0 && !isMovement) {
    for (const [regex, catId] of BRAND_RULES) {
      if (regex.test(hay) && knownIds.has(catId)) {
        return { categoryId: catId, source: 'keyword', matchedPattern: regex.source };
      }
    }
  }

  // 6. Bank/Pluggy suggested category (except unconfirmed 05100000 bill payment!)
  if (tx.pluggyCategoryId) {
    const isUnconfirmedBillPay = tx.pluggyCategoryId === BILL_PAYMENT_ID && movementReason !== 'bill_payment';
    if (!isUnconfirmedBillPay) {
      const mapped = mapPluggyCategory(tx.pluggyCategoryId, knownIds);
      if (mapped && mapped !== UNCATEGORIZED_ID) {
        return { categoryId: mapped, source: 'pluggy', matchedPattern: null };
      }
    }
  }

  // 7. Default movement category
  if (isMovement) {
    if (movementReason === 'bill_payment' && knownIds.has(BILL_PAYMENT_ID)) {
      return { categoryId: BILL_PAYMENT_ID, source: 'keyword', matchedPattern: 'bill_payment' };
    }
    if (movementReason === 'own_transfer' && knownIds.has(OWN_TRANSFER_ID)) {
      return { categoryId: OWN_TRANSFER_ID, source: 'keyword', matchedPattern: 'own_transfer' };
    }
    if (movementReason === 'investment' && knownIds.has(INVESTMENTS_ID)) {
      return { categoryId: INVESTMENTS_ID, source: 'keyword', matchedPattern: 'investment' };
    }
  }

  // 8. Built-in keyword rules
  for (const [regex, catId] of KEYWORD_RULES) {
    if (regex.test(hay) && knownIds.has(catId)) {
      return { categoryId: catId, source: 'keyword', matchedPattern: regex.source };
    }
  }

  // 9. Fallback
  return { categoryId: UNCATEGORIZED_ID, source: 'none', matchedPattern: null };
}
