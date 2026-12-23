import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts';
import { seriesColor } from '../color.ts';
import { formatCompactMoney, formatDate } from '../format.ts';
import { usePrivacy } from '../providers/PrivacyProvider.tsx';
import { useTheme } from '../providers/ThemeProvider.tsx';

export interface TrendSeries {
  key: string;
  label: string;
  dashed?: boolean;
  color?: string;
}

export function AreaTrend({
  data,
  series,
  mode = 'area',
  moneyAxis = true,
  referenceY,
  onScrub,
  height = 240,
}: {
  data: Array<Record<string, any>>;
  series: TrendSeries[];
  mode?: 'area' | 'line';
  moneyAxis?: boolean;
  referenceY?: number;
  onScrub?: (point: Record<string, any> | null) => void;
  height?: number;
}) {
  const { theme } = useTheme();
  const { hidden } = usePrivacy();

  const common = (
    <>
      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--md-sys-color-outline-variant)" />
      <XAxis
        dataKey="date"
        tickFormatter={(v) => formatDate(String(v))}
        axisLine={false}
        tickLine={false}
        minTickGap={28}
        tick={{ fontSize: 11, fill: 'var(--md-sys-color-on-surface-variant)' }}
      />
      <YAxis
        width={moneyAxis ? 58 : 44}
        axisLine={false}
        tickLine={false}
        domain={['auto', 'auto']}
        tickFormatter={(v) =>
          moneyAxis ? (hidden ? '•••' : formatCompactMoney(Number(v))) : Number(v).toFixed(0)
        }
        tick={{ fontSize: 11, fill: 'var(--md-sys-color-on-surface-variant)' }}
      />
      {referenceY !== undefined && (
        <ReferenceLine y={referenceY} stroke="var(--md-sys-color-outline)" strokeDasharray="4 4" />
      )}
    </>
  );

  const handlers = {
    onMouseMove: (st: any) => {
      if (!onScrub) return;
      const idx = st?.activeTooltipIndex;
      if (typeof idx === 'number' && data[idx]) onScrub(data[idx]);
    },
    onMouseLeave: () => onScrub?.(null),
  };

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height={height}>
        {mode === 'area' ? (
          <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} {...handlers}>
            {common}
            {series.map((s, idx) => {
              const color = s.color ?? seriesColor(idx, theme);
              return (
                <Area
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  stroke={color}
                  fill={color}
                  fillOpacity={idx === 0 ? 0.14 : 0.04}
                  strokeWidth={2}
                  strokeDasharray={s.dashed ? '5 4' : undefined}
                  dot={false}
                  isAnimationActive={false}
                />
              );
            })}
          </AreaChart>
        ) : (
          <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} {...handlers}>
            {common}
            {series.map((s, idx) => {
              const color = s.color ?? seriesColor(idx, theme);
              return (
                <Line
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  stroke={color}
                  strokeWidth={s.dashed ? 1.7 : 2.3}
                  strokeDasharray={s.dashed ? '5 4' : undefined}
                  dot={false}
                  isAnimationActive={false}
                />
              );
            })}
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
