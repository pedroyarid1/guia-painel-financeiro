import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router';

export type CardVariant = 'elevated' | 'filled' | 'outlined' | 'tonal' | 'primary' | 'secondary' | 'tertiary';

export interface CardProps {
  variant?: CardVariant;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  to?: string;
  onClick?: () => void;
  className?: string;
  style?: CSSProperties;
  id?: string;
  children: ReactNode;
}

export function Card({
  variant = 'elevated',
  padding = 'md',
  to,
  onClick,
  className = '',
  style,
  id,
  children,
}: CardProps) {
  const interactive = Boolean(to || onClick);
  const cls = [
    'md-card',
    `md-card--${variant}`,
    `md-card--pad-${padding}`,
    interactive ? 'is-interactive md-state-layer' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  if (to) {
    return (
      <Link id={id} to={to} className={cls} style={style}>
        {children}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button
        id={id}
        type="button"
        onClick={onClick}
        className={cls}
        style={{ ...style, textAlign: 'left', width: '100%' }}
      >
        {children}
      </button>
    );
  }
  return (
    <div id={id} className={cls} style={style}>
      {children}
    </div>
  );
}
