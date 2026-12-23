import type { ConnectionState } from '../../../../shared/types.ts';
import { Icon } from '../components/Icon.tsx';

const LABEL: Record<ConnectionState, { text: string; icon: string; tone: string }> = {
  ok: { text: 'Atualizado', icon: 'check_circle', tone: 'ok' },
  stale: { text: 'Desatualizado', icon: 'schedule', tone: 'warn' },
  empty_read: { text: 'Leitura vazia', icon: 'warning', tone: 'warn' },
  auth_expired: { text: 'Autorização vencida', icon: 'key_off', tone: 'err' },
  error: { text: 'Erro na conexão', icon: 'error', tone: 'err' },
};

export function SyncStatus({
  state,
  text,
  compact = false,
}: {
  state: ConnectionState;
  text?: string;
  compact?: boolean;
}) {
  const meta = LABEL[state];
  return (
    <span className={`fin-sync-pill fin-sync-pill--${meta.tone}`} title={text ?? meta.text}>
      <Icon name={meta.icon} size={14} filled={state === 'ok'} />
      {!compact && <span>{text ?? meta.text}</span>}
    </span>
  );
}
