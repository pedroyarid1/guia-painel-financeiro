import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts';
import { categoryTone } from '../color.ts';
import { formatCompactMoney, formatMonth } from '../format.ts';
import { usePrivacy } from '../providers/PrivacyProvider.tsx';
import { useTheme } from '../providers/ThemeProvider.tsx';

export interface StackedBarPoint {
  key: string;
  label?: string;
  totalCents: number;
  bySeries: Record<string, number>;
}

export function StackedBars({
  points,
  series,
  selectedKey,
  averageCents,
  onSelect,
  onScrub,
  height = 250,
}: {
  points: StackedBarPoint[];
  series: Array<{ id: string; color: string }>;
  selectedKey?: string;
  averageCents?: number;
  onSelect?: (key: string) => void;
  onScrub?: (pt: StackedBarPoint | null) => void;
  height?: number;
}) {
  const { theme } = useTheme();
  const { hidden } = usePrivacy();

  const data = points.map((p) => ({
    key: p.key,
    label: p.label ?? formatMonth(p.key, 'short'),
    totalCents: p.totalCents,
    ...p.bySeries,
  }));

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart
          data={data}
          margin={{ top: 10, right: 8, left: 0, bottom: 0 }}
          onMouseMove={(state: any) => {
            if (!onScrub) return;
            const idx = state?.activeTooltipIndex;
            if (typeof idx === 'number' && points[idx]) onScrub(points[idx]);
          }}
          onMouseLeave={() => onScrub?.(null)}
          onClick={(state: any) => {
            if (!onSelect) return;
            const idx = state?.activeTooltipIndex;
            if (typeof idx === 'number' && points[idx]) onSelect(points[idx].key);
          }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke="var(--md-sys-color-outline-variant)"
          />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 11, fill: 'var(--md-sys-color-on-surface-variant)' }}
          />
          <YAxis
            width={56}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => (hidden ? '•••' : formatCompactMoney(Number(v)))}
            tick={{ fontSize: 11, fill: 'var(--md-sys-color-on-surface-variant)' }}
          />
          {averageCents && averageCents > 0 ? (
            <ReferenceLine
              y={averageCents}
              stroke="var(--md-sys-color-outline)"
              strokeDasharray="4 4"
              strokeWidth={1.5}
            />
          ) : null}
          {series.map((s) => {
            const tone = categoryTone(s.color, theme);
            return (
              <Bar
                key={s.id}
                dataKey={s.id}
                stackId="a"
                isAnimationActive={false}
                style={{ cursor: onSelect ? 'pointer' : 'default' }}
              >
                {points.map((p) => (
                  <Cell
                    key={p.key}
                    fill={tone.color}
                    opacity={selectedKey && p.key !== selectedKey ? 0.52 : 1}
                  />
                ))}
              </Bar>
            );
          })}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
