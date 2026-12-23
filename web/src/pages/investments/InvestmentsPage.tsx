import { useState } from 'react';
import type {
  AssetClass,
  CurrencyCode,
  InvestmentHistoryResponse,
  InvestmentsResponse,
  PerformanceResponse,
  PositionDto,
} from '../../../../shared/types.ts';
import { ASSET_CLASSES } from '../../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { useApi } from '../../api/useApi.ts';
import {
  AreaTrend,
  ChartReadout,
  HorizontalBars,
  TimelineChart,
  TreemapChart,
} from '../../design/charts/index.ts';
import {
  Button,
  Card,
  DetailSheet,
  Dialog,
  List,
  ListItem,
  SegmentedButtons,
  Select,
  Tabs,
  Text,
  TextField,
} from '../../design/components/index.ts';
import { InfoHint, Money, SectionHeader } from '../../design/finance/index.ts';
import { formatDate, formatPct } from '../../design/format.ts';
import { AsyncContent, Grid, GridItem, Page } from '../../design/page/Page.tsx';
import { useSnackbar } from '../../design/providers/SnackbarProvider.tsx';
import { useMeta } from '../../state/meta.tsx';
import { TEXTS } from '../../texts.ts';

export default function InvestmentsPage() {
  const { version, bumpVersion } = useMeta();
  const snack = useSnackbar();
  const invRes = useApi<InvestmentsResponse>('/api/investments', version);
  const histRes = useApi<InvestmentHistoryResponse>('/api/investments/history', version);
  const perfRes = useApi<PerformanceResponse>('/api/investments/performance', version);

  const [allocTab, setAllocTab] = useState<'class' | 'institution' | 'issuer'>('class');
  const [selectedPos, setSelectedPos] = useState<PositionDto | null>(null);
  const [scrubHist, setScrubHist] = useState<Record<string, any> | null>(null);
  const [scrubPerf, setScrubPerf] = useState<Record<string, any> | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  // Manual investment form state
  const [mKind, setMKind] = useState<'asset' | 'value'>('asset');
  const [mTicker, setMTicker] = useState('');
  const [mName, setMName] = useState('');
  const [mInstitution, setMInstitution] = useState('Avenue');
  const [mClass, setMClass] = useState<AssetClass>('Exterior');
  const [mCurrency, setMCurrency] = useState<CurrencyCode>('USD');
  const [mQty, setMQty] = useState('');
  const [mValue, setMValue] = useState('');
  const [saving, setSaving] = useState(false);

  const handleLookup = async () => {
    if (!mTicker.trim()) return;
    try {
      const hit = await api.lookupTicker(mTicker.trim());
      setMName(hit.name);
      setMCurrency(hit.currency);
      snack.show(`${hit.ticker}: ${hit.name} encontrado.`);
    } catch (err) {
      snack.show(err instanceof Error ? err.message : 'Ticker não encontrado.');
    }
  };

  const submitManual = async () => {
    setSaving(true);
    try {
      await api.createManual({
        kind: mKind,
        name: mName.trim() || mTicker.trim().toUpperCase(),
        institution: mInstitution.trim() || 'Exterior',
        assetClass: mClass,
        currency: mCurrency,
        ticker: mKind === 'asset' ? mTicker.trim().toUpperCase() : undefined,
        quantity: mKind === 'asset' ? Number(mQty.replace(',', '.')) : undefined,
        valueCents: mKind === 'value' ? Math.round(Number(mValue.replace(',', '.')) * 100) : undefined,
      });
      setFormOpen(false);
      setMTicker('');
      setMName('');
      setMQty('');
      setMValue('');
      bumpVersion();
      snack.show('Investimento manual adicionado.');
    } catch (err) {
      snack.show(err instanceof Error ? err.message : 'Erro ao salvar investimento.');
    } finally {
      setSaving(false);
    }
  };

  const removeManual = async (pos: PositionDto) => {
    if (!pos.manualId) return;
    const id = pos.manualId;
    await api.deleteManual(id);
    setSelectedPos(null);
    bumpVersion();
    snack.showUndo(`${pos.name} removido.`, async () => {
      await api.restoreManual(id);
      bumpVersion();
    });
  };

  return (
    <Page
      title="Investimentos"
      subtitle="Posições consolidadas, rentabilidade TWR vs. CDI/IPCA e ativos manuais no exterior"
      actions={
        <Button variant="filled" icon="add" onClick={() => setFormOpen(true)}>
          Adicionar investimento
        </Button>
      }
    >
      <AsyncContent data={invRes.data} loading={invRes.loading} error={invRes.error} onRetry={invRes.reload}>
        {(d) => {
          const hasHistory = (histRes.data?.points.length ?? 0) >= 2;
          const allocItems =
            allocTab === 'class'
              ? d.allocation.byClass
              : allocTab === 'institution'
                ? d.allocation.byInstitution
                : d.allocation.byIssuer;

          return (
            <Grid>
              <GridItem md={12}>
                <Card
                  variant="primary"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 16,
                    alignItems: 'center',
                  }}
                >
                  <div>
                    <Text variant="labelLarge" color="inherit">
                      Patrimônio investido
                    </Text>
                    <Text variant="displayMedium" emphasized color="inherit">
                      <Money cents={d.totalCents} />
                    </Text>
                    <Text variant="bodySmall" color="inherit">
                      {d.positions.length} posição(ões) ativa(s)
                    </Text>
                  </div>
                  {perfRes.data?.portfolioPct !== null && perfRes.data?.portfolioPct !== undefined && (
                    <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
                      <div>
                        <Text variant="labelSmall" color="inherit">
                          Carteira
                        </Text>
                        <Text variant="titleLarge" emphasized color="inherit">
                          {formatPct(perfRes.data.portfolioPct)}
                        </Text>
                      </div>
                      {perfRes.data.cdiPct !== null && (
                        <div>
                          <Text variant="labelSmall" color="inherit">
                            CDI
                          </Text>
                          <Text variant="titleLarge" color="inherit">
                            {formatPct(perfRes.data.cdiPct)}
                          </Text>
                        </div>
                      )}
                      {perfRes.data.ipcaPct !== null && (
                        <div>
                          <Text variant="labelSmall" color="inherit">
                            IPCA
                          </Text>
                          <Text variant="titleLarge" color="inherit">
                            {formatPct(perfRes.data.ipcaPct)}
                          </Text>
                        </div>
                      )}
                    </div>
                  )}
                </Card>
              </GridItem>

              {hasHistory ? (
                <>
                  <GridItem md={6}>
                    <Card variant="elevated">
                      <SectionHeader
                        title="Evolução patrimonial"
                        subtitle={
                          <ChartReadout
                            title={scrubHist ? formatDate(scrubHist.date, true) : 'Posição atual'}
                            cents={scrubHist ? scrubHist.balanceCents : d.totalCents}
                          />
                        }
                      />
                      <AreaTrend
                        data={histRes.data?.points ?? []}
                        series={[{ key: 'balanceCents', label: 'Patrimônio' }]}
                        onScrub={setScrubHist}
                      />
                    </Card>
                  </GridItem>
                  <GridItem md={6}>
                    <Card variant="elevated">
                      <SectionHeader
                        title="Rentabilidade (base 100)"
                        subtitle={
                          scrubPerf
                            ? `${formatDate(scrubPerf.date, true)} · Carteira ${Number(scrubPerf.portfolio).toFixed(2)}`
                            : 'Carteira vs. CDI vs. IPCA'
                        }
                        action={
                          <InfoHint
                            label="TWR"
                            title="Rentabilidade ponderada no tempo"
                            body={TEXTS.twrDef}
                          />
                        }
                      />
                      <AreaTrend
                        mode="line"
                        moneyAxis={false}
                        referenceY={100}
                        data={perfRes.data?.points ?? []}
                        series={[
                          { key: 'portfolio', label: 'Carteira' },
                          { key: 'cdi', label: 'CDI', dashed: true },
                          { key: 'ipca', label: 'IPCA', dashed: true },
                        ]}
                        onScrub={setScrubPerf}
                      />
                    </Card>
                  </GridItem>
                </>
              ) : (
                <GridItem md={12}>
                  <Card variant="tonal">
                    <Text variant="bodyMedium" color="muted">
                      Os gráficos de evolução e rentabilidade começam a desenhar a partir do segundo dia de
                      sincronização.
                    </Text>
                  </Card>
                </GridItem>
              )}

              <GridItem md={12}>
                <Card variant="elevated">
                  <SectionHeader title="Alocação" />
                  <Tabs
                    value={allocTab}
                    onChange={setAllocTab}
                    layoutId="alloc-tabs"
                    items={[
                      { value: 'class', label: 'Por classe' },
                      { value: 'institution', label: 'Por instituição' },
                      { value: 'issuer', label: 'Por emissor' },
                    ]}
                  />
                  <div style={{ marginTop: 14 }}>
                    {allocTab === 'class' ? (
                      <TreemapChart items={allocItems} />
                    ) : (
                      <HorizontalBars items={allocItems} />
                    )}
                  </div>
                </Card>
              </GridItem>

              <GridItem md={d.maturities.length > 0 ? 7 : 12}>
                <Card variant="elevated">
                  <SectionHeader title="Posições" subtitle="Caixinhas e CDBs idênticos aparecem agrupados" />
                  <List segmented>
                    {d.positions.map((pos) => (
                      <ListItem
                        key={pos.positionId}
                        title={
                          <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span>{pos.name}</span>
                            {pos.count > 1 && <span className="fin-tag">{pos.count} aplicações</span>}
                            {pos.manual && <span className="fin-tag fin-tag--note">Lançado à mão</span>}
                            {pos.stale && <span className="fin-tag fin-tag--warn">Desatualizado</span>}
                          </span>
                        }
                        subtitle={`${pos.institution} · ${pos.assetClass}${pos.rateLabel ? ` · ${pos.rateLabel}` : ''}`}
                        trailing={
                          <div style={{ textAlign: 'right' }}>
                            <div>
                              <strong>
                                <Money cents={pos.balanceCents} />
                              </strong>
                            </div>
                            {pos.manual && pos.currency !== 'BRL' && pos.originalBalanceCents !== null && (
                              <div className="md-text--labelSmall md-text-color--muted">
                                <Money cents={pos.originalBalanceCents} currency={pos.currency} />
                              </div>
                            )}
                          </div>
                        }
                        onClick={() => setSelectedPos(pos)}
                      />
                    ))}
                  </List>
                </Card>
              </GridItem>

              {d.maturities.length > 0 && (
                <GridItem md={5}>
                  <Card variant="elevated" style={{ height: '100%' }}>
                    <SectionHeader
                      title="Linha do tempo de vencimentos"
                      subtitle="Renda fixa (exclui Caixinhas)"
                    />
                    <TimelineChart
                      items={d.maturities.map((m) => ({
                        id: m.investmentId,
                        name: m.name,
                        dueDate: m.dueDate,
                        daysToMaturity: m.daysToMaturity,
                        balanceCents: m.balanceCents,
                      }))}
                    />
                  </Card>
                </GridItem>
              )}
            </Grid>
          );
        }}
      </AsyncContent>

      <DetailSheet
        open={Boolean(selectedPos)}
        onClose={() => setSelectedPos(null)}
        title={selectedPos?.name ?? 'Posição'}
        subtitle={selectedPos ? `${selectedPos.institution} · ${selectedPos.assetClass}` : undefined}
      >
        {selectedPos && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Text variant="displayMedium" emphasized>
              <Money cents={selectedPos.balanceCents} />
            </Text>
            {selectedPos.manual && selectedPos.currency !== 'BRL' && selectedPos.fxRate && (
              <Text variant="bodySmall" color="muted">
                Valor original:{' '}
                <Money cents={selectedPos.originalBalanceCents ?? 0} currency={selectedPos.currency} /> · PTAX{' '}
                {selectedPos.fxRate.toFixed(4).replace('.', ',')}
              </Text>
            )}
            {selectedPos.members.length > 1 && (
              <List segmented>
                {selectedPos.members.map((m) => (
                  <ListItem
                    key={m.investmentId}
                    title={m.name}
                    subtitle={m.dueDate ? `Vence ${formatDate(m.dueDate, true)}` : 'Liquidez diária'}
                    trailing={<Money cents={m.balanceCents} />}
                  />
                ))}
              </List>
            )}
            {selectedPos.manual && (
              <Button variant="danger" icon="delete" onClick={() => void removeManual(selectedPos)}>
                Excluir posição manual
              </Button>
            )}
          </div>
        )}
      </DetailSheet>

      <Dialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Adicionar investimento manual"
        actions={
          <>
            <Button variant="text" onClick={() => setFormOpen(false)}>
              Cancelar
            </Button>
            <Button variant="filled" loading={saving} onClick={() => void submitManual()}>
              Salvar
            </Button>
          </>
        }
      >
        <SegmentedButtons
          ariaLabel="Tipo de investimento"
          value={mKind}
          onChange={setMKind}
          options={[
            { value: 'asset', label: 'Por ticker (auto)' },
            { value: 'value', label: 'Por valor' },
          ]}
        />
        {mKind === 'asset' ? (
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
            <div style={{ flex: 1 }}>
              <TextField
                label="Ticker (ex.: VOO, AAPL, IVVB11.SA, BTC-USD)"
                value={mTicker}
                onChange={(e) => setMTicker(e.target.value)}
              />
            </div>
            <Button variant="tonal" onClick={() => void handleLookup()}>
              Buscar
            </Button>
          </div>
        ) : null}
        <TextField
          label="Nome"
          value={mName}
          onChange={(e) => setMName(e.target.value)}
          placeholder="Ex.: Caixa em dólar"
        />
        <TextField
          label="Instituição"
          value={mInstitution}
          onChange={(e) => setMInstitution(e.target.value)}
        />
        <div
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10 }}
        >
          <Select
            label="Classe"
            value={mClass}
            onChange={(e) => setMClass(e.target.value as AssetClass)}
            options={ASSET_CLASSES.map((c) => ({ value: c, label: c }))}
          />
          <Select
            label="Moeda"
            value={mCurrency}
            onChange={(e) => setMCurrency(e.target.value as CurrencyCode)}
            options={[
              { value: 'USD', label: 'USD' },
              { value: 'BRL', label: 'BRL' },
              { value: 'EUR', label: 'EUR' },
            ]}
          />
        </div>
        {mKind === 'asset' ? (
          <TextField
            label="Quantidade de cotas"
            value={mQty}
            onChange={(e) => setMQty(e.target.value)}
            placeholder="Ex.: 4"
          />
        ) : (
          <TextField
            label={`Valor na moeda (${mCurrency})`}
            value={mValue}
            onChange={(e) => setMValue(e.target.value)}
            placeholder="Ex.: 1250,00"
          />
        )}
      </Dialog>
    </Page>
  );
}
