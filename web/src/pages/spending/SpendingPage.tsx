import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import type {
  CashflowResponse,
  MonthlySpendingResponse,
  RecurringResponse,
  SpendingResponse,
  TransactionDto,
  TransactionListResponse,
} from '../../../../shared/types.ts';
import { useApi } from '../../api/useApi.ts';
import { ChartReadout, DonutChart, type StackedBarPoint, StackedBars } from '../../design/charts/index.ts';
import {
  Breadcrumb,
  Button,
  Card,
  DetailSheet,
  List,
  ListItem,
  SegmentedButtons,
  Text,
} from '../../design/components/index.ts';
import {
  CategoryIcon,
  Delta,
  InfoHint,
  Money,
  SectionHeader,
  TransactionRow,
} from '../../design/finance/index.ts';
import { formatDate, formatMonth } from '../../design/format.ts';
import { AsyncContent, Grid, GridItem, Page } from '../../design/page/Page.tsx';
import { links } from '../../links.ts';
import { useBasis } from '../../state/basis.ts';
import { useMeta } from '../../state/meta.tsx';
import { useMonth } from '../../state/month.tsx';
import { TEXTS } from '../../texts.ts';
import { TransactionDetail } from '../transactions/TransactionDetail.tsx';

export default function SpendingPage() {
  const { month, setMonth } = useMonth();
  const [basis, setBasis] = useBasis();
  const { meta, version } = useMeta();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();

  const selectedCatParam = params.get('categoryId');
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [showOutside, setShowOutside] = useState(false);
  const [scrub, setScrub] = useState<StackedBarPoint | null>(null);
  const [selectedTx, setSelectedTx] = useState<TransactionDto | null>(null);

  const sp = useApi<SpendingResponse>(`/api/spending?month=${month}&basis=${basis}`, version);
  const mo = useApi<MonthlySpendingResponse>(
    `/api/spending/monthly?end=${month}&months=12&basis=${basis}`,
    version,
  );
  const cf = useApi<CashflowResponse>(`/api/spending/cashflow?month=${month}&basis=${basis}`, version);
  const rec = useApi<RecurringResponse>('/api/spending/recurring', version);

  const drillUrl = selectedCatParam
    ? `/api/transactions?${new URLSearchParams({
        ...(basis === 'purchase' ? { from: `${month}-01`, to: `${month}-31` } : { month }),
        categoryId: selectedCatParam.replace(/:own$/, ''),
        ...(selectedCatParam.endsWith(':own') ? { categoryExact: '1' } : {}),
        type: 'expense',
        pageSize: '200',
      }).toString()}`
    : null;
  const drillTxs = useApi<TransactionListResponse>(drillUrl, version);

  const setDrillCat = (catId: string | null) => {
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (catId) p.set('categoryId', catId);
        else p.delete('categoryId');
        return p;
      },
      { replace: true },
    );
  };

  return (
    <Page
      title="Gastos"
      subtitle={`${formatMonth(month)} · ${basis === 'bill' ? 'Por fatura' : 'Por data da compra'}${
        basis === 'bill' && (meta?.monthCutoffDay ?? 1) > 1 ? ` · Virada dia ${meta?.monthCutoffDay}` : ''
      }`}
      actions={
        <SegmentedButtons
          ariaLabel="Critério do mês"
          value={basis}
          onChange={setBasis}
          options={[
            { value: 'bill', label: 'Por fatura' },
            { value: 'purchase', label: 'Por compra' },
          ]}
        />
      }
    >
      <AsyncContent data={sp.data} loading={sp.loading} error={sp.error} onRetry={sp.reload}>
        {(d) => {
          const activeParent = selectedCatParam
            ? d.categories.find((c) => c.categoryId === `${selectedCatParam.slice(0, 2)}000000`)
            : null;
          const showingSub = Boolean(activeParent && selectedCatParam === activeParent.categoryId);
          const slices =
            showingSub && activeParent
              ? activeParent.subcategories.map((s) => ({
                  id: s.isOwn ? `${s.categoryId}:own` : s.categoryId,
                  name: s.name,
                  color: s.color,
                  valueCents: Math.max(0, s.amountCents),
                }))
              : d.categories.map((c) => ({
                  id: c.categoryId,
                  name: c.name,
                  color: c.color,
                  valueCents: c.amountCents,
                }));

          return (
            <Grid>
              <GridItem md={12}>
                <Card variant="elevated">
                  <SectionHeader
                    title="Por categoria"
                    subtitle={
                      <Breadcrumb
                        items={[
                          {
                            label: 'Todas as categorias',
                            onClick: selectedCatParam ? () => setDrillCat(null) : undefined,
                          },
                          ...(activeParent
                            ? [
                                {
                                  label: activeParent.name,
                                  onClick:
                                    selectedCatParam !== activeParent.categoryId
                                      ? () => setDrillCat(activeParent.categoryId)
                                      : undefined,
                                },
                              ]
                            : []),
                          ...(selectedCatParam && activeParent && selectedCatParam !== activeParent.categoryId
                            ? [
                                {
                                  label:
                                    activeParent.subcategories.find(
                                      (s) =>
                                        (s.isOwn ? `${s.categoryId}:own` : s.categoryId) === selectedCatParam,
                                    )?.name ?? 'Recorte',
                                },
                              ]
                            : []),
                        ]}
                      />
                    }
                    action={<InfoHint label="Regra" title="Definição de gasto" body={TEXTS.spendingDef} />}
                  />

                  <Grid>
                    <GridItem md={5}>
                      <DonutChart
                        slices={slices}
                        totalCents={showingSub && activeParent ? activeParent.amountCents : d.totalCents}
                        activeId={hoverId}
                        onHover={setHoverId}
                        onSelect={(id) => setDrillCat(id)}
                      />
                    </GridItem>
                    <GridItem md={7}>
                      {!selectedCatParam && (
                        <List segmented>
                          {d.categories.map((c) => (
                            <ListItem
                              key={c.categoryId}
                              active={hoverId === c.categoryId}
                              onMouseEnter={() => setHoverId(c.categoryId)}
                              onMouseLeave={() => setHoverId(null)}
                              leading={<CategoryIcon color={c.color} icon={c.icon} size={34} />}
                              title={c.name}
                              subtitle={`${c.count} lançamento(s) · ${Math.round(c.share * 100)}%`}
                              trailing={
                                <strong>
                                  <Money cents={c.amountCents} />
                                </strong>
                              }
                              onClick={() => setDrillCat(c.categoryId)}
                            />
                          ))}
                        </List>
                      )}

                      {showingSub && activeParent && (
                        <List segmented>
                          {activeParent.subcategories.map((s) => {
                            const key = s.isOwn ? `${s.categoryId}:own` : s.categoryId;
                            return (
                              <ListItem
                                key={key}
                                active={hoverId === key}
                                onMouseEnter={() => setHoverId(key)}
                                onMouseLeave={() => setHoverId(null)}
                                leading={<CategoryIcon color={s.color} icon={s.icon} size={34} />}
                                title={s.name}
                                subtitle={`${s.count} lançamento(s)`}
                                trailing={
                                  <strong>
                                    <Money cents={s.amountCents} />
                                  </strong>
                                }
                                onClick={() => setDrillCat(key)}
                              />
                            );
                          })}
                        </List>
                      )}

                      {selectedCatParam && !showingSub && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {(drillTxs.data?.items ?? []).map((tx) => (
                            <TransactionRow key={tx.localKey} tx={tx} onClick={() => setSelectedTx(tx)} />
                          ))}
                        </div>
                      )}

                      {d.outside.length > 0 && (
                        <div style={{ marginTop: 14 }}>
                          <Button variant="text" size="sm" onClick={() => setShowOutside((v) => !v)}>
                            {showOutside ? 'Ocultar' : 'Mostrar'} fora dos gastos ({d.outside.length})
                          </Button>
                          {showOutside && (
                            <List segmented>
                              {d.outside.map((o) => (
                                <ListItem
                                  key={o.categoryId}
                                  leading={<CategoryIcon color={o.color} icon={o.icon} size={30} />}
                                  title={o.name}
                                  subtitle="Movimentação ou saldo líquido ≤ 0"
                                  trailing={<Money cents={o.amountCents} tone="muted" />}
                                />
                              ))}
                            </List>
                          )}
                        </div>
                      )}
                    </GridItem>
                  </Grid>
                </Card>
              </GridItem>

              <GridItem md={12}>
                <Card variant="elevated">
                  <SectionHeader
                    title="Evolução de 12 meses"
                    subtitle={
                      <ChartReadout
                        title={scrub ? formatMonth(scrub.key, 'long') : formatMonth(month, 'long')}
                        cents={scrub ? scrub.totalCents : d.totalCents}
                      />
                    }
                  />
                  <StackedBars
                    points={(mo.data?.series ?? []).map((p) => ({
                      key: p.month,
                      totalCents: p.totalCents,
                      bySeries: p.byCategory,
                    }))}
                    series={(mo.data?.categories ?? []).map((c) => ({ id: c.id, color: c.color }))}
                    selectedKey={month}
                    onScrub={setScrub}
                    onSelect={(m) => setMonth(m)}
                  />
                </Card>
              </GridItem>

              {cf.data && (
                <GridItem md={6}>
                  <Card variant="elevated" style={{ height: '100%' }}>
                    <SectionHeader title="Entradas e saídas" subtitle="Fluxo de caixa do mês" />
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
                        gap: 10,
                      }}
                    >
                      <div>
                        <Text variant="labelSmall" color="muted">
                          Entrou
                        </Text>
                        <Text variant="titleLarge" emphasized>
                          <Money cents={cf.data.incomeCents} tone="positive" />
                        </Text>
                      </div>
                      <div>
                        <Text variant="labelSmall" color="muted">
                          Saiu
                        </Text>
                        <Text variant="titleLarge" emphasized>
                          <Money cents={cf.data.expenseCents} />
                        </Text>
                      </div>
                      <div>
                        <Text variant="labelSmall" color="muted">
                          Saldo
                        </Text>
                        <Text variant="titleLarge" emphasized>
                          <Money
                            cents={cf.data.netCents}
                            signed
                            tone={cf.data.netCents >= 0 ? 'positive' : 'negative'}
                          />
                        </Text>
                      </div>
                    </div>
                    <Text variant="bodySmall" color="muted" style={{ marginTop: 12 }}>
                      Fora dos totais: <Money cents={cf.data.movementsInCents} /> entraram e{' '}
                      <Money cents={cf.data.movementsOutCents} /> saíram em movimentações (transferências
                      próprias, aplicações e pagamentos de fatura).
                    </Text>
                  </Card>
                </GridItem>
              )}

              <GridItem md={6}>
                <Card id="recorrencias" variant="elevated" style={{ height: '100%' }}>
                  <SectionHeader
                    title="Recorrências e assinaturas"
                    subtitle={
                      rec.data ? (
                        <>
                          Total mensal estimado: <Money cents={rec.data.monthlyTotalCents} />
                        </>
                      ) : undefined
                    }
                  />
                  <List segmented>
                    {(rec.data?.items ?? []).map((r) => (
                      <ListItem
                        key={r.key}
                        leading={<CategoryIcon color={r.categoryColor} icon={r.categoryIcon} size={32} />}
                        title={
                          <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span>{r.description}</span>
                            {r.status === 'new' && <span className="fin-tag fin-tag--note">Nova</span>}
                            {r.status === 'increased' && r.changePct && (
                              <Delta value={r.changePct} kind="pct" goodWhen="down" />
                            )}
                          </span>
                        }
                        subtitle={`Próx.: ${formatDate(r.nextExpectedDate)}${r.overdue ? ' (atrasada)' : ''}`}
                        trailing={
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <strong>
                              <Money cents={r.lastCents} />
                            </strong>
                            <Button
                              variant="text"
                              size="xs"
                              onClick={() =>
                                navigate(
                                  links.payments({
                                    amountCents: r.lastCents,
                                    description: r.description,
                                    recipientName: r.description,
                                  }),
                                )
                              }
                            >
                              Pagar
                            </Button>
                          </div>
                        }
                      />
                    ))}
                  </List>
                </Card>
              </GridItem>
            </Grid>
          );
        }}
      </AsyncContent>

      <DetailSheet
        open={Boolean(selectedTx)}
        onClose={() => setSelectedTx(null)}
        title={selectedTx?.description ?? 'Transação'}
      >
        {selectedTx && <TransactionDetail tx={selectedTx} onDone={() => setSelectedTx(null)} />}
      </DetailSheet>
    </Page>
  );
}
