import { Money } from '../finance/Money.tsx';

export function ChartReadout({
  title,
  cents,
  subtitle,
}: {
  title: string;
  cents: number | null;
  subtitle?: string;
}) {
  return (
    <div className="ch-readout">
      <div className="ch-readout-title">{title}</div>
      {cents !== null && (
        <div className="ch-readout-val">
          <Money cents={cents} instant />
        </div>
      )}
      {subtitle && <div className="ch-readout-sub">{subtitle}</div>}
    </div>
  );
}
