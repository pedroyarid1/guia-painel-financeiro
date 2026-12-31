import { useEffect, useState } from 'react';
import type {
  CategoryRuleDto,
  ConnectionsResponse,
  PairingInfoResponse,
  PluggyConfigStatusDto,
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
  Select,
  Switch,
  Text,
  TextField,
} from '../../design/components/index.ts';
import { Money, PrivateText, SectionHeader, SyncStatus } from '../../design/finance/index.ts';
import { formatRelativeSync } from '../../design/format.ts';
import { AsyncContent, Grid, GridItem, Page } from '../../design/page/Page.tsx';
import { usePrivacy } from '../../design/providers/PrivacyProvider.tsx';
import { useSnackbar } from '../../design/providers/SnackbarProvider.tsx';
import { type ThemePreference, useTheme } from '../../design/providers/ThemeProvider.tsx';
import { useAuth } from '../../state/auth.tsx';
import { useMeta } from '../../state/meta.tsx';
import { useMonth } from '../../state/month.tsx';
import { usePwaInstall } from '../../state/pwa.ts';
import { useSyncAction } from '../../state/syncAction.ts';

const CUTOFF_PRESETS = [
  { day: 1, label: 'Dia 1 (calendário)' },
  { day: 25, label: 'Dia 25 (padrão)' },
  { day: 27, label: 'Dia 27' },
  { day: 28, label: 'Dia 28' },
  { day: 29, label: 'Dia 29' },
  { day: 30, label: 'Dia 30' },
];

const CUTOFF_DAY_OPTIONS = [
  { value: '1', label: 'Dia 1 (mês calendário, sem virada)' },
  ...Array.from({ length: 30 }, (_, i) => {
    const d = i + 2;
    return {
      value: String(d),
      label:
        d === 25
          ? 'A partir do dia 25 conta no mês seguinte (padrão)'
          : `A partir do dia ${d} conta no mês seguinte`,
    };
  }),
];

export default function ConnectionsPage() {
  const { meta, version, bumpVersion } = useMeta();
  const { setMonth } = useMonth();
  const { user, signInWithGoogle } = useAuth();
  const { canInstall, installed, install } = usePwaInstall();
  const { syncing, triggerSync } = useSyncAction();
  const { preference, setPreference } = useTheme();
  const { hidden, setHidden } = usePrivacy();
  const snack = useSnackbar();

  const conns = useApi<ConnectionsResponse>('/api/connections', version);
  const rulesRes = useApi<{ rules: CategoryRuleDto[] }>('/api/rules', version);
  const logRes = useApi<SyncLogResponse>('/api/sync/log?limit=10', version);
  const pairRes = useApi<PairingInfoResponse>('/api/auth/pairing', version);
  const pluggyCfg = useApi<PluggyConfigStatusDto>('/api/pluggy/config', version);
  const [showAutoHidden, setShowAutoHidden] = useState(false);

  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [itemIds, setItemIds] = useState('');
  const [authorizedAt, setAuthorizedAt] = useState('');
  const [paymentsSandbox, setPaymentsSandbox] = useState(false);
  const [savingPluggy, setSavingPluggy] = useState(false);
  const [savingCycle, setSavingCycle] = useState(false);

  const cutoffDay = meta?.monthCutoffDay ?? 25;

  const handleSetCutoffDay = async (day: number) => {
    if (day === cutoffDay || savingCycle) return;
    setSavingCycle(true);
    try {
      const res = await api.setMonthCutoffDay(day);
      bumpVersion();
      setMonth(res.currentMonth);
      const msg =
        day <= 1
          ? 'Ciclo restaurado para o mês calendário padrão (dia 1).'
          : `Virada do mês definida para o dia ${day} (${res.updatedCount} lançamento(s) recalculado(s)).`;
      snack.showUndo(msg, async () => {
        const undoRes = await api.setMonthCutoffDay(res.previousMonthCutoffDay);
        bumpVersion();
        setMonth(undoRes.currentMonth);
      });
    } catch (err) {
      snack.show(err instanceof Error ? err.message : 'Falha ao salvar dia de virada do mês.');
    } finally {
      setSavingCycle(false);
    }
  };

  useEffect(() => {
    if (!pluggyCfg.data) return;
    if (pluggyCfg.data.itemIds.length > 0 && !itemIds) {
      setItemIds(pluggyCfg.data.itemIds.join(', '));
    }
    if (pluggyCfg.data.authorizedAt && !authorizedAt) {
      setAuthorizedAt(pluggyCfg.data.authorizedAt);
    }
    setPaymentsSandbox(pluggyCfg.data.paymentsSandbox);
  }, [pluggyCfg.data, itemIds, authorizedAt]);

  const handleSavePluggy = async () => {
    setSavingPluggy(true);
    try {
      const res = await api.savePluggyConfig({
        clientId: clientId.trim(),
        clientSecret: clientSecret.trim() || undefined,
        itemIds: itemIds.trim(),
        authorizedAt: authorizedAt.trim() || undefined,
        paymentsSandbox,
      });
      setClientSecret('');
      bumpVersion();
      if (res.sync.error) {
        snack.show(`Conectado, mas a sincronização teve erro: ${res.sync.error}`);
      } else {
        snack.show(`Pluggy Passport conectado! +${res.sync.summary?.added ?? 0} lançamentos sincronizados.`);
      }
    } catch (err) {
      snack.show(err instanceof Error ? err.message : 'Falha ao salvar configuração Pluggy Passport.');
    } finally {
      setSavingPluggy(false);
    }
  };

  const handleDisconnectPluggy = async () => {
    setSavingPluggy(true);
    try {
      await api.deletePluggyConfig();
      setClientId('');
      setClientSecret('');
      setItemIds('');
      setAuthorizedAt('');
      bumpVersion();
      snack.show('Conexão Pluggy Passport desconectada. Voltando ao modo demonstração.');
    } catch (err) {
      snack.show(err instanceof Error ? err.message : 'Falha ao desconectar.');
    } finally {
      setSavingPluggy(false);
    }
  };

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

  const isCloud = Boolean(meta?.cloudMode || pluggyCfg.data?.cloudMode);

  return (
    <Page
      title="Conexões e ajustes"
      subtitle="Pluggy Passport, saúde das conexões, contas ocultas, regras, aparência e app Android"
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
                          ? 'Dados fictícios (demonstração)'
                          : 'Dados reais conectados via Pluggy Passport / Open Finance'}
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

              {isCloud && (
                <GridItem md={12}>
                  <Card variant="elevated" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <SectionHeader
                      title="Pluggy Passport (Open Finance)"
                      subtitle={
                        pluggyCfg.data?.configured
                          ? `Conectado (${pluggyCfg.data.clientIdMasked ?? 'credencial salva'} · ${pluggyCfg.data.itemIds.length} conexão(ões))`
                          : 'Conecte seus bancos gratuitos em passport.pluggy.ai → Acesso à API'
                      }
                      action={
                        !user ? (
                          <Button
                            variant="filled"
                            size="sm"
                            icon="login"
                            onClick={() => void signInWithGoogle().then((u) => u && bumpVersion())}
                          >
                            Entrar com Google
                          </Button>
                        ) : null
                      }
                    />
                    <Text variant="bodySmall" color="muted">
                      1. Acesse{' '}
                      <a
                        href="https://passport.pluggy.ai"
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: 'var(--md-sys-color-primary)', fontWeight: 500 }}
                      >
                        passport.pluggy.ai
                      </a>{' '}
                      e conecte seus bancos via Open Finance. 2. Em <strong>Acesso à API</strong>, ative e
                      selecione as conexões. 3. Cole Client ID, Client Secret e Item IDs abaixo (o Secret fica
                      salvo apenas no servidor, nunca volta para o navegador).
                    </Text>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                        gap: 10,
                      }}
                    >
                      <TextField
                        label="Client ID"
                        value={clientId}
                        onChange={(e) => setClientId(e.target.value)}
                        placeholder={pluggyCfg.data?.clientIdMasked ?? 'Cole seu Client ID'}
                      />
                      <TextField
                        label="Client Secret"
                        type="password"
                        value={clientSecret}
                        onChange={(e) => setClientSecret(e.target.value)}
                        placeholder={
                          pluggyCfg.data?.configured
                            ? 'Deixe em branco para manter'
                            : 'Cole seu Client Secret'
                        }
                      />
                      <TextField
                        label="Data da autorização (opcional)"
                        value={authorizedAt}
                        onChange={(e) => setAuthorizedAt(e.target.value)}
                        placeholder="AAAA-MM-DD"
                      />
                    </div>
                    <TextField
                      label="Item IDs (separados por vírgula)"
                      value={itemIds}
                      onChange={(e) => setItemIds(e.target.value)}
                      placeholder="uuid-banco-1, uuid-banco-2"
                    />
                    <Switch
                      checked={paymentsSandbox}
                      onChange={setPaymentsSandbox}
                      label="Modo Sandbox para pagamentos"
                      description="Ativa o ambiente de testes de iniciação de pagamento sem movimentar dinheiro real"
                    />
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                      <Button
                        variant="filled"
                        icon="link"
                        loading={savingPluggy}
                        onClick={() => void handleSavePluggy()}
                      >
                        Conectar e sincronizar bancos
                      </Button>
                      {pluggyCfg.data?.configured && (
                        <Button
                          variant="outlined"
                          icon="link_off"
                          disabled={savingPluggy}
                          onClick={() => void handleDisconnectPluggy()}
                        >
                          Desconectar Pluggy
                        </Button>
                      )}
                    </div>
                  </Card>
                </GridItem>
              )}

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
                    <SectionHeader
                      title="Ciclo do mês (dia do salário)"
                      subtitle={
                        cutoffDay > 1
                          ? `Virada automática a partir do dia ${cutoffDay}`
                          : 'Mês calendário padrão (dia 1)'
                      }
                    />
                    <Text variant="bodySmall" color="muted">
                      Recebe no fim do mês e já faz pagamentos do mês seguinte? Lançamentos em{' '}
                      <strong>conta corrente</strong> (salário, Pix, boletos e transferências) a partir do dia
                      escolhido passam a contar no <strong>mês seguinte</strong>. Cartões de crédito continuam
                      seguindo o vencimento da fatura.
                    </Text>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {CUTOFF_PRESETS.map((p) => (
                        <Button
                          key={p.day}
                          variant={cutoffDay === p.day ? 'filled' : 'tonal'}
                          size="sm"
                          disabled={savingCycle}
                          onClick={() => void handleSetCutoffDay(p.day)}
                        >
                          {p.label}
                        </Button>
                      ))}
                    </div>
                    <Select
                      label="Dia de virada"
                      value={String(cutoffDay)}
                      disabled={savingCycle}
                      onChange={(e) => void handleSetCutoffDay(Number(e.target.value))}
                      options={CUTOFF_DAY_OPTIONS}
                    />
                    <Text variant="bodySmall" color="muted">
                      {cutoffDay <= 1
                        ? 'Exemplo: lançamentos de 01/11 a 30/11 entram em novembro.'
                        : cutoffDay >= 30
                          ? `Exemplo: lançamentos do dia ${cutoffDay}/11 (ou último dia do mês, como 28/02) entram no mês seguinte. Exceções podem ser ajustadas individualmente em cada transação.`
                          : `Exemplo: lançamentos de ${cutoffDay}/11 a 30/11 entram em dezembro. Exceções podem ser ajustadas individualmente em cada transação.`}
                    </Text>
                  </Card>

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
                    <SectionHeader
                      title={isCloud ? 'Instalar como aplicativo (PWA)' : 'App Android / Rede local'}
                    />
                    {isCloud ? (
                      <>
                        {installed ? (
                          <Text variant="bodySmall" color="positive">
                            Aplicativo instalado e rodando em modo independente.
                          </Text>
                        ) : (
                          <>
                            {canInstall && (
                              <Button variant="filled" icon="install_mobile" onClick={() => void install()}>
                                Instalar aplicativo
                              </Button>
                            )}
                            <Text variant="bodySmall" color="muted">
                              No <strong>Android (Chrome)</strong>: toque no menu (⋮) →{' '}
                              <strong>Instalar aplicativo</strong> (ou <em>Adicionar à tela inicial</em>). No{' '}
                              <strong>PC (Chrome/Edge)</strong>: clique no ícone de instalação na barra de
                              endereço. No <strong>iPhone (Safari)</strong>: Compartilhar →{' '}
                              <strong>Adicionar à Tela de Início</strong>.
                            </Text>
                          </>
                        )}
                      </>
                    ) : (
                      <>
                        <Text variant="bodySmall" color="muted">
                          Este painel é um PWA instalável no Android (Chrome → "Adicionar à tela inicial") e
                          também inclui `capacitor.config.ts` para gerar APK nativo local ou rodar via Termux.
                        </Text>
                        {pairRes.data?.enabled && pairRes.data.pairingUrls[0] ? (
                          <div
                            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}
                          >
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
                      </>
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
