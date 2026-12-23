import { motion } from 'motion/react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { SPRINGS } from '../motion.ts';
import { resolveSheetStop } from './gestures.ts';
import { Icon } from './Icon.tsx';
import { Presence } from './Presence.tsx';

export function DetailSheet({
  open,
  onClose,
  title,
  subtitle,
  morph = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  morph?: boolean;
  children: ReactNode;
}) {
  const [dragY, setDragY] = useState(0);
  const [full, setFull] = useState(false);
  const startYRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);

  useEffect(() => {
    if (!open) {
      setDragY(0);
      setFull(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const onPointerDown = (e: React.PointerEvent) => {
    startYRef.current = e.clientY;
    startTimeRef.current = performance.now();
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (startYRef.current === null) return;
    setDragY(e.clientY - startYRef.current);
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (startYRef.current === null) return;
    const dy = e.clientY - startYRef.current;
    const dt = Math.max(1, performance.now() - startTimeRef.current);
    const stop = resolveSheetStop(dy, dy / dt, window.innerHeight || 800);
    startYRef.current = null;
    setDragY(0);
    if (stop === 'closed') onClose();
    else if (stop === 'full') setFull(true);
    else setFull(false);
  };

  return (
    <Presence>
      {open && (
        <div className="md-sheet-backdrop" onClick={onClose} role="presentation">
          <motion.aside
            data-settle
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={`md-sheet ${full ? 'is-full' : ''}`}
            style={{
              viewTransitionName: morph ? 'shared-detail' : undefined,
              transform: dragY > 0 ? `translateY(${dragY}px)` : undefined,
            }}
            initial={morph ? { opacity: 0 } : { opacity: 0, x: 24, y: 24 }}
            animate={{ opacity: 1, x: 0, y: 0 }}
            exit={morph ? { opacity: 0 } : { opacity: 0, x: 24, y: 24 }}
            transition={morph ? SPRINGS.effectsDefault : SPRINGS.standard}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="md-sheet-handle-zone"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            >
              <span className="md-sheet-handle" aria-hidden />
            </div>
            <div className="md-sheet-head">
              <div style={{ minWidth: 0 }}>
                <h3 className="md-text md-text--titleLarge is-emphasized md-truncate">{title}</h3>
                {subtitle && <p className="md-text md-text--bodySmall md-text-color--muted">{subtitle}</p>}
              </div>
              <button
                type="button"
                className="md-icon-btn md-icon-btn--standard md-icon-btn--sm"
                aria-label="Fechar detalhes"
                onClick={onClose}
              >
                <Icon name="close" size={20} />
              </button>
            </div>
            <div className="md-sheet-body">{children}</div>
          </motion.aside>
        </div>
      )}
    </Presence>
  );
}
