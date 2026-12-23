import { useState } from 'react';
import type {
  CategoryRuleDto,
  ConnectionsResponse,
  PairingInfoResponse,
  SyncLogResponse,
} from '../../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { useApi } from '../../api/useApi.ts';
import {
  Button,
  Card,
  IconButton,
  LinearProgress,
  List,
  ListItem,
  QrCode,
  SegmentedButtons,
  Switch,
  Text,
} from '../../design/components/index.ts';
import { Money, PrivateText, SectionHeader, SyncStatus } from '../../design/finance/index.ts';
import { formatRelativeSync } from '../../design/format.ts';
import { AsyncContent, Grid, GridItem, Page } from '../../design/page/Page.tsx';
import { usePrivacy } from '../../design/providers/PrivacyProvider.tsx';
import { useSnackbar } from '../../design/providers/SnackbarProvider.tsx';
import { type ThemePreference, useTheme } from '../../design/providers/ThemeProvider.tsx';
import { useMeta } from '../../state/meta.tsx';
import { useSyncAction } from '../../state/syncAction.ts';

export default function ConnectionsPage() {
  const { version, bumpVersion } = useMeta();
  const { syncing, triggerSync } = useSyncAction();
  const { preference, setPreference } = useTheme();
  const { hidden, setHidden } = usePrivacy();
  const snack = useSnackbar();

  const conns = useApi<ConnectionsResponse>('/api/connections', version);
  const rulesRes = useApi<{ rules: CategoryRuleDto[] }>('/api/rules', version);
  const logRes = useApi<SyncLogResponse>('/api/sync/log?limit=10', version);
  const pairRes = useApi<PairingInfoResponse>('/api/auth/pairing', version);
  const [showAutoHidden, setShowAutoHidden] = useState(false);

  const toggleAccountHidden = async (
    accountId: string,
    currentlyHidden: boolean,
    prevOverride: boolean | null,
  ) => {
    await api.setAccountVisibility(accountId, !currentlyHidden);
    bumpVersion();
    snack.showUndo(currentlyHidden ? 'Conta exibida novamente.' : 'Conta ocultada.', async () => {
      await api.setAccountVisibility(accountId, prevOverride);
      bumpVersion();
    });
  };

  const removeRule = async (r: CategoryRuleDto) => {
    await api.deleteRule(r.id);
    bumpVersion();
    snack.showUndo(`Regra "${r.pattern}" removida.`, async () => {
      await api.createRule({
        pattern: r.pattern,
        categoryId: r.categoryId,
        id: r.id,
        createdAt: r.createdAt,
      });
      bumpVersion();
    });
  };

  return (
    <Page
      title="Conexões e ajustes"
      subtitle="Saúde das conexões, contas ocultas, regras, aparência e app Android local"
    >
      <AsyncContent data={conns.data} loading={conns.loading} error={conns.error} onRetry={conns.reload}>
        {(d) => {
          const allAccounts = d.items.flatMap((i) => i.accounts);
          const autoHiddenCount = allAccounts.filter((a) => a.autoHidden && a.hiddenOverride === null).length;
          return (
            <Grid>
              <GridItem md={12}>
                <Card variant={d.dataSource === 'mock' ? 'tonal' : 'primary'}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: 12,
                      alignItems: 'center',
                    }}
                  >
                    <div>
                      <Text variant="titleMedium" emphasized>
                        {d.dataSource === 'mock'
                          ? 'Dados fictícios (demonstração offline)'
                          : 'Dados reais conectados via Pluggy / Meu Pluggy'}
                      </Text>
                      <Text variant="bodySmall" color="muted">
                        Última sincronização: {formatRelativeSync(d.lastSync?.startedAt ?? null)}
                      </Text>
                    </div>
                    <Button variant="filled" icon="sync" loading={syncing} onClick={() => void triggerSync()}>
                      Buscar novidades
                    </Button>
                  </div>
                </Card>
              </GridItem>

              {d.consentDaysRemaining !== null && (
                <GridItem md={12}>
                  <Card variant="elevated">
                    <SectionHeader
                      title="Validade da autorização anual"
                      subtitle={`${Math.max(0, d.consentDaysRemaining)} dia(s) restante(s)`}
                    />
                    <LinearProgress
                      value={Math.max(0, d.consentDaysRemaining)}
                      max={365}
                      tone={d.consentDaysRemaining <= 30 ? 'warning' : 'positive'}
                    />
                  </Card>
                </GridItem>
              )}

              <GridItem md={7}>
                <Card variant="elevated">
                  <SectionHeader
                    title="Instituições e contas"
                    action={
                      autoHiddenCount > 0 ? (
                        <Button variant="text" size="sm" onClick={() => setShowAutoHidden((v) => !v)}>
                          {showAutoHidden ? 'Ocultar' : 'Mostrar'} sem movimento ({autoHiddenCount})
                        </Button>
                      ) : null
                    }
                  />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    {d.items.map((item) => {
                      const visibleAccs = item.accounts.filter(
                        (a) => showAutoHidden || !(a.autoHidden && a.hiddenOverride === null),
                      );
                      return (
                        <div key={item.itemId}>
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              marginBottom: 6,
                            }}
                          >
                            <Text variant="titleSmall" emphasized>
                              {item.institution}
                            </Text>
                            <SyncStatus state={item.state} />
                          </div>
                          {item.alert && (
                            <Text variant="bodySmall" color="warning" style={{ marginBottom: 6 }}>
                              {item.alert}
                            </Text>
                          )}
                          <List segmented>
                            {visibleAccs.map((acc) => (
                              <ListItem
                                key={acc.accountId}
                                title={acc.displayName}
                                subtitle={
                                  <span>
                                    {acc.number ? <PrivateText text={`Conta ${acc.number}`} /> : acc.kind}
                                    {acc.effectiveHidden ? ' · oculta' : ''}
                                  </span>
                                }
                                trailing={
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                    <Money cents={acc.balanceCents} />
                                    <IconButton
                                      size="sm"
                                      icon={acc.effectiveHidden ? 'visibility_off' : 'visibility'}
                                      label={acc.effectiveHidden ? 'Mostrar conta' : 'Ocultar conta'}
                                      onClick={() =>
                                        void toggleAccountHidden(
                                          acc.accountId,
                                          acc.effectiveHidden,
                                          acc.hiddenOverride,
                                        )
                                      }
                                    />
                                  </div>
                                }
                              />
                            ))}
                          </List>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              </GridItem>

              <GridItem md={5}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <Card variant="elevated" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <SectionHeader title="Preferências" />
                    <SegmentedButtons
                      ariaLabel="Tema"
                      value={preference}
                      onChange={(v) => setPreference(v as ThemePreference)}
                      options={[
                        { value: 'auto', label: 'Auto' },
                        { value: 'light', label: 'Claro' },
                        { value: 'dark', label: 'Escuro' },
                      ]}
                    />
                    <Switch
                      checked={hidden}
                      onChange={setHidden}
                      label="Modo privacidade (Alt+H)"
                      description="Oculta valores em reais e números de conta"
                    />
                  </Card>

                  <Card variant="elevated" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <SectionHeader title="App Android / Rede local" />
                    <Text variant="bodySmall" color="muted">
                      Este painel é um PWA instalável no Android (Chrome → "Adicionar à tela inicial") e
                      também inclui `capacitor.config.ts` para gerar APK nativo local ou rodar via Termux.
                    </Text>
                    {pairRes.data?.enabled && pairRes.data.pairingUrls[0] ? (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                        <QrCode
                          value={pairRes.data.pairingUrls[0]}
                          size={150}
                          label="QR Code de pareamento Android"
                        />
                        <Text variant="bodySmall" color="muted">
                          Escaneie no Android para parear com APP_ACCESS_TOKEN.
                        </Text>
                      </div>
                    ) : (
                      <Text variant="bodySmall" color="muted">
                        Para parear via Wi-Fi/Tailscale, defina <code>BIND_HOST=0.0.0.0</code> e{' '}
                        <code>APP_ACCESS_TOKEN</code> (≥ 24 chars) no <code>.env</code>.
                      </Text>
                    )}
                  </Card>
                </div>
              </GridItem>

              <GridItem md={6}>
                <Card variant="elevated">
                  <SectionHeader
                    title="Regras de categoria"
                    subtitle="Aplicadas automaticamente antes do banco"
                  />
                  {(rulesRes.data?.rules.length ?? 0) === 0 ? (
                    <Text variant="bodySmall" color="muted">
                      Nenhuma regra criada ainda. Crie uma ao editar uma transação.
                    </Text>
                  ) : (
                    <List segmented>
                      {rulesRes.data?.rules.map((r) => (
                        <ListItem
                          key={r.id}
                          title={`"${r.pattern}" → ${r.categoryName}`}
                          subtitle={`${r.matchCount} correspondência(s) hoje`}
                          trailing={
                            <IconButton
                              size="sm"
                              icon="delete"
                              label="Apagar regra"
                              onClick={() => void removeRule(r)}
                            />
                          }
                        />
                      ))}
                    </List>
                  )}
                </Card>
              </GridItem>

              <GridItem md={6}>
                <Card variant="elevated">
                  <SectionHeader title="Histórico de buscas" subtitle="Últimas 10 sincronizações" />
                  <List segmented>
                    {(logRes.data?.runs ?? []).map((run) => (
                      <ListItem
                        key={run.id}
                        title={`${run.trigger} · ${run.status}`}
                        subtitle={`${formatRelativeSync(run.startedAt)} · +${run.summary?.added ?? 0} novas`}
                      />
                    ))}
                  </List>
                </Card>
              </GridItem>
            </Grid>
          );
        }}
      </AsyncContent>
    </Page>
  );
}
