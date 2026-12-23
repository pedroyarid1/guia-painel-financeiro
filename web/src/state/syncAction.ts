import { useCallback } from 'react';
import type { SyncRunDto } from '../../../shared/types.ts';
import { api } from '../api/client.ts';
import { useSnackbar } from '../design/providers/SnackbarProvider.tsx';
import { useMeta } from './meta.tsx';

export function formatSyncMessage(run: SyncRunDto): string {
  if (run.status === 'error') return `Falha ao atualizar: ${run.error ?? 'erro desconhecido'}`;
  const added = run.summary?.added ?? 0;
  const updated = run.summary?.updated ?? 0;
  const warnSuffix =
    run.warnings.length > 0 ? ` (${run.warnings.length} aviso${run.warnings.length === 1 ? '' : 's'})` : '';
  if (added === 0 && updated === 0) return `Tudo atualizado — nenhuma transação nova.${warnSuffix}`;
  const parts: string[] = [];
  if (added > 0) parts.push(`${added} nova${added === 1 ? '' : 's'}`);
  if (updated > 0) parts.push(`${updated} atualizada${updated === 1 ? '' : 's'}`);
  return `Sincronização concluída: ${parts.join(', ')}.${warnSuffix}`;
}

export function useSyncAction() {
  const { syncing, setSyncing, bumpVersion } = useMeta();
  const snack = useSnackbar();

  const triggerSync = useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const run = await api.sync();
      bumpVersion();
      snack.show(formatSyncMessage(run));
    } catch (err) {
      snack.show(err instanceof Error ? err.message : 'Erro ao sincronizar.');
    } finally {
      setSyncing(false);
    }
  }, [syncing, setSyncing, bumpVersion, snack]);

  return { syncing, triggerSync };
}
