import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import type {
  AccountsResponse,
  BrCodeResponse,
  PaymentIntentDto,
  PaymentKind,
  PaymentRecipientDto,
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
  IconButton,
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
import { links } from '../../links.ts';
import { openExternalBankUrl, shareOrCopyText } from '../../native/android.ts';
import { useMeta } from '../../state/meta.tsx';
import { isQrCameraSupported, QrScannerModal } from './QrScannerModal.tsx';

const STATUS_LABEL: Record<string, { text: string; tone: string }> = {
  draft: { text: 'Pronto p/ pagar', tone: 'fin-tag--note' },
  awaiting_bank_auth: { text: 'Aguardando banco', tone: 'fin-tag--warn' },
  authorized: { text: 'Autorizado', tone: 'fin-tag--note' },
  completed: { text: 'Pago', tone: '' },
  rejected: { text: 'Recusado', tone: 'fin-tag--err' },
  expired: { text: 'Expirado', tone: 'fin-tag--warn' },
  canceled: { text: 'Cancelado', tone: '' },
};

const EVENT_LABEL: Record<string, string> = {
  created: 'Pagamento preparado',
  authorization_started: 'Autorização bancária iniciada',
  bank_authorized_completed: 'Autorizado e concluído no banco',
  bank_rejected: 'Recusado na autorização bancária',
  user_marked_paid: 'Marcado como pago no app do banco',
  auto_reconciled_sync: 'Conciliado automaticamente com o extrato',
  reopened_undo: 'Reaberto (Desfazer)',
  canceled: 'Cancelado pelo usuário',
  status_completed: 'Confirmado pela instituição',
  status_authorized: 'Autorizado pela instituição',
  status_rejected: 'Recusado pela instituição',
  status_expired: 'Autorização expirada',
  status_canceled: 'Cancelado pela instituição',
};

export default function PaymentsPage() {
  const { version, bumpVersion } = useMeta();
  const snack = useSnackbar();
  const navigate = useNavigate();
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
  const [brcodePreview, setBrcodePreview] = useState<BrCodeResponse | null>(null);
  const [description, setDescription] = useState(params.get('description') || '');
  const [sourceAccountId, setSourceAccountId] = useState('');
  const [confirmDraft, setConfirmDraft] = useState<PaymentIntentDto | null>(null);
  const [selectedPay, setSelectedPay] = useState<PaymentIntentDto | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  // Add recipient modal
  const [recOpen, setRecOpen] = useState(false);
  const [recName, setRecName] = useState('');
  const [recKey, setRecKey] = useState('');

  const bankAccounts = (accRes.data?.accounts ?? []).filter((a) => a.kind === 'BANK');
  const canScanQr = isQrCameraSupported();

  // Live decode pasted or scanned BR Code
  useEffect(() => {
    if (kind !== 'brcode') {
      setBrcodePreview(null);
      return;
    }
    const trimmed = brcodeInput.trim();
    if (trimmed.length < 20) {
      setBrcodePreview(null);
      return;
    }
    let cancelled = false;
    const t = window.setTimeout(() => {
      api
        .brcode({ payload: trimmed })
        .then((res) => {
          if (cancelled) return;
          setBrcodePreview(res);
          if (res.valid) {
            if (res.merchantName && !recipientName.trim()) setRecipientName(res.merchantName);
            if (res.amountCents && res.amountCents > 0) {
              setAmountInput((res.amountCents / 100).toFixed(2).replace('.', ','));
            }
          }
        })
        .catch(() => {
          if (!cancelled) setBrcodePreview(null);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [kind, brcodeInput, recipientName]);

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
        recipientName: recipientName.trim() || brcodePreview?.merchantName || 'Favorecido Pix',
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

  const markPaid = async (payment: PaymentIntentDto) => {
    const prevStatus = payment.status === 'awaiting_bank_auth' ? 'awaiting_bank_auth' : 'draft';
    setSubmitting(true);
    try {
      const updated = await api.markPaymentPaid(payment.id);
      setConfirmDraft(null);
      setSelectedPay(updated);
      bumpVersion();
      snack.showUndo(
        updated.linkedTxLocalKey
          ? 'Pagamento marcado como pago e conciliado no extrato!'
          : 'Marcado como pago. Será conciliado quando o banco sincronizar.',
        async () => {
          const reopened = await api.reopenPayment(payment.id, prevStatus);
          setSelectedPay(reopened);
          bumpVersion();
        },
      );
    } catch (err) {
      snack.show(err instanceof Error ? err.message : 'Falha ao marcar como pago.');
    } finally {
      setSubmitting(false);
    }
  };

  const refreshStatus = async (payment: PaymentIntentDto) => {
    setSubmitting(true);
    try {
      const updated = await api.refreshPayment(payment.id);
      setSelectedPay(updated);
      bumpVersion();
      snack.show(`Status atualizado: ${STATUS_LABEL[updated.status]?.text ?? updated.status}.`);
    } catch (err) {
      snack.show(err instanceof Error ? err.message : 'Falha ao consultar status.');
    } finally {
      setSubmitting(false);
    }
  };

  const cancelItem = async (payment: PaymentIntentDto) => {
    const prevStatus = payment.status === 'awaiting_bank_auth' ? 'awaiting_bank_auth' : 'draft';
    setSubmitting(true);
    try {
      const updated = await api.cancelPayment(payment.id);
      setConfirmDraft(null);
      setSelectedPay(updated);
      bumpVersion();
      snack.showUndo('Pagamento cancelado.', async () => {
        const reopened = await api.reopenPayment(payment.id, prevStatus);
        setSelectedPay(reopened);
        bumpVersion();
      });
    } catch (err) {
      snack.show(err instanceof Error ? err.message : 'Falha ao cancelar pagamento.');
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
          ? 'Código Pix copiado! Abra o app do seu banco para pagar.'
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

  const removeRecipient = async (r: PaymentRecipientDto) => {
    try {
      await api.deleteRecipient(r.id);
      bumpVersion();
      snack.showUndo(`Favorecido "${r.name}" removido.`, async () => {
        await api.createRecipient({
          name: r.name,
          pixKey: r.pixKey,
          bankName: r.bankName ?? undefined,
          city: r.city,
        });
        bumpVersion();
      });
    } catch (err) {
      snack.show(err instanceof Error ? err.message : 'Falha ao remover favorecido.');
    }
  };

  return (
    <Page
      title="Pagamentos"
      subtitle="Pix QR Code / Copia e Cola (funciona em todos os bancos) + Open Finance ITP"
      actions={
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {canScanQr && (
            <Button
              variant="outlined"
              icon="qr_code_scanner"
              onClick={() => {
                setKind('brcode');
                setScannerOpen(true);
              }}
            >
              Ler QR
            </Button>
          )}
          <Button variant="tonal" icon="person_add" onClick={() => setRecOpen(true)}>
            Novo favorecido
          </Button>
        </div>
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
                  <div style={{ maxWidth: 640 }}>
                    <Text variant="titleSmall" emphasized>
                      {d.provider === 'mock'
                        ? 'Pix QR Code real + Simulador de autorização bancária'
                        : 'Pix QR Code / Copia e Cola (todos os bancos) + Open Finance ITP'}
                    </Text>
                    <Text variant="bodySmall" color="muted">
                      Gere o QR Code ou Pix Copia e Cola, pague no app do seu banco e marque como pago — o
                      painel concilia automaticamente com seu extrato ao sincronizar. Se sua conta tiver
                      iniciação Open Finance (ITP) ativa, também pode autorizar direto pelo banco.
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
                <SectionHeader
                  title="Preparar pagamento"
                  subtitle="Validação local EMVCo e confirmação em 2 etapas"
                />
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
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                      <div style={{ flex: 1 }}>
                        <TextField
                          label="Código Pix Copia e Cola (EMVCo)"
                          value={brcodeInput}
                          onChange={(e) => setBrcodeInput(e.target.value)}
                          placeholder="00020126…"
                        />
                      </div>
                      {canScanQr && (
                        <Button variant="tonal" icon="qr_code_scanner" onClick={() => setScannerOpen(true)}>
                          Câmera
                        </Button>
                      )}
                    </div>
                    {brcodePreview && (
                      <Text variant="bodySmall" color={brcodePreview.valid ? 'positive' : 'error'}>
                        {brcodePreview.valid
                          ? `BR Code válido · ${brcodePreview.merchantName || 'Destinatário'}${
                              brcodePreview.merchantCity ? ` (${brcodePreview.merchantCity})` : ''
                            }`
                          : 'Código Pix inválido (falha na verificação CRC16).'}
                      </Text>
                    )}
                  </div>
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
                  icon="qr_code_2"
                  loading={submitting}
                  onClick={() => void createDraft()}
                >
                  Gerar Pix e revisar
                </Button>
              </Card>
            </GridItem>

            <GridItem md={5}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <Card variant="elevated">
                  <SectionHeader title="Histórico recente" subtitle="Com conciliação e auditoria" />
                  {d.items.length === 0 ? (
                    <Text variant="bodySmall" color="muted">
                      Nenhum pagamento preparado ainda.
                    </Text>
                  ) : (
                    <List segmented>
                      {d.items.map((p) => {
                        const st = STATUS_LABEL[p.status] ?? { text: p.status, tone: '' };
                        return (
                          <ListItem
                            key={p.id}
                            title={
                              <span
                                style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}
                              >
                                <span>{p.recipientName}</span>
                                <span className={`fin-tag ${st.tone}`}>{st.text}</span>
                                {p.linkedTxLocalKey && <span className="fin-tag">Conciliado</span>}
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

                {d.recipients.length > 0 && (
                  <Card variant="elevated">
                    <SectionHeader title="Favorecidos salvos" subtitle="Toque para preencher o Pix" />
                    <List segmented>
                      {d.recipients.map((r) => (
                        <ListItem
                          key={r.id}
                          title={r.name}
                          subtitle={`${r.keyType.toUpperCase()} · ${r.pixKey}`}
                          onClick={() => {
                            setKind('pix_key');
                            setRecipientName(r.name);
                            setPixKey(r.pixKey);
                          }}
                          trailing={
                            <IconButton
                              size="sm"
                              icon="delete"
                              label={`Remover ${r.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                void removeRecipient(r);
                              }}
                            />
                          }
                        />
                      ))}
                    </List>
                  </Card>
                )}
              </div>
            </GridItem>
          </Grid>
        )}
      </AsyncContent>

      {/* Step 2 Confirmation Dialog: Pix Copy/QR first + optional Bank ITP */}
      <Dialog
        open={Boolean(confirmDraft)}
        onClose={() => setConfirmDraft(null)}
        title="Revisar e pagar"
        actions={
          confirmDraft && (
            <>
              <Button variant="text" onClick={() => setConfirmDraft(null)}>
                Fechar
              </Button>
              <Button
                variant="tonal"
                icon="check_circle"
                loading={submitting}
                onClick={() => void markPaid(confirmDraft)}
              >
                Já paguei no banco
              </Button>
              <Button
                variant={confirmDraft.provider === 'mock' ? 'filled' : 'outlined'}
                icon="lock"
                loading={submitting}
                onClick={() => void startAuth(confirmDraft)}
              >
                {confirmDraft.provider === 'mock' ? 'Simular banco' : 'Autorizar (ITP)'}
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
                  gap: 10,
                  paddingTop: 8,
                }}
              >
                <QrCode value={confirmDraft.brcodePayload} size={185} label="QR Code Pix" />
                <Button
                  variant="filled"
                  icon="content_copy"
                  onClick={() => void shareCode(confirmDraft.brcodePayload!)}
                >
                  Copiar / Compartilhar Pix
                </Button>
                <Text variant="bodySmall" color="muted" style={{ textAlign: 'center' }}>
                  Escaneie o QR ou cole no app do seu banco. Depois clique em{' '}
                  <strong>Já paguei no banco</strong> (ou aguarde a sincronização conciliar sozinha).
                </Text>
              </div>
            )}
          </div>
        )}
      </Dialog>

      {/* Payment Detail + Actions + Reconciliation Link + Audit Trail */}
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
              {selectedPay.sourceAccountName ? ` · ${selectedPay.sourceAccountName}` : ''}
            </Text>

            {selectedPay.errorMessage && (
              <Text variant="bodySmall" color="error">
                {selectedPay.errorMessage}
              </Text>
            )}

            {selectedPay.brcodePayload && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                <QrCode value={selectedPay.brcodePayload} size={180} label="QR Code Pix" />
                <Button
                  variant="filled"
                  size="sm"
                  icon="content_copy"
                  onClick={() => void shareCode(selectedPay.brcodePayload!)}
                >
                  Copiar / Compartilhar Pix
                </Button>
              </div>
            )}

            {selectedPay.linkedTxLocalKey && (
              <Button
                variant="tonal"
                icon="receipt_long"
                onClick={() => {
                  const txKey = selectedPay.linkedTxLocalKey!;
                  setSelectedPay(null);
                  navigate(links.transactions({ key: txKey }));
                }}
              >
                Ver lançamento conciliado no extrato
              </Button>
            )}

            {['draft', 'awaiting_bank_auth', 'authorized'].includes(selectedPay.status) && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Button
                  variant="tonal"
                  icon="check_circle"
                  loading={submitting}
                  onClick={() => void markPaid(selectedPay)}
                >
                  Já paguei no banco
                </Button>
                {selectedPay.status === 'draft' && (
                  <Button
                    variant="outlined"
                    icon="lock"
                    loading={submitting}
                    onClick={() => void startAuth(selectedPay)}
                  >
                    {selectedPay.provider === 'mock' ? 'Simular autorização' : 'Autorizar via ITP'}
                  </Button>
                )}
                {selectedPay.status === 'awaiting_bank_auth' && selectedPay.provider === 'pluggy' && (
                  <Button
                    variant="outlined"
                    icon="refresh"
                    loading={submitting}
                    onClick={() => void refreshStatus(selectedPay)}
                  >
                    Atualizar status
                  </Button>
                )}
                <Button
                  variant="text"
                  icon="cancel"
                  loading={submitting}
                  onClick={() => void cancelItem(selectedPay)}
                >
                  Cancelar
                </Button>
              </div>
            )}

            {selectedPay.status === 'awaiting_bank_auth' && selectedPay.provider === 'mock' && (
              <Card variant="tonal" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <Text variant="titleSmall" emphasized>
                  Simulador de autorização do banco
                </Text>
                <Text variant="bodySmall" color="muted">
                  No modo simulado você pode testar aprovar ou recusar a autorização bancária.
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
                    title={EVENT_LABEL[ev.eventType] ?? ev.eventType}
                    subtitle={`${ev.actor} · ${formatDate(ev.createdAt, true)}`}
                  />
                ))}
              </List>
            </div>
          </div>
        )}
      </DetailSheet>

      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(payload) => {
          setScannerOpen(false);
          setKind('brcode');
          setBrcodeInput(payload);
          snack.show('QR Code Pix lido com sucesso!');
        }}
      />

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
