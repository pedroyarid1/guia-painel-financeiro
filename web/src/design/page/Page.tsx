import type { CSSProperties, ReactNode } from 'react';
import { EmptyState, ErrorState, Skeleton } from '../components/Feedback.tsx';
import { Text } from '../components/Text.tsx';

export function Page({
  title,
  subtitle,
  actions,
  width = 'default',
  children,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  width?: 'default' | 'narrow' | 'wide';
  children: ReactNode;
}) {
  const maxW = width === 'narrow' ? 760 : width === 'wide' ? 1400 : 1200;
  return (
    <div
      data-settle
      style={{
        maxWidth: maxW,
        margin: '0 auto',
        padding: '20px 16px 24px',
        display: 'flex',
        flexDirection: 'column',
        gap: 20,
        minWidth: 0,
      }}
    >
      <header
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <Text variant="headlineLarge" emphasized>
            {title}
          </Text>
          {subtitle && (
            <Text variant="bodyMedium" color="muted" style={{ marginTop: 2 }}>
              {subtitle}
            </Text>
          )}
        </div>
        {actions && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>{actions}</div>
        )}
      </header>
      {children}
    </div>
  );
}

export function Grid({
  cols = 12,
  gap = 16,
  children,
  className = '',
}: {
  cols?: number;
  gap?: number;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`pf-grid ${className}`}
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
        gap,
      }}
    >
      {children}
    </div>
  );
}

export function GridItem({
  span = 12,
  md,
  className = '',
  style,
  children,
}: {
  span?: number;
  md?: number;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <div
      className={`pf-grid-item ${className}`}
      style={{
        gridColumn: `span ${md ?? span} / span ${md ?? span}`,
        minWidth: 0,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export function AsyncContent<T>({
  data,
  loading,
  error,
  onRetry,
  skeleton,
  empty,
  isEmpty,
  children,
}: {
  data: T | null | undefined;
  loading: boolean;
  error: string | null;
  onRetry?: () => void;
  skeleton?: ReactNode;
  empty?: { icon?: string; title: string; description?: string; action?: ReactNode };
  isEmpty?: (d: T) => boolean;
  children: (d: T) => ReactNode;
}) {
  if (error && !data) {
    return <ErrorState message={error} onRetry={onRetry} />;
  }
  if (loading && !data) {
    return (
      skeleton ?? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Skeleton height={110} radius={20} />
          <Skeleton height={220} radius={20} />
        </div>
      )
    );
  }
  if (!data) {
    return empty ? <EmptyState {...empty} /> : null;
  }
  if (isEmpty?.(data)) {
    return empty ? <EmptyState {...empty} /> : null;
  }
  return (
    <div style={{ opacity: loading ? 0.72 : 1, transition: 'opacity 140ms ease' }}>{children(data)}</div>
  );
}
