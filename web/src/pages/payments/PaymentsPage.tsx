import { useState } from 'react';
import { useSearchParams } from 'react-router';
import type {
  AccountsResponse,
  PaymentIntentDto,
  PaymentKind,
  PaymentsResponse,
} from '../../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { useApi } from '../../api/useApi.ts';
import {
  Button,
  Card,
  Chip,
  ChipSet,
  DetailSheet,
  Dialog,
  LinearProgress,
  List,
  ListItem,
  QrCode,
  SegmentedButtons,
  Select,
  Text,
  TextField,
} from '../../design/components/index.ts';
import { Money, SectionHeader } from '../../design/finance/index.ts';
import { formatDate } from '../../design/format.ts';
import { AsyncContent, Grid, GridItem, Page } from '../../design/page/Page.tsx';
import { useSnackbar } from '../../design/providers/SnackbarProvider.tsx';
import { openExternalBankUrl, shareOrCopyText } from '../../native/android.ts';
import { useMeta } from '../../state/meta.tsx';

const STATUS_LABEL: Record<string, { text: string; tone: string }> = {
  draft: { text: 'Rascunho', tone: '' },
  awaiting_bank_auth: { text: 'Aguardando banco', tone: 'fin-tag--warn' },
  authorized: { text: 'Autorizado', tone: 'fin-tag--note' },
  completed: { text: 'Concluído', tone: '' },
  rejected: { text: 'Recusado', tone: 'fin-tag--err' },
  expired: { text: 'Expirado', tone: 'fin-tag--warn' },
  canceled: { text: 'Cancelado', tone: '' },
};

export default function PaymentsPage() {
  const { version, bumpVersion } = useMeta();
  const snack = useSnackbar();
  const [params] = useSearchParams();
  const payRes = useApi<PaymentsResponse>('/api/payments', version);
  const accRes = useApi<AccountsResponse>('/api/accounts', version);

  const initialAmt = params.get('amountCents')
    ? (Number(params.get('amountCents')) / 100).toFixed(2).replace('.', ',')
    : '';
  const initialKind = (params.get('kind') as PaymentKind) || 'pix_key';

  const [kind, setKind] = useState<PaymentKind>(initialKind);
  const [amountInput, setAmountInput] = useState(initialAmt);
  const [recipientName, setRecipientName] = useState(params.get('recipientName') || '');
  const [pixKey, setPixKey] = useState('');
  const [brcodeInput, setBrcodeInput] = useState('');
  const [description, setDescription] = useState(params.get('description') || '');
  const [sourceAccountId, setSourceAccountId] = useState('');
  const [confirmDraft, setConfirmDraft] = useState<PaymentIntentDto | null>(null);
  const [selectedPay, setSelectedPay] = useState<PaymentIntentDto | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Add recipient modal
  const [recOpen, setRecOpen] = useState(false);
  const [recName, setRecName] = useState('');
  const [recKey, setRecKey] = useState('');

  const bankAccounts = (accRes.data?.accounts ?? []).filter((a) => a.kind === 'BANK');

  function safeUuid(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    const bytes = new Uint8Array(16);
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  const createDraft = async () => {
    const parsedCents = Math.round(Number(amountInput.replace(/\./g, '').replace(',', '.')) * 100);
    if (!Number.isFinite(parsedCents) || parsedCents <= 0) {
      snack.show('Informe um valor válido em reais.');
      return;
    }
    setSubmitting(true);
    try {
      const draft = await api.createPayment({
        idempotencyKey: safeUuid(),
        kind,
        amountCents: parsedCents,
        description: description.trim() || recipientName.trim() || 'Pagamento Pix',
        sourceAccountId: sourceAccountId || bankAccounts[0]?.accountId || null,
        recipientName: recipientName.trim() || 'Favorecido Pix',
        recipientKey: kind === 'pix_key' ? pixKey.trim() : null,
        brcodePayload: kind === 'brcode' ? brcodeInput.trim() : null,
      });
      setConfirmDraft(draft);
      bumpVersion();
    } catch (err) {
      snack.show(err instanceof Error ? err.message : 'Erro ao preparar pagamento.');
    } finally {
      setSubmitting(false);
    }
  };

  const startAuth = async (payment: PaymentIntentDto) => {
    setSubmitting(true);
    try {
      const updated = await api.authorizePayment(payment.id);
      setConfirmDraft(null);
      setSelectedPay(updated);
      bumpVersion();
      if (updated.authUrl && !updated.authUrl.startsWith('#mock-auth')) {
        openExternalBankUrl(updated.authUrl);
      }
      snack.show(
        updated.provider === 'mock'
          ? 'Autorização iniciada no simulador local. Aprove ou recuse no painel.'
          : 'Autorização aberta no seu banco.',
      );
    } catch (err) {
      snack.show(err instanceof Error ? err.message : 'Falha ao iniciar autorização.');
    } finally {
      setSubmitting(false);
    }
  };

  const mockDecide = async (payment: PaymentIntentDto, decision: 'approve' | 'reject') => {
    setSubmitting(true);
    try {
      const updated = await api.mockPaymentDecision(payment.id, decision);
      setSelectedPay(updated);
      bumpVersion();
      snack.show(
        decision === 'approve'
          ? 'Pagamento autorizado e conciliado no extrato!'
          : 'Pagamento recusado no banco simulado.',
      );
    } catch (err) {
      snack.show(err instanceof Error ? err.message : 'Falha ao finalizar autorização.');
    } finally {
      setSubmitting(false);
    }
  };

  const shareCode = async (payload: string) => {
    const res = await shareOrCopyText('Pix Copia e Cola', payload);
    snack.show(
      res === 'shared'
        ? 'Código Pix compartilhado.'
        : res === 'copied'
          ? 'Código Pix copiado para a área de transferência.'
          : 'Não foi possível copiar o código.',
    );
  };

  const addRecipient = async () => {
    try {
      await api.createRecipient({ name: recName, pixKey: recKey });
      setRecOpen(false);
      setRecName('');
      setRecKey('');
      bumpVersion();
      snack.show('Favorecido salvo.');
    } catch (err) {
      snack.show(err instanceof Error ? err.message : 'Chave Pix inválida.');
    }
  };

  return (
    <Page
      title="Pagamentos"
      subtitle="Pix BR Code EMVCo (gratuito) e iniciação com autorização do banco (Open Finance ITP / Mock)"
      actions={
        <Button variant="tonal" icon="person_add" onClick={() => setRecOpen(true)}>
          Novo favorecido
        </Button>
      }
    >
      <AsyncContent data={payRes.data} loading={payRes.loading} error={payRes.error} onRetry={payRes.reload}>
        {(d) => (
          <Grid>
            <GridItem md={12}>
              <Card variant={d.provider === 'mock' ? 'tonal' : 'primary'}>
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
                    <Text variant="titleSmall" emphasized>
                      {d.provider === 'mock'
                        ? 'Modo simulado ativo (PAYMENT_PROVIDER=mock)'
                        : 'Pluggy Payments / Open Finance ITP ativo'}
                    </Text>
                    <Text variant="bodySmall" color="muted">
                      Nenhuma senha bancária é armazenada aqui. A autorização ocorre sempre no aplicativo do
                      banco (ou simulador local).
                    </Text>
                  </div>
                  <div style={{ minWidth: 220 }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 12,
                        marginBottom: 4,
                      }}
                    >
                      <span>Limite diário</span>
                      <span>
                        <Money cents={d.dailyUsedCents} /> / <Money cents={d.dailyLimitCents} />
                      </span>
                    </div>
                    <LinearProgress value={d.dailyUsedCents} max={Math.max(1, d.dailyLimitCents)} />
                  </div>
                </div>
              </Card>
            </GridItem>

            <GridItem md={7}>
              <Card variant="elevated" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <SectionHeader title="Preparar pagamento" subtitle="Confirmação obrigatória em 2 etapas" />
                <SegmentedButtons
                  ariaLabel="Forma de pagamento"
                  value={kind}
                  onChange={setKind}
                  options={[
                    { value: 'pix_key', label: 'Chave Pix' },
                    { value: 'brcode', label: 'Copia e Cola' },
                    { value: 'bill', label: 'Fatura / Conta' },
                  ]}
                />

                {kind === 'pix_key' && d.recipients.length > 0 && (
                  <ChipSet>
                    {d.recipients.map((r) => (
                      <Chip
                        key={r.id}
                        label={r.name}
                        icon="person"
                        onClick={() => {
                          setRecipientName(r.name);
                          setPixKey(r.pixKey);
                        }}
                      />
                    ))}
                  </ChipSet>
                )}

                {kind === 'brcode' ? (
                  <TextField
                    label="Código Pix Copia e Cola (EMVCo)"
                    value={brcodeInput}
                    onChange={(e) => setBrcodeInput(e.target.value)}
                    placeholder="00020126…"
                  />
                ) : (
                  <>
                    <TextField
                      label="Nome do favorecido / emissor"
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      placeholder="Ex.: Maria Silva"
                    />
                    {kind === 'pix_key' && (
                      <TextField
                        label="Chave Pix (CPF, CNPJ, e-mail, telefone ou aleatória)"
                        value={pixKey}
                        onChange={(e) => setPixKey(e.target.value)}
                        placeholder="maria@exemplo.com.br"
                      />
                    )}
                  </>
                )}

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                    gap: 10,
                  }}
                >
                  <TextField
                    label="Valor (R$)"
                    prefix="R$"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="150,00"
                  />
                  {bankAccounts.length > 0 && (
                    <Select
                      label="Conta de origem"
                      value={sourceAccountId || bankAccounts[0]?.accountId}
                      onChange={(e) => setSourceAccountId(e.target.value)}
                      options={bankAccounts.map((a) => ({ value: a.accountId, label: a.displayName }))}
                    />
                  )}
                </div>
                <TextField
                  label="Descrição"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ex.: Aluguel novembro"
                />

                <Button
                  variant="filled"
                  icon="verified_user"
                  loading={submitting}
                  onClick={() => void createDraft()}
                >
                  Revisar e autorizar no banco
                </Button>
              </Card>
            </GridItem>

            <GridItem md={5}>
              <Card variant="elevated" style={{ height: '100%' }}>
                <SectionHeader title="Histórico recente" subtitle="Com trilha de auditoria" />
                {d.items.length === 0 ? (
                  <Text variant="bodySmall" color="muted">
                    Nenhum pagamento iniciado ainda.
                  </Text>
                ) : (
                  <List segmented>
                    {d.items.map((p) => {
                      const st = STATUS_LABEL[p.status] ?? { text: p.status, tone: '' };
                      return (
                        <ListItem
                          key={p.id}
                          title={
                            <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span>{p.recipientName}</span>
                              <span className={`fin-tag ${st.tone}`}>{st.text}</span>
                            </span>
                          }
                          subtitle={`${formatDate(p.createdAt, true)} · ${p.description}`}
                          trailing={
                            <strong>
                              <Money cents={p.amountCents} />
                            </strong>
                          }
                          onClick={() => setSelectedPay(p)}
                        />
                      );
                    })}
                  </List>
                )}
              </Card>
            </GridItem>
          </Grid>
        )}
      </AsyncContent>

      {/* Step 2 Confirmation Dialog */}
      <Dialog
        open={Boolean(confirmDraft)}
        onClose={() => setConfirmDraft(null)}
        title="Confirmar envio para autorização"
        actions={
          confirmDraft && (
            <>
              <Button variant="text" onClick={() => setConfirmDraft(null)}>
                Voltar
              </Button>
              <Button
                variant="filled"
                icon="lock"
                loading={submitting}
                onClick={() => void startAuth(confirmDraft)}
              >
                Autorizar no banco
              </Button>
            </>
          )
        }
      >
        {confirmDraft && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Text variant="headlineMedium" emphasized>
              <Money cents={confirmDraft.amountCents} />
            </Text>
            <Text variant="bodyMedium">
              <strong>Favorecido:</strong> {confirmDraft.recipientName}
            </Text>
            <Text variant="bodySmall" color="muted">
              <strong>Descrição:</strong> {confirmDraft.description}
            </Text>
            {confirmDraft.brcodePayload && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 8,
                  paddingTop: 8,
                }}
              >
                <QrCode value={confirmDraft.brcodePayload} size={170} label="QR Code Pix" />
                <Button
                  variant="outlined"
                  size="sm"
                  icon="share"
                  onClick={() => void shareCode(confirmDraft.brcodePayload!)}
                >
                  Copiar / Compartilhar Pix
                </Button>
              </div>
            )}
          </div>
        )}
      </Dialog>

      {/* Payment Detail + Mock Bank Authorization + Audit Trail */}
      <DetailSheet
        open={Boolean(selectedPay)}
        onClose={() => setSelectedPay(null)}
        title={selectedPay?.recipientName ?? 'Pagamento'}
        subtitle={
          selectedPay ? `Status: ${STATUS_LABEL[selectedPay.status]?.text ?? selectedPay.status}` : undefined
        }
      >
        {selectedPay && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Text variant="displayMedium" emphasized>
              <Money cents={selectedPay.amountCents} />
            </Text>
            <Text variant="bodySmall" color="muted">
              {selectedPay.description}
            </Text>

            {selectedPay.brcodePayload && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                <QrCode value={selectedPay.brcodePayload} size={180} label="QR Code Pix" />
                <Button
                  variant="tonal"
                  size="sm"
                  icon="share"
                  onClick={() => void shareCode(selectedPay.brcodePayload!)}
                >
                  Compartilhar / Copiar Pix
                </Button>
              </div>
            )}

            {selectedPay.status === 'draft' && (
              <Button variant="filled" icon="lock" onClick={() => void startAuth(selectedPay)}>
                Iniciar autorização bancária
              </Button>
            )}

            {selectedPay.status === 'awaiting_bank_auth' && selectedPay.provider === 'mock' && (
              <Card variant="tonal" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <Text variant="titleSmall" emphasized>
                  Simulador de autorização do banco
                </Text>
                <Text variant="bodySmall" color="muted">
                  Em produção, esta etapa abre o app do seu banco para biometria. Aqui você simula aprovar ou
                  recusar.
                </Text>
                <div style={{ display: 'flex', gap: 8 }}>
                  <Button
                    variant="filled"
                    icon="check"
                    loading={submitting}
                    onClick={() => void mockDecide(selectedPay, 'approve')}
                  >
                    Aprovar pagamento
                  </Button>
                  <Button
                    variant="danger"
                    icon="close"
                    loading={submitting}
                    onClick={() => void mockDecide(selectedPay, 'reject')}
                  >
                    Recusar
                  </Button>
                </div>
              </Card>
            )}

            {selectedPay.status === 'awaiting_bank_auth' &&
              selectedPay.provider === 'pluggy' &&
              selectedPay.authUrl && (
                <Button
                  variant="filled"
                  icon="open_in_new"
                  onClick={() => openExternalBankUrl(selectedPay.authUrl!)}
                >
                  Abrir aplicativo do banco
                </Button>
              )}

            <div>
              <Text variant="titleSmall" emphasized style={{ marginBottom: 6 }}>
                Trilha de auditoria
              </Text>
              <List segmented>
                {selectedPay.events.map((ev) => (
                  <ListItem
                    key={ev.id}
                    title={ev.eventType}
                    subtitle={`${ev.actor} · ${formatDate(ev.createdAt, true)}`}
                  />
                ))}
              </List>
            </div>
          </div>
        )}
      </DetailSheet>

      <Dialog
        open={recOpen}
        onClose={() => setRecOpen(false)}
        title="Novo favorecido Pix"
        actions={
          <>
            <Button variant="text" onClick={() => setRecOpen(false)}>
              Cancelar
            </Button>
            <Button variant="filled" onClick={() => void addRecipient()}>
              Salvar
            </Button>
          </>
        }
      >
        <TextField label="Nome" value={recName} onChange={(e) => setRecName(e.target.value)} />
        <TextField
          label="Chave Pix"
          value={recKey}
          onChange={(e) => setRecKey(e.target.value)}
          placeholder="CPF, CNPJ, e-mail, telefone ou EVP"
        />
      </Dialog>
    </Page>
  );
}
