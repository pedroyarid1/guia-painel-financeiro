import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts';
import { categoryTone } from '../color.ts';
import { Money } from '../finance/Money.tsx';
import { useTheme } from '../providers/ThemeProvider.tsx';

export interface DonutSlice {
  id: string;
  name: string;
  color: string;
  valueCents: number;
}

export function DonutChart({
  slices,
  totalCents,
  activeId,
  onHover,
  onSelect,
  centerLabel = 'Total',
  height = 260,
}: {
  slices: DonutSlice[];
  totalCents: number;
  activeId: string | null;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
  centerLabel?: string;
  height?: number;
}) {
  const { theme } = useTheme();
  const activeSlice = slices.find((s) => s.id === activeId);

  return (
    <div className="ch-donut-wrap" style={{ height }}>
      <ResponsiveContainer width="100%" height={height}>
        <PieChart>
          <Pie
            data={slices}
            dataKey="valueCents"
            nameKey="name"
            cx="50%"
            cy="50%"
            innerRadius="64%"
            outerRadius="88%"
            paddingAngle={1.5}
            isAnimationActive={false}
            onMouseEnter={(_, idx) => onHover(slices[idx]?.id ?? null)}
            onMouseLeave={() => onHover(null)}
            onClick={(_, idx) => {
              const s = slices[idx];
              if (s) onSelect(s.id);
            }}
          >
            {slices.map((s) => {
              const tone = categoryTone(s.color, theme);
              const dimmed = activeId !== null && activeId !== s.id;
              return (
                <Cell
                  key={s.id}
                  fill={tone.color}
                  opacity={dimmed ? 0.35 : 1}
                  stroke="var(--md-sys-color-surface-container-lowest)"
                  strokeWidth={2}
                  style={{ cursor: 'pointer' }}
                />
              );
            })}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="ch-donut-center">
        <span className="ch-donut-label">{activeSlice ? activeSlice.name : centerLabel}</span>
        <strong className="ch-donut-value">
          <Money cents={activeSlice ? activeSlice.valueCents : totalCents} />
        </strong>
      </div>
    </div>
  );
}
