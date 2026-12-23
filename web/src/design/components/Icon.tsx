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
  const mergedStyle: CSSProperties = {
    fontSize: size,
    width: size,
    height: size,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    ...style,
  };
  const cls = `material-symbols-rounded ${filled ? 'is-filled' : ''} ${className}`;
  if (label) {
    return (
      <span role="img" aria-label={label} className={cls} style={mergedStyle}>
        {name}
      </span>
    );
  }
  return (
    <span aria-hidden className={cls} style={mergedStyle}>
      {name}
    </span>
  );
}
