import type { TransactionDto } from '../../../../shared/types.ts';
import { Icon } from '../components/Icon.tsx';
import { formatDate, formatMonth, prettyDescription } from '../format.ts';
import { CategoryIcon } from './Category.tsx';
import { Money } from './Money.tsx';

export function TransactionRow({
  tx,
  onClick,
  onConfirm,
  morphActive = false,
}: {
  tx: TransactionDto;
  onClick: () => void;
  onConfirm?: () => void;
  morphActive?: boolean;
}) {
  const isIncome = tx.amountCents < 0 && tx.flow === 'income';
  const isRefund = tx.amountCents < 0 && tx.flow === 'expense';
  const displayAmount = tx.flow === 'income' ? Math.abs(tx.amountCents) : -tx.amountCents;
  const showCompTag =
    (tx.accountKind === 'BANK' || tx.statementMonthOverridden) && tx.statementMonth !== tx.date.slice(0, 7);

  return (
    <div
      className={`fin-tx-row md-state-layer ${tx.isRemoved || tx.isDuplicate ? 'is-muted' : ''}`}
      style={{ viewTransitionName: morphActive ? 'shared-detail' : undefined }}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
    >
      <div className="fin-tx-icon-wrap">
        <CategoryIcon color={tx.categoryColor} icon={tx.categoryIcon} size={38} />
        {tx.needsReview && (
          <span role="img" className="fin-tx-review-dot" title="Para revisar" aria-label="Para revisar" />
        )}
      </div>

      <div className="fin-tx-body">
        <div className="fin-tx-title md-truncate">{prettyDescription(tx.description)}</div>
        <div className="fin-tx-meta">
          <span>{tx.categoryName}</span>
          <span>·</span>
          <span className="md-truncate">{tx.accountName}</span>
          <span>·</span>
          <span>{formatDate(tx.date)}</span>
        </div>
        {(tx.totalInstallments && tx.totalInstallments > 1) ||
        tx.status === 'PENDING' ||
        tx.isMovement ||
        tx.isDuplicate ||
        tx.isRemoved ||
        tx.note ||
        showCompTag ? (
          <div className="fin-tx-tags">
            {showCompTag && (
              <span
                className="fin-tag"
                title={`Conta em ${formatMonth(tx.statementMonth, 'long')}${tx.statementMonthOverridden ? ' (ajustado manualmente)' : ' (virada do mês)'}`}
              >
                Comp. {formatMonth(tx.statementMonth, 'short')}
              </span>
            )}
            {tx.installmentNumber && tx.totalInstallments && tx.totalInstallments > 1 && (
              <span className="fin-tag">
                {tx.installmentNumber}/{tx.totalInstallments}
              </span>
            )}
            {tx.status === 'PENDING' && <span className="fin-tag fin-tag--warn">Pendente</span>}
            {tx.isMovement && <span className="fin-tag">Movimentação</span>}
            {tx.isDuplicate && <span className="fin-tag fin-tag--warn">Duplicada</span>}
            {tx.isRemoved && <span className="fin-tag fin-tag--err">Removida</span>}
            {tx.note && (
              <span className="fin-tag fin-tag--note" title={tx.note}>
                Nota
              </span>
            )}
          </div>
        ) : null}
      </div>

      <div className="fin-tx-right">
        <Money
          cents={displayAmount}
          signed={isIncome || isRefund}
          tone={isIncome || isRefund ? 'positive' : tx.isMovement ? 'muted' : 'default'}
          className="fin-tx-amount"
        />
        {onConfirm && tx.needsReview && tx.reviewReason !== 'uncategorized' && (
          <button
            type="button"
            className="md-icon-btn md-icon-btn--tonal md-icon-btn--sm"
            aria-label="Confirmar categoria"
            title="Confirmar categoria"
            onClick={(e) => {
              e.stopPropagation();
              onConfirm();
            }}
          >
            <Icon name="check" size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
