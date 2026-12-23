import type { CategoryKind, FlowKind } from '../../../shared/types.ts';
import { INCOME_ID, parentOf, TRANSFERS_ID, UNCATEGORIZED_ID } from './categories.ts';
import type { AccountRecord, TxRecord } from './types.ts';

export interface ClassifyFlowInput {
  tx: TxRecord;
  account: AccountRecord;
  categoryId: string;
  categoryKind?: CategoryKind;
  isMovement: boolean;
  isDuplicate: boolean;
  isRefund: boolean;
  today: string;
}

export function classifyFlow(input: ClassifyFlowInput): { flow: FlowKind; inTotals: boolean } {
  const { tx, account, categoryId, categoryKind, isMovement, isDuplicate, isRefund, today } = input;
  if (tx.isRemoved || isDuplicate) return { flow: 'excluded', inTotals: false };
  if (account.kind === 'BANK' && tx.status === 'PENDING' && tx.date > today) {
    return { flow: 'excluded', inTotals: false };
  }
  if (isMovement) return { flow: 'movement', inTotals: false };
  if (isRefund) return { flow: 'expense', inTotals: true };

  if (account.kind === 'BANK' && tx.type === 'CREDIT') {
    const parent = parentOf(categoryId);
    if (
      parent === INCOME_ID ||
      parent === TRANSFERS_ID ||
      categoryId === UNCATEGORIZED_ID ||
      categoryKind === 'income'
    ) {
      return { flow: 'income', inTotals: true };
    }
  }
  return { flow: 'expense', inTotals: true };
}
