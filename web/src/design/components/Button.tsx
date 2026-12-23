import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon } from './Icon.tsx';

export type ButtonVariant = 'filled' | 'tonal' | 'outlined' | 'text' | 'elevated' | 'danger';
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

export interface PressableProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  className?: string;
  children: ReactNode;
}

export function Pressable({ className = '', children, ...rest }: PressableProps) {
  return (
    <button type={rest.type ?? 'button'} className={`md-state-layer md-pressable ${className}`} {...rest}>
      {children}
    </button>
  );
}

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: string;
  trailingIcon?: string;
  loading?: boolean;
  to?: string;
  fullWidth?: boolean;
  children?: ReactNode;
}

export function Button({
  variant = 'filled',
  size = 'md',
  icon,
  trailingIcon,
  loading = false,
  to,
  fullWidth,
  className = '',
  disabled,
  children,
  ...rest
}: ButtonProps) {
  const cls = [
    'md-btn',
    `md-btn--${variant}`,
    `md-btn--${size}`,
    fullWidth ? 'is-full' : '',
    'md-state-layer',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const content = (
    <>
      {loading ? (
        <span className="md-btn-spinner" aria-hidden />
      ) : icon ? (
        <Icon name={icon} size={size === 'xs' || size === 'sm' ? 16 : 18} />
      ) : null}
      {children && <span>{children}</span>}
      {trailingIcon && !loading && (
        <Icon name={trailingIcon} size={size === 'xs' || size === 'sm' ? 16 : 18} />
      )}
    </>
  );

  if (to && !disabled) {
    return (
      <Link to={to} className={cls} style={rest.style}>
        {content}
      </Link>
    );
  }
  return (
    <button type={rest.type ?? 'button'} className={cls} disabled={disabled || loading} {...rest}>
      {content}
    </button>
  );
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: string;
  label: string;
  variant?: 'standard' | 'filled' | 'tonal' | 'outlined';
  size?: 'sm' | 'md';
  filled?: boolean;
  badgeCount?: number;
}

export function IconButton({
  icon,
  label,
  variant = 'standard',
  size = 'md',
  filled = false,
  badgeCount,
  className = '',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={rest.type ?? 'button'}
      aria-label={label}
      title={label}
      className={`md-icon-btn md-icon-btn--${variant} md-icon-btn--${size} md-state-layer ${className}`}
      {...rest}
    >
      <Icon name={icon} size={size === 'sm' ? 18 : 22} filled={filled} />
      {badgeCount && badgeCount > 0 ? (
        <span className="md-badge">{badgeCount > 99 ? '99+' : badgeCount}</span>
      ) : null}
    </button>
  );
}

export function Fab({
  icon,
  label,
  collapsed = false,
  onClick,
  style,
}: {
  icon: string;
  label: string;
  collapsed?: boolean;
  onClick: () => void;
  style?: CSSProperties;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`md-fab md-state-layer ${collapsed ? 'is-collapsed' : ''}`}
      style={style}
    >
      <Icon name={icon} size={22} />
      {!collapsed && <span>{label}</span>}
    </button>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: string;
}

export function SegmentedButtons<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className = '',
}: {
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  className?: string;
}) {
  return (
    <div className={`md-seg ${className}`} role="radiogroup" aria-label={ariaLabel}>
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            className={`md-seg-btn md-state-layer ${active ? 'is-selected' : ''}`}
            onClick={() => onChange(opt.value)}
          >
            {opt.icon && <Icon name={opt.icon} size={16} filled={active} />}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export const ButtonGroup = SegmentedButtons;
