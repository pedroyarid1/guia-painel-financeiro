import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon.tsx';

export interface ChipProps {
  label: string;
  selected?: boolean;
  icon?: string;
  onClick?: () => void;
  onRemove?: () => void;
  className?: string;
  title?: string;
}

export function Chip({ label, selected = false, icon, onClick, onRemove, className = '', title }: ChipProps) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={`md-chip md-state-layer ${selected ? 'is-selected' : ''} ${className}`}
      aria-pressed={onClick ? selected : undefined}
    >
      {selected ? <Icon name="check" size={16} /> : icon ? <Icon name={icon} size={16} /> : null}
      <span>{label}</span>
      {onRemove && (
        <span
          role="button"
          tabIndex={0}
          aria-label={`Remover filtro ${label}`}
          className="md-chip-remove"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
        >
          ×
        </span>
      )}
    </button>
  );
}

export function ChipSet({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`md-chip-set ${className}`}>{children}</div>;
}

export interface MenuChipOption {
  value: string;
  label: string;
}

export function MenuChip({
  label,
  value,
  options,
  onSelect,
  icon,
}: {
  label: string;
  value: string;
  options: MenuChipOption[];
  onSelect: (next: string) => void;
  icon?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const current = options.find((o) => o.value === value);
  const isFiltered = Boolean(value && value !== 'all');

  return (
    <div className="md-menu-anchor" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`md-chip md-state-layer ${isFiltered ? 'is-selected' : ''}`}
        aria-expanded={open}
      >
        {icon && <Icon name={icon} size={16} />}
        <span>{isFiltered && current ? current.label : label}</span>
        <Icon name="arrow_drop_down" size={16} />
      </button>
      {open && (
        <div className="md-menu" role="menu">
          {options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="menuitem"
              className={`md-menu-item md-state-layer ${opt.value === value ? 'is-selected' : ''}`}
              onClick={() => {
                onSelect(opt.value);
                setOpen(false);
              }}
            >
              <span>{opt.label}</span>
              {opt.value === value && <Icon name="check" size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Breadcrumb({
  items,
}: {
  items: Array<{ label: string; onClick?: () => void }>;
}) {
  return (
    <nav className="md-breadcrumb" aria-label="Navegação">
      {items.map((it, idx) => (
        <span key={it.label} className="md-breadcrumb-part">
          {idx > 0 && <Icon name="chevron_right" size={16} />}
          {it.onClick ? (
            <button type="button" className="md-breadcrumb-btn" onClick={it.onClick}>
              {it.label}
            </button>
          ) : (
            <span className="md-breadcrumb-current">{it.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
