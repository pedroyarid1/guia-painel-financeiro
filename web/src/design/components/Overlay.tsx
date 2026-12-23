import { motion } from 'motion/react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { SPRINGS } from '../motion.ts';
import { Icon } from './Icon.tsx';
import { Presence } from './Presence.tsx';

export function Dialog({
  open,
  onClose,
  title,
  children,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <Presence>
      {open && (
        <div className="md-dialog-backdrop" onClick={onClose} role="presentation">
          <motion.div
            data-settle
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="md-dialog"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={SPRINGS.spatialFast}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="md-dialog-head">
              <h3 className="md-text md-text--titleLarge is-emphasized">{title}</h3>
              <button
                type="button"
                className="md-icon-btn md-icon-btn--standard md-icon-btn--sm"
                aria-label="Fechar"
                onClick={onClose}
              >
                <Icon name="close" size={20} />
              </button>
            </div>
            <div className="md-dialog-body">{children}</div>
            {actions && <div className="md-dialog-actions">{actions}</div>}
          </motion.div>
        </div>
      )}
    </Presence>
  );
}

export function Tooltip({ text, children }: { text: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <span
      className="md-tooltip-wrap"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      {open && (
        <span className="md-tooltip" role="tooltip">
          {text}
        </span>
      )}
    </span>
  );
}

export function Menu({
  trigger,
  items,
}: {
  trigger: (props: { onClick: () => void; open: boolean }) => ReactNode;
  items: Array<{ label: string; icon?: string; onClick: () => void; danger?: boolean }>;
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

  return (
    <div className="md-menu-anchor" ref={ref}>
      {trigger({ onClick: () => setOpen((v) => !v), open })}
      {open && (
        <div className="md-menu md-menu--right" role="menu">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              className={`md-menu-item md-state-layer ${it.danger ? 'is-danger' : ''}`}
              onClick={() => {
                setOpen(false);
                it.onClick();
              }}
            >
              {it.icon && <Icon name={it.icon} size={18} />}
              <span>{it.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
