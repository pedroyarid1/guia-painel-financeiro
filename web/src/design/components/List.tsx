import type { CSSProperties, ReactNode } from 'react';

export function List({
  segmented = false,
  className = '',
  children,
}: {
  segmented?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return <div className={`md-list ${segmented ? 'is-segmented' : ''} ${className}`}>{children}</div>;
}

export function ListItem({
  leading,
  trailing,
  title,
  subtitle,
  onClick,
  active,
  className = '',
  style,
  onMouseEnter,
  onMouseLeave,
}: {
  leading?: ReactNode;
  trailing?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  onClick?: () => void;
  active?: boolean;
  className?: string;
  style?: CSSProperties;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}) {
  const cls = `md-list-item ${onClick ? 'is-clickable md-state-layer' : ''} ${active ? 'is-active' : ''} ${className}`;
  const body = (
    <>
      {leading && <div className="md-list-leading">{leading}</div>}
      <div className="md-list-body">
        <div className="md-list-title">{title}</div>
        {subtitle && <div className="md-list-subtitle">{subtitle}</div>}
      </div>
      {trailing && <div className="md-list-trailing">{trailing}</div>}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        className={cls}
        style={style}
        onClick={onClick}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
      >
        {body}
      </button>
    );
  }
  return (
    <div className={cls} style={style} onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave}>
      {body}
    </div>
  );
}

export function Divider({ className = '' }: { className?: string }) {
  return <hr className={`md-divider ${className}`} />;
}
