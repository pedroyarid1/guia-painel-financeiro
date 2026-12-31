import { links } from '../../../shared/links.ts';
import type { InsightTextPart, InsightThresholds } from '../../../shared/types.ts';
import { addDays, daysInMonth, diffDays, isoWeekday } from './dates.ts';
import { isNubankCaixinha } from './investment-names.ts';
import { isFgcEligible } from './investments.ts';
import { avgUpToDay, countedParents, detectRecurring, findDuplicateCharges } from './spending.ts';
import type {
  AccountSnapshotRecord,
  CategoryRecord,
  InsightCandidate,
  InvestmentRecord,
  ItemRecord,
  TxRecord,
} from './types.ts';

export function splitInsightText(text: string): InsightTextPart[] {
  const parts: InsightTextPart[] = [];
  const regex = /\{\{money:(-?\d+)\}\}/g;
  let last = 0;
  let match: RegExpExecArray | null = regex.exec(text);
  while (match !== null) {
    if (match.index > last) {
      parts.push({ text: text.slice(last, match.index) });
    }
    parts.push({ cents: Number(match[1]) });
    last = match.index + match[0].length;
    match = regex.exec(text);
  }
  if (last < text.length) {
    parts.push({ text: text.slice(last) });
  }
  return parts;
}

export interface InsightInput {
  today: string;
  thresholds: InsightThresholds;
  txs: TxRecord[];
  categoriesById: Map<string, CategoryRecord>;
  items: ItemRecord[];
  accountSnapshots: AccountSnapshotRecord[];
  investments: InvestmentRecord[];
  positions: Array<{ issuer: string; balanceCents: number; members: InvestmentRecord[] }>;
  manualValueItems: Array<{ id: number; name: string; referenceDate: string }>;
  cards: Array<{
    accountId: string;
    displayName: string;
    currentBillCents: number;
    previousBillCents: number[];
    billCheckAvailable: boolean;
  }>;
  reviewCount: number;
  currentMonth?: string;
}

export function generateInsights(input: InsightInput): InsightCandidate[] {
  const { today, thresholds: cfg, txs, categoriesById } = input;
  const currentMonth = input.currentMonth ?? today.slice(0, 7);
  const inRollover = today.slice(0, 7) < currentMonth;
  const day = Number(today.slice(8, 10));
  const pace = inRollover ? 0 : day / daysInMonth(currentMonth);
  const out: InsightCandidate[] = [];

  // 1. spending_outlier (using cumulative historical avgUpToDay to prevent day-1 fixed-cost false positives)
  if (pace >= cfg.spendingOutlier.minPace) {
    const { counted } = countedParents(txs, currentMonth, 'bill', categoriesById);
    for (const [parentId, spent] of counted) {
      if (spent < cfg.spendingOutlier.minAmountCents) continue;
      const hist = avgUpToDay(
        txs,
        currentMonth,
        day,
        cfg.spendingOutlier.months,
        'bill',
        categoriesById,
        parentId,
      );
      const expected =
        hist.avgUpToCutoffCents > 0 ? hist.avgUpToCutoffCents : Math.round(hist.avgTotalCents * pace);
      if (expected <= 0) continue;
      const diff = spent - expected;
      if (spent >= expected * cfg.spendingOutlier.ratio && diff >= cfg.spendingOutlier.minDifferenceCents) {
        const catName = categoriesById.get(parentId)?.name ?? 'Categoria';
        out.push({
          id: `spending_outlier:${parentId}:${currentMonth}`,
          type: 'spending_outlier',
          severity: spent >= expected * 1.7 ? 'alert' : 'warning',
          title: `${catName} acima do ritmo esperado`,
          body: `Você já gastou {{money:${spent}}} em ${catName} este mês, {{money:${diff}}} acima do habitual até o dia ${day} ({{money:${expected}}}).`,
          amountCents: diff,
          relevance: Math.min(100, 60 + diff / 1000),
          link: links.spending({ categoryId: parentId, month: currentMonth }),
          relatedJson: JSON.stringify({ categoryId: parentId, spent, expected }),
        });
      }
    }
  }

  // 2. duplicate_charge
  for (const dup of findDuplicateCharges(
    txs,
    today,
    cfg.duplicateCharge.maxDays,
    cfg.duplicateCharge.lookbackDays,
  )) {
    out.push({
      id: `duplicate_charge:${dup.first.localKey}:${dup.second.localKey}`,
      type: 'duplicate_charge',
      severity: 'warning',
      title: `Possível cobrança duplicada: ${dup.merchant}`,
      body: `Duas compras de {{money:${dup.first.spendCents}}} em ${dup.merchant} com ${dup.gapDays} dia(s) de intervalo.`,
      amountCents: dup.first.spendCents,
      relevance: 85,
      link: links.transactions({ q: dup.merchant, period: '30d' }),
      relatedJson: JSON.stringify({ keys: [dup.first.localKey, dup.second.localKey] }),
    });
  }

  // 3. subscription_change
  for (const rec of detectRecurring(txs, today, cfg.subscriptionChange.increasePct)) {
    if (rec.status === 'new') {
      out.push({
        id: `subscription_change:new:${rec.key}`,
        type: 'subscription_change',
        severity: 'info',
        title: `Nova assinatura detectada: ${rec.description}`,
        body: `Cobrança mensal estimada de {{money:${rec.lastCents}}} detectada recentemente.`,
        amountCents: rec.lastCents,
        relevance: 55,
        link: links.spending({ section: 'recorrencias' }),
        relatedJson: null,
      });
    } else if (rec.status === 'increased' && rec.previousCents !== null) {
      const inc = rec.lastCents - rec.previousCents;
      out.push({
        id: `subscription_change:inc:${rec.key}:${rec.lastDate}`,
        type: 'subscription_change',
        severity: 'warning',
        title: `Assinatura mais cara: ${rec.description}`,
        body: `Subiu de {{money:${rec.previousCents}}} para {{money:${rec.lastCents}}} (+${rec.changePct?.toFixed(1).replace('.', ',')}%).`,
        amountCents: inc,
        relevance: 70,
        link: links.spending({ section: 'recorrencias' }),
        relatedJson: null,
      });
    }
  }

  // 4. idle_cash
  const histSpend = avgUpToDay(txs, currentMonth, day, cfg.idleCash.months, 'bill', categoriesById);
  if (histSpend.avgTotalCents > 0) {
    const minSnapDate = addDays(today, -cfg.idleCash.days);
    const byDate = new Map<string, number>();
    for (const s of input.accountSnapshots) {
      if (s.date < minSnapDate || s.liabilityCents !== null) continue;
      byDate.set(s.date, (byDate.get(s.date) ?? 0) + s.balanceCents);
    }
    const vals = [...byDate.values()];
    const threshold = Math.round(histSpend.avgTotalCents * cfg.idleCash.multiple);
    if (vals.length >= Math.min(15, cfg.idleCash.days) && vals.every((v) => v > threshold)) {
      const latestBal = vals[vals.length - 1];
      out.push({
        id: `idle_cash:${currentMonth}`,
        type: 'idle_cash',
        severity: 'info',
        title: 'Dinheiro parado em conta corrente',
        body: `Seu saldo ficou acima de {{money:${threshold}}} nos últimos ${cfg.idleCash.days} dias (atual: {{money:${latestBal}}}).`,
        amountCents: latestBal,
        relevance: 50,
        link: links.investments(),
        relatedJson: null,
      });
    }
  }

  // 5. issuer_concentration (FGC alert restricted to eligible subtypes!)
  const totalInv = input.positions.reduce((s, p) => s + p.balanceCents, 0);
  if (totalInv > 0) {
    const byIssuer = new Map<string, { total: number; fgc: number }>();
    for (const pos of input.positions) {
      if (pos.issuer === 'Tesouro Nacional' || pos.issuer === 'Sem emissor') continue;
      const entry = byIssuer.get(pos.issuer) ?? { total: 0, fgc: 0 };
      entry.total += pos.balanceCents;
      for (const m of pos.members) {
        if (isFgcEligible(m)) entry.fgc += m.balanceCents;
      }
      byIssuer.set(pos.issuer, entry);
    }
    for (const [issuer, entry] of byIssuer) {
      const share = entry.total / totalInv;
      if (share > cfg.issuerConcentration.maxShare) {
        const overFgc = entry.fgc > cfg.issuerConcentration.fgcLimitCents;
        const pct = Math.round(share * 1000) / 10;
        out.push({
          id: `issuer_concentration:${issuer}:${currentMonth}`,
          type: 'issuer_concentration',
          severity: overFgc ? 'alert' : 'warning',
          title: overFgc ? `Acima do teto do FGC em ${issuer}` : `Concentração elevada em ${issuer}`,
          body: overFgc
            ? `Você tem {{money:${entry.fgc}}} em títulos elegíveis ao FGC (CDB/LCI/LCA/LC/RDB) de ${issuer}, acima do limite de {{money:${cfg.issuerConcentration.fgcLimitCents}}}.`
            : `${issuer} concentra ${pct.toFixed(1).replace('.', ',')}% da carteira ({{money:${entry.total}}}).`,
          amountCents: entry.total,
          relevance: overFgc ? 95 : 65,
          link: links.investments(),
          relatedJson: JSON.stringify({ issuer, share, fgcCents: entry.fgc }),
        });
      }
    }
  }

  // 6. maturity_soon (excluding Nubank Caixinhas)
  for (const inv of input.investments) {
    if (inv.isRemoved || !inv.dueDate || isNubankCaixinha(inv)) continue;
    const daysLeft = diffDays(today, inv.dueDate);
    if (daysLeft >= 0 && daysLeft <= cfg.maturitySoon.days && inv.balanceCents > 0) {
      out.push({
        id: `maturity_soon:${inv.investmentId}:${inv.dueDate}`,
        type: 'maturity_soon',
        severity: 'info',
        title: `Vencimento próximo: ${inv.name}`,
        body: `Aplicação de {{money:${inv.balanceCents}}} vence em ${daysLeft} dia(s) (${inv.dueDate.split('-').reverse().join('/')}).`,
        amountCents: inv.balanceCents,
        relevance: 60 + Math.max(0, 30 - daysLeft),
        link: links.investments({ positionId: inv.investmentId }),
        relatedJson: null,
      });
    }
  }

  // 7. bill_above_normal
  for (const card of input.cards) {
    if (!card.billCheckAvailable || card.previousBillCents.length < 2) continue;
    const avg = card.previousBillCents.reduce((s, v) => s + v, 0) / card.previousBillCents.length;
    if (avg <= 0) continue;
    if (card.currentBillCents > avg * cfg.billAboveNormal.ratio) {
      const roundedAvg = Math.round(avg);
      out.push({
        id: `bill_above_normal:${card.accountId}:${currentMonth}`,
        type: 'bill_above_normal',
        severity: 'warning',
        title: `Fatura acima do normal: ${card.displayName}`,
        body: `A fatura estimada está em {{money:${card.currentBillCents}}}, frente à média de {{money:${roundedAvg}}}.`,
        amountCents: card.currentBillCents - roundedAvg,
        relevance: 78,
        link: links.cards({ accountId: card.accountId }),
        relatedJson: null,
      });
    }
  }

  // 8. review_pending
  if (input.reviewCount >= cfg.reviewPending.minCount) {
    out.push({
      id: `review_pending:${currentMonth}`,
      type: 'review_pending',
      severity: 'info',
      title: `${input.reviewCount} transação(ões) para revisar`,
      body: `Confirme as categorias sugeridas deste mês para manter seus relatórios exatos.`,
      amountCents: null,
      relevance: 72,
      link: links.transactions({ review: true, period: 'month', month: currentMonth }),
      relatedJson: null,
    });
  }

  // 9. authorization_expiring
  for (const item of input.items) {
    if (!item.consentExpiresAt) continue;
    const daysLeft = diffDays(today, item.consentExpiresAt.slice(0, 10));
    if (daysLeft <= cfg.authorizationExpiring.warnDays) {
      out.push({
        id: `authorization_expiring:${item.itemId}`,
        type: 'authorization_expiring',
        severity: daysLeft <= 0 ? 'alert' : 'warning',
        title:
          daysLeft <= 0
            ? `Autorização vencida: ${item.institution}`
            : `Autorização vencendo: ${item.institution}`,
        body:
          daysLeft <= 0
            ? `Renove a autorização do Meu Pluggy para continuar recebendo dados de ${item.institution}.`
            : `A autorização de ${item.institution} expira em ${daysLeft} dia(s).`,
        amountCents: null,
        relevance: daysLeft <= 0 ? 100 : 82,
        link: links.connections(),
        relatedJson: null,
      });
    }
  }

  // 10. account_stale
  for (const item of input.items) {
    if (!item.sourceUpdatedAt) continue;
    const staleDays = diffDays(item.sourceUpdatedAt.slice(0, 10), today);
    if (staleDays >= cfg.accountStale.days) {
      out.push({
        id: `account_stale:${item.itemId}`,
        type: 'account_stale',
        severity: 'warning',
        title: `${item.institution} sem novidades há ${staleDays} dias`,
        body: `A última atualização enviada pela fonte foi em ${item.sourceUpdatedAt.slice(0, 10).split('-').reverse().join('/')}.`,
        amountCents: null,
        relevance: 68,
        link: links.connections(),
        relatedJson: null,
      });
    }
  }

  // 11. weekly_summary (starting Monday)
  const weekday = isoWeekday(today);
  if (weekday >= cfg.weeklySummary.weekday) {
    const thisMonday = addDays(today, -(weekday - 1));
    const prevMonday = addDays(thisMonday, -7);
    const prevSunday = addDays(thisMonday, -1);
    let weekTotal = 0;
    const byCat = new Map<string, number>();
    for (const tx of txs) {
      if (tx.flow !== 'expense' || tx.isRemoved || tx.isDuplicate || tx.spendCents <= 0) continue;
      if (tx.date < prevMonday || tx.date > prevSunday) continue;
      weekTotal += tx.spendCents;
      const pid = `${tx.categoryId.slice(0, 2)}000000`;
      byCat.set(pid, (byCat.get(pid) ?? 0) + tx.spendCents);
    }
    if (weekTotal > 0) {
      const top = [...byCat.entries()].sort((a, b) => b[1] - a[1])[0];
      const topName = top ? (categoriesById.get(top[0])?.name ?? 'Geral') : 'Geral';
      out.push({
        id: `weekly_summary:${prevMonday}`,
        type: 'weekly_summary',
        severity: 'info',
        title: `Resumo da semana passada`,
        body: `Você gastou {{money:${weekTotal}}} entre ${prevMonday.slice(5).split('-').reverse().join('/')} e ${prevSunday.slice(5).split('-').reverse().join('/')}. Maior categoria: ${topName} ({{money:${top?.[1] ?? 0}}}).`,
        amountCents: weekTotal,
        relevance: 40,
        link: links.transactions({ period: 'custom', from: prevMonday, to: prevSunday, type: 'expense' }),
        relatedJson: null,
      });
    }
  }

  // 12. manual_stale
  for (const m of input.manualValueItems) {
    const age = diffDays(m.referenceDate, today);
    if (age > cfg.manualStale.days) {
      out.push({
        id: `manual_stale:${m.id}`,
        type: 'manual_stale',
        severity: 'info',
        title: `Atualize o valor de ${m.name}`,
        body: `Lançamento manual sem atualização há ${age} dias.`,
        amountCents: null,
        relevance: 45,
        link: links.investments({ positionId: `man_${m.id}` }),
        relatedJson: null,
      });
    }
  }

  return out.sort((a, b) => b.relevance - a.relevance);
}
