import type { CurrencyCode } from '../../../../shared/types.ts';
import { useMoneyText } from '../providers/PrivacyProvider.tsx';

export function Money({
  cents,
  currency = 'BRL',
  signed = false,
  className = '',
  tone,
}: {
  cents: number;
  currency?: CurrencyCode;
  signed?: boolean;
  instant?: boolean;
  countOnMount?: boolean;
  className?: string;
  tone?: 'positive' | 'negative' | 'muted' | 'default';
}) {
  const moneyText = useMoneyText();
  const text = moneyText(cents, currency, signed);
  const colorCls =
    tone === 'positive'
      ? 'md-text-color--positive'
      : tone === 'negative'
        ? 'md-text-color--error'
        : tone === 'muted'
          ? 'md-text-color--muted'
          : '';
  return <span className={`tabular privacy-swap ${colorCls} ${className}`}>{text}</span>;
}
