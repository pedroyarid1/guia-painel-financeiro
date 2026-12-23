import { motion } from 'motion/react';
import { SPRINGS } from '../motion.ts';
import { Icon } from './Icon.tsx';

export interface TabItem<T extends string> {
  value: T;
  label: string;
  badge?: number;
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  layoutId = 'tabs-ind',
}: {
  items: Array<TabItem<T>>;
  value: T;
  onChange: (next: T) => void;
  layoutId?: string;
}) {
  return (
    <div className="md-tabs" role="tablist">
      {items.map((it) => {
        const active = it.value === value;
        return (
          <button
            key={it.value}
            type="button"
            role="tab"
            aria-selected={active}
            className={`md-tab md-state-layer ${active ? 'is-active' : ''}`}
            onClick={() => onChange(it.value)}
          >
            <span>{it.label}</span>
            {it.badge && it.badge > 0 ? (
              <span className="md-tab-badge tabular">{it.badge > 99 ? '99+' : it.badge}</span>
            ) : null}
            {active && (
              <motion.span
                layoutId={layoutId}
                className="md-tab-indicator"
                transition={SPRINGS.spatialFast}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      className={`md-switch-row ${disabled ? 'is-disabled' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="md-switch-text">
        <span className="md-text md-text--bodyMedium is-emphasized">{label}</span>
        {description && (
          <span className="md-text md-text--bodySmall md-text-color--muted">{description}</span>
        )}
      </span>
      <span className={`md-switch ${checked ? 'is-on' : ''}`}>
        <span className="md-switch-thumb">
          <Icon name={checked ? 'check' : 'close'} size={14} />
        </span>
      </span>
    </button>
  );
}

export function Badge({ count, className = '' }: { count: number; className?: string }) {
  if (!count || count <= 0) return null;
  return <span className={`md-inline-badge tabular ${className}`}>{count > 99 ? '99+' : count}</span>;
}
