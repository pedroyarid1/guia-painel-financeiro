import { Icon } from '../components/Icon.tsx';
import { formatPct } from '../format.ts';
import { useMoneyText } from '../providers/PrivacyProvider.tsx';

export function Delta({
  value,
  kind = 'pct',
  goodWhen = 'up',
  pill = true,
  label,
}: {
  value: number;
  kind?: 'pct' | 'money';
  goodWhen?: 'up' | 'down' | 'neutral';
  pill?: boolean;
  label?: string;
}) {
  const moneyText = useMoneyText();
  const isUp = value > 0;
  const isDown = value < 0;
  const tone =
    goodWhen === 'neutral' || value === 0
      ? 'neutral'
      : (goodWhen === 'up' && isUp) || (goodWhen === 'down' && isDown)
        ? 'good'
        : 'bad';
  const arrow = isUp ? 'trending_up' : isDown ? 'trending_down' : 'trending_flat';
  const formatted = kind === 'money' ? moneyText(value, 'BRL', true) : formatPct(value, true);

  return (
    <span className={`fin-delta fin-delta--${tone} ${pill ? 'is-pill' : ''} tabular`}>
      <Icon name={arrow} size={14} />
      <span>{formatted}</span>
      {label && <span className="fin-delta-label">{label}</span>}
    </span>
  );
}
