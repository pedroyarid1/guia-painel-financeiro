import type { ReactNode } from 'react';
import { Card } from '../components/Card.tsx';
import { Text } from '../components/Text.tsx';

export function StatCard({
  label,
  hero,
  delta,
  subtitle,
  footer,
  variant = 'elevated',
  className = '',
}: {
  label: ReactNode;
  hero: ReactNode;
  delta?: ReactNode;
  subtitle?: ReactNode;
  footer?: ReactNode;
  variant?: 'elevated' | 'primary' | 'tonal' | 'filled' | 'outlined';
  className?: string;
}) {
  return (
    <Card variant={variant} className={`fin-stat-card ${className}`}>
      <div className="fin-stat-label">
        <Text variant="labelLarge" color={variant === 'primary' ? 'inherit' : 'muted'}>
          {label}
        </Text>
      </div>
      <div className="fin-stat-hero">
        <Text variant="displayMedium" emphasized tabular color="inherit">
          {hero}
        </Text>
        {delta && <div className="fin-stat-delta">{delta}</div>}
      </div>
      {subtitle && (
        <div className="fin-stat-sub">
          <Text variant="bodySmall" color={variant === 'primary' ? 'inherit' : 'muted'}>
            {subtitle}
          </Text>
        </div>
      )}
      {footer && <div className="fin-stat-footer">{footer}</div>}
    </Card>
  );
}
