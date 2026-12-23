import { useState, type ReactNode } from 'react';
import type { InsightTextPart } from '../../../../shared/types.ts';
import { Icon } from '../components/Icon.tsx';
import { Dialog } from '../components/Overlay.tsx';
import { usePrivacy } from '../providers/PrivacyProvider.tsx';
import { Money } from './Money.tsx';

export function RichText({ parts }: { parts: InsightTextPart[] }) {
  return (
    <>
      {parts.map((p, i) =>
        'cents' in p ? <Money key={i} cents={p.cents} /> : <span key={i}>{p.text}</span>,
      )}
    </>
  );
}

export function PrivateText({ text, mask = '••••' }: { text: string; mask?: string }) {
  const { hidden } = usePrivacy();
  return <span className="privacy-swap">{hidden ? mask : text}</span>;
}

export function InfoHint({
  label,
  title,
  body,
}: {
  label?: string;
  title: string;
  body: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="fin-info-hint"
        onClick={() => setOpen(true)}
        aria-label={label ?? `Saiba mais sobre ${title}`}
      >
        {label && <span>{label}</span>}
        <Icon name="help" size={14} />
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={title}>
        <p className="md-text md-text--bodyMedium md-text-color--muted">{body}</p>
      </Dialog>
    </>
  );
}

export function SectionHeader({
  title,
  subtitle,
  action,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="fin-section-head">
      <div style={{ minWidth: 0 }}>
        <h2 className="md-text md-text--titleLarge is-emphasized">{title}</h2>
        {subtitle && <div className="md-text md-text--bodySmall md-text-color--muted">{subtitle}</div>}
      </div>
      {action && <div className="fin-section-action">{action}</div>}
    </div>
  );
}
