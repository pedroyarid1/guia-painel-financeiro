import { getMonthCutoffDay, type SqliteDb } from '../db/index.ts';
import {
  loadAccounts,
  loadBills,
  loadCategories,
  loadOverrides,
  loadRules,
  loadTransactions,
} from '../db/rows.ts';
import { findFullPurchaseDuplicates, statementMonthFor } from '../domain/cards.ts';
import { categorize } from '../domain/categorize.ts';
import { classifyFlow } from '../domain/flow.ts';
import { normalizeText } from '../domain/money.ts';
import {
  applyMovementOverride,
  detectMovement,
  isRefund,
  matchRefunds,
  pairOwnTransfers,
} from '../domain/movements.ts';
import type { CategoryRecord } from '../domain/types.ts';

/**
 * Recomputes statement_month, duplicates, movements, layered categories,
 * flow, in_totals, review_flag and SQL accent-free search_text in a single transaction,
 * issuing SQL UPDATEs only for rows whose derived columns actually changed.
 */
export function deriveTransactions(db: SqliteDb, today: string): { updatedCount: number } {
  const accounts = loadAccounts(db, false);
  const accountsById = new Map(accounts.map((a) => [a.accountId, a]));
  const bills = loadBills(db);
  const txs = loadTransactions(db, false);
  const categories = loadCategories(db);
  const categoriesById = new Map<string, CategoryRecord>(categories.map((c) => [c.id, c]));
  const knownIds = new Set(categories.map((c) => c.id));
  const rules = loadRules(db);
  const overrides = loadOverrides(db);
  const monthCutoffDay = getMonthCutoffDay(db);

  const owners = [...new Set(accounts.map((a) => a.owner).filter((v): v is string => Boolean(v)))];
  const taxDocs = [...new Set(accounts.map((a) => a.taxNumber).filter((v): v is string => Boolean(v)))];

  const dupes = findFullPurchaseDuplicates(txs, accountsById);
  const ownPairs = pairOwnTransfers(txs, accountsById);
  const refundMatches = matchRefunds(txs, accountsById);
  const pairedRefundKeys = new Set(refundMatches.keys());

  // First pass: resolve statementMonth, movement, category (non-refund first so refunds inherit resolved purchase category)
  const resolvedCategory = new Map<string, string>();
  const intermediate = new Map<
    string,
    {
      statementMonth: string;
      isDuplicate: boolean;
      duplicateOf: string | null;
      isMovement: boolean;
      movementReason: string | null;
      reviewFlag: string | null;
      manualCategoryId: string | null;
    }
  >();

  for (const tx of txs) {
    const acc = accountsById.get(tx.accountId);
    if (!acc) continue;
    const ov = overrides.get(tx.localKey);
    const statementMonth = statementMonthFor(tx, acc, bills, monthCutoffDay, ov?.statementMonth ?? null);
    const duplicateOf = dupes.get(tx.localKey) ?? null;
    const isDuplicate = duplicateOf !== null;
    const detected = detectMovement(tx, acc, bills, ownPairs, owners, taxDocs);
    const mov = applyMovementOverride(detected, ov?.isMovement);
    intermediate.set(tx.localKey, {
      statementMonth,
      isDuplicate,
      duplicateOf,
      isMovement: mov.isMovement,
      movementReason: mov.reason,
      reviewFlag: detected.reviewFlag,
      manualCategoryId: ov?.categoryId ?? null,
    });
    if (!refundMatches.has(tx.localKey)) {
      const cat = categorize({
        tx,
        accountKind: acc.kind,
        isMovement: mov.isMovement,
        movementReason: mov.reason,
        manualCategoryId: ov?.categoryId ?? null,
        rules,
        knownIds,
        refundCategoryId: null,
      });
      resolvedCategory.set(tx.localKey, cat.categoryId);
    }
  }

  const update = db.prepare(`
    UPDATE transactions SET
      statement_month = @statementMonth,
      category_id = @categoryId,
      category_source = @categorySource,
      is_movement = @isMovement,
      movement_reason = @movementReason,
      is_duplicate = @isDuplicate,
      duplicate_of = @duplicateOf,
      in_totals = @inTotals,
      flow = @flow,
      refund_of = @refundOf,
      review_flag = @reviewFlag,
      search_text = @searchText
    WHERE local_key = @localKey
  `);

  let updatedCount = 0;
  db.transaction(() => {
    for (const tx of txs) {
      const acc = accountsById.get(tx.accountId);
      const mid = intermediate.get(tx.localKey);
      if (!acc || !mid) continue;
      const ov = overrides.get(tx.localKey);
      const refundOf = refundMatches.get(tx.localKey) ?? null;
      const refundCat = refundOf ? (resolvedCategory.get(refundOf) ?? null) : null;

      const cat = categorize({
        tx,
        accountKind: acc.kind,
        isMovement: mid.isMovement,
        movementReason: mid.movementReason as any,
        manualCategoryId: mid.manualCategoryId,
        rules,
        knownIds,
        refundCategoryId: refundCat,
      });

      const catRecord = categoriesById.get(cat.categoryId);
      const flowRes = classifyFlow({
        tx,
        account: acc,
        categoryId: cat.categoryId,
        categoryKind: catRecord?.kind,
        isMovement: mid.isMovement,
        isDuplicate: mid.isDuplicate,
        isRefund: isRefund(tx, pairedRefundKeys),
        today,
      });

      const searchText = normalizeText(
        `${tx.description} ${tx.descriptionRaw ?? ''} ${tx.counterpartName ?? ''} ${catRecord?.name ?? ''} ${acc.name} ${acc.institution} ${ov?.note ?? ''}`,
      );

      const changed =
        tx.statementMonth !== mid.statementMonth ||
        tx.categoryId !== cat.categoryId ||
        tx.categorySource !== cat.source ||
        tx.isMovement !== mid.isMovement ||
        tx.movementReason !== mid.movementReason ||
        tx.isDuplicate !== mid.isDuplicate ||
        tx.duplicateOf !== mid.duplicateOf ||
        tx.inTotals !== flowRes.inTotals ||
        tx.flow !== flowRes.flow ||
        tx.refundOf !== refundOf ||
        tx.reviewFlag !== mid.reviewFlag ||
        tx.searchText !== searchText;

      if (changed) {
        update.run({
          localKey: tx.localKey,
          statementMonth: mid.statementMonth,
          categoryId: cat.categoryId,
          categorySource: cat.source,
          isMovement: mid.isMovement ? 1 : 0,
          movementReason: mid.movementReason,
          isDuplicate: mid.isDuplicate ? 1 : 0,
          duplicateOf: mid.duplicateOf,
          inTotals: flowRes.inTotals ? 1 : 0,
          flow: flowRes.flow,
          refundOf,
          reviewFlag: mid.reviewFlag,
          searchText,
        });
        updatedCount += 1;
      }
    }
  })();

  return { updatedCount };
}
