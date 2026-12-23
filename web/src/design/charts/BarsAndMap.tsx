import { seriesColor } from '../color.ts';
import { Money } from '../finance/Money.tsx';
import { useTheme } from '../providers/ThemeProvider.tsx';

export interface BarItem {
  name: string;
  amountCents: number;
  share?: number;
  color?: string;
}

export function HorizontalBars({ items, maxCents }: { items: BarItem[]; maxCents?: number }) {
  const { theme } = useTheme();
  const max = maxCents ?? Math.max(1, ...items.map((i) => i.amountCents));
  return (
    <div className="ch-hbars">
      {items.map((it, idx) => {
        const pct = Math.max(0, Math.min(100, (it.amountCents / max) * 100));
        const color = it.color ?? seriesColor(idx, theme);
        return (
          <div key={it.name} className="ch-hbar-row">
            <div className="ch-hbar-head">
              <span className="ch-hbar-name md-truncate">{it.name}</span>
              <span className="ch-hbar-val">
                <Money cents={it.amountCents} />
                {it.share !== undefined && (
                  <span className="ch-hbar-share tabular">
                    {' '}
                    {(it.share * 100).toFixed(1).replace('.', ',')}%
                  </span>
                )}
              </span>
            </div>
            <div className="ch-hbar-track">
              <div className="ch-hbar-fill" style={{ width: `${pct}%`, background: color }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function TreemapChart({ items }: { items: BarItem[] }) {
  const { theme } = useTheme();
  const total = Math.max(
    1,
    items.reduce((s, i) => s + Math.max(0, i.amountCents), 0),
  );
  return (
    <div className="ch-treemap">
      {items.map((it, idx) => {
        const weight = Math.max(0.06, it.amountCents / total);
        const bg = it.color ?? seriesColor(idx, theme);
        return (
          <div
            key={it.name}
            className="ch-treemap-tile"
            style={{
              flexGrow: Math.round(weight * 100),
              background: bg,
              color: theme === 'dark' ? '#0B0B0F' : '#FFFFFF',
            }}
          >
            <span className="ch-treemap-name md-truncate">{it.name}</span>
            <span className="ch-treemap-pct tabular">
              {((it.amountCents / total) * 100).toFixed(1).replace('.', ',')}%
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function TimelineChart({
  items,
}: {
  items: Array<{ id: string; name: string; dueDate: string; daysToMaturity: number; balanceCents: number }>;
}) {
  if (items.length === 0) return null;
  const maxDays = Math.max(90, ...items.map((i) => i.daysToMaturity));
  return (
    <div className="ch-timeline">
      {items.slice(0, 12).map((it) => {
        const left = Math.max(2, Math.min(92, (it.daysToMaturity / maxDays) * 90));
        return (
          <div key={it.id} className="ch-tl-row">
            <div className="ch-tl-label">
              <span className="md-truncate">{it.name}</span>
              <span className="md-text-color--muted tabular">
                {it.dueDate.split('-').reverse().join('/')}
              </span>
            </div>
            <div className="ch-tl-track">
              <div
                className="ch-tl-dot"
                style={{ left: `${left}%` }}
                title={`${it.name} (${it.daysToMaturity} dias)`}
              />
            </div>
            <div className="ch-tl-amt">
              <Money cents={it.balanceCents} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
