import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon.tsx';
import { formatMonth } from '../format.ts';

function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

export function MonthPicker({
  month,
  minMonth,
  maxMonth,
  onChange,
}: {
  month: string;
  minMonth?: string;
  maxMonth?: string;
  onChange: (next: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(() => Number(month.slice(0, 4)));
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setYear(Number(month.slice(0, 4)));
  }, [month]);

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

  const prev = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  const canPrev = !minMonth || prev >= minMonth;
  const canNext = !maxMonth || next <= maxMonth;

  return (
    <div className="fin-month-picker" ref={ref}>
      <button
        type="button"
        className="md-icon-btn md-icon-btn--standard md-icon-btn--sm md-state-layer"
        aria-label="Mês anterior"
        disabled={!canPrev}
        onClick={() => onChange(prev)}
      >
        <Icon name="chevron_left" size={20} />
      </button>
      <button
        type="button"
        className="fin-month-btn md-state-layer"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span>{formatMonth(month, 'long')}</span>
        <Icon name="expand_more" size={16} />
      </button>
      <button
        type="button"
        className="md-icon-btn md-icon-btn--standard md-icon-btn--sm md-state-layer"
        aria-label="Próximo mês"
        disabled={!canNext}
        onClick={() => onChange(next)}
      >
        <Icon name="chevron_right" size={20} />
      </button>

      {open && (
        <div className="fin-month-pop" role="dialog" aria-label="Escolher mês">
          <div className="fin-month-pop-head">
            <button
              type="button"
              className="md-icon-btn md-icon-btn--sm"
              aria-label="Ano anterior"
              onClick={() => setYear((y) => y - 1)}
            >
              <Icon name="chevron_left" size={18} />
            </button>
            <strong className="tabular">{year}</strong>
            <button
              type="button"
              className="md-icon-btn md-icon-btn--sm"
              aria-label="Próximo ano"
              onClick={() => setYear((y) => y + 1)}
            >
              <Icon name="chevron_right" size={18} />
            </button>
          </div>
          <div className="fin-month-grid">
            {MONTHS.map((label, idx) => {
              const ym = `${year}-${String(idx + 1).padStart(2, '0')}`;
              const disabled = Boolean((minMonth && ym < minMonth) || (maxMonth && ym > maxMonth));
              const active = ym === month;
              return (
                <button
                  key={ym}
                  type="button"
                  disabled={disabled}
                  className={`fin-month-cell ${active ? 'is-active' : ''}`}
                  onClick={() => {
                    onChange(ym);
                    setOpen(false);
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
