import type { CSSProperties } from 'react';

export interface IconProps {
  name: string;
  size?: number;
  filled?: boolean;
  className?: string;
  style?: CSSProperties;
  label?: string;
}

export function Icon({ name, size = 20, filled = false, className = '', style, label }: IconProps) {
  return (
    <span
      className={`material-symbols-rounded ${filled ? 'is-filled' : ''} ${className}`}
      style={{ fontSize: size, width: size, height: size, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, ...style }}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'img' : undefined}
    >
      {name}
    </span>
  );
}
