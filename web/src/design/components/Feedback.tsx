import type { ReactNode } from 'react';
import { Button } from './Button.tsx';
import { Icon } from './Icon.tsx';

export function LinearProgress({
  value,
  max = 100,
  wavy = false,
  tone = 'primary',
}: {
  value: number;
  max?: number;
  wavy?: boolean;
  tone?: 'primary' | 'positive' | 'warning' | 'error';
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div
      className={`md-progress md-progress--${tone} ${wavy ? 'is-wavy' : ''}`}
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className="md-progress-fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function CircularProgress({ size = 24 }: { size?: number }) {
  return (
    <span
      role="status"
      className="md-circular"
      style={{ width: size, height: size }}
      aria-label="Carregando"
    />
  );
}

export const LoadingIndicator = CircularProgress;

export function Skeleton({
  height = 20,
  width = '100%',
  radius,
}: {
  height?: number | string;
  width?: number | string;
  radius?: number | string;
}) {
  return <div className="md-skeleton" style={{ height, width, borderRadius: radius }} aria-hidden />;
}

export function SkeletonText({ lines = 3 }: { lines?: number }) {
  return (
    <div className="md-skeleton-stack" aria-hidden>
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} height={14} width={i === lines - 1 ? '65%' : '100%'} />
      ))}
    </div>
  );
}

export function EmptyState({
  icon = 'inbox',
  title,
  description,
  action,
}: {
  icon?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="md-state-box">
      <span className="md-state-icon">
        <Icon name={icon} size={28} />
      </span>
      <h3 className="md-text md-text--titleMedium is-emphasized">{title}</h3>
      {description && <p className="md-text md-text--bodySmall md-text-color--muted">{description}</p>}
      {action && <div style={{ marginTop: 8 }}>{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="md-state-box is-error">
      <span className="md-state-icon is-error">
        <Icon name="error" size={28} />
      </span>
      <h3 className="md-text md-text--titleMedium is-emphasized">Algo deu errado</h3>
      <p className="md-text md-text--bodySmall md-text-color--muted">{message}</p>
      {onRetry && (
        <Button variant="tonal" size="sm" icon="refresh" onClick={onRetry}>
          Tentar de novo
        </Button>
      )}
    </div>
  );
}
