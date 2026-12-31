import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { MonthlySpendingResponse, OverviewResponse } from '../../../../shared/types.ts';
import { useApi } from '../../api/useApi.ts';
import {
  ChartReadout,
  HorizontalBars,
  Sparkline,
  type StackedBarPoint,
  StackedBars,
} from '../../design/charts/index.ts';
import {
  Button,
  Card,
  LinearProgress,
  List,
  ListItem,
  PullToRefresh,
  SegmentedButtons,
  Text,
} from '../../design/components/index.ts';
import {
  CategoryIcon,
  Delta,
  InfoHint,
  Money,
  RichText,
  SectionHeader,
  StatCard,
  SyncStatus,
} from '../../design/finance/index.ts';
import { formatDate, formatMonth, formatRelativeSync } from '../../design/format.ts';
import { AsyncContent, Grid, GridItem, Page } from '../../design/page/Page.tsx';
import { links } from '../../links.ts';
import { useBasis } from '../../state/basis.ts';
import { useMeta } from '../../state/meta.tsx';
import { useMonth } from '../../state/month.tsx';
import { useSyncAction } from '../../state/syncAction.ts';
import { TEXTS } from '../../texts.ts';

export default function OverviewPage() {
  const { month, setMonth } = useMonth();
  const [basis, setBasis] = useBasis();
  const { version, meta } = useMeta();
  const { triggerSync } = useSyncAction();
  const navigate = useNavigate();
  const [scrub, setScrub] = useState<StackedBarPoint | null>(null);

  const ov = useApi<OverviewResponse>(`/api/overview?month=${month}&basis=${basis}`, version);
  const m6 = useApi<MonthlySpendingResponse>(
    `/api/spending/monthly?end=${month}&months=7&basis=${basis}`,
    version,
  );

  const isCurrent = meta ? month === meta.currentMonth : true;

  return (
    <PullToRefresh onRefresh={triggerSync}>
      <Page
        title="Visão geral"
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
        <AsyncContent data={ov.data} loading={ov.loading} error={ov.error} onRetry={ov.reload}>
          {(d) => {
            const cmpBase = d.spending.isCurrentMonth ? d.spending.forecastCents : d.spending.monthCents;
            const diffPct =
              d.spending.previousMonthCents > 0
                ? ((cmpBase - d.spending.previousMonthCents) / d.spending.previousMonthCents) * 100
                : 0;
            const barPoints: StackedBarPoint[] = (m6.data?.series ?? []).map((p) => ({
              key: p.month,
              totalCents: p.totalCents,
              bySeries: p.byCategory,
            }));

            return (
              <Grid>
                <GridItem md={6}>
                  <StatCard
                    variant="primary"
                    label={isCurrent ? 'Patrimônio líquido' : 'Patrimônio hoje'}
                    hero={<Money cents={d.netWorth.totalCents} />}
                    delta={
                      <Delta
                        value={d.netWorth.changeInMonthCents}
                        kind="money"
                        goodWhen="up"
                        label="no mês"
                      />
                    }
                    subtitle={
                      <span style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                        <span>
                          Contas: <Money cents={d.netWorth.accountsCents} />
                        </span>
                        <span>
                          Invest.: <Money cents={d.netWorth.investmentsCents} />
                        </span>
                        <span>
                          Cartões: <Money cents={-d.netWorth.cardDebtCents} />
                        </span>
                      </span>
                    }
                    footer={
                      <Sparkline
                        values={d.netWorth.series.map((p) => p.totalCents)}
                        color="currentColor"
                        height={54}
                      />
                    }
                  />
                </GridItem>

                <GridItem md={6}>
                  <Card
                    variant="elevated"
                    style={{ height: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <Text variant="labelLarge" color="muted">
                        Gasto do mês
                      </Text>
                      <InfoHint
                        label="Como calculamos"
                        title="Gasto do mês"
                        body={`${TEXTS.spendingDef} ${basis === 'bill' ? TEXTS.basisBill : TEXTS.basisPurchase}`}
                      />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
                      <Text variant="displayMedium" emphasized tabular>
                        <Money cents={d.spending.monthCents} />
                      </Text>
                      {d.spending.previousMonthCents > 0 && (
                        <Delta
                          value={diffPct}
                          kind="pct"
                          goodWhen="down"
                          label={d.spending.isCurrentMonth ? 'previsão vs. ant.' : 'vs. ant.'}
                        />
                      )}
                    </div>
                    {d.spending.isCurrentMonth && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                          <span className="md-text-color--muted">Previsão de fechamento</span>
                          <strong>
                            <Money cents={d.spending.forecastCents} />
                          </strong>
                        </div>
                        <LinearProgress
                          value={d.spending.monthCents}
                          max={Math.max(1, d.spending.forecastCents)}
                          wavy
                        />
                      </div>
                    )}
                    <HorizontalBars
                      items={[
                        {
                          name: d.spending.isCurrentMonth ? 'Até agora' : 'Este mês',
                          amountCents: d.spending.monthCents,
                        },
                        ...(d.spending.isCurrentMonth
                          ? [{ name: 'Previsão', amountCents: d.spending.forecastCents }]
                          : []),
                        { name: 'Mês anterior', amountCents: d.spending.previousMonthCents },
                        { name: 'Média 6m', amountCents: d.spending.average6mCents },
                      ]}
                    />
                  </Card>
                </GridItem>

                <GridItem md={7}>
                  <Card variant="elevated">
                    <SectionHeader
                      title="Gastos nos últimos 6 meses"
                      subtitle={
                        <ChartReadout
                          title={scrub ? formatMonth(scrub.key, 'long') : `Média dos 6 anteriores`}
                          cents={scrub ? scrub.totalCents : d.spending.average6mCents}
                        />
                      }
                      action={
                        <Button variant="text" size="sm" to={links.spending({ month, basis })}>
                          Ver gastos
                        </Button>
                      }
                    />
                    <StackedBars
                      points={barPoints}
                      series={(m6.data?.categories ?? []).map((c) => ({ id: c.id, color: c.color }))}
                      selectedKey={month}
                      averageCents={d.spending.average6mCents}
                      onScrub={setScrub}
                      onSelect={(m) => {
                        setMonth(m);
                        navigate(links.spending({ month: m, basis }));
                      }}
                    />
                  </Card>
                </GridItem>

                <GridItem md={5}>
                  <Card variant="elevated" style={{ height: '100%' }}>
                    <SectionHeader
                      title="Onde o dinheiro foi"
                      action={
                        <Button variant="text" size="sm" to={links.spending({ month, basis })}>
                          Abrir
                        </Button>
                      }
                    />
                    <List segmented>
                      {d.topCategories.map((c) => (
                        <ListItem
                          key={c.categoryId}
                          leading={<CategoryIcon color={c.color} icon={c.icon} size={34} />}
                          title={c.name}
                          subtitle={`${Math.round(c.share * 100)}% do mês`}
                          trailing={
                            <strong>
                              <Money cents={c.amountCents} />
                            </strong>
                          }
                          onClick={() => navigate(links.spending({ categoryId: c.categoryId, month, basis }))}
                        />
                      ))}
                    </List>
                  </Card>
                </GridItem>

                <GridItem md={4}>
                  <Card variant="elevated" style={{ height: '100%' }}>
                    <SectionHeader
                      title="Próximas faturas"
                      action={
                        <Button variant="text" size="sm" to={links.cards()}>
                          Cartões
                        </Button>
                      }
                    />
                    <List segmented>
                      {d.nextBills.map((b) => (
                        <ListItem
                          key={b.accountId}
                          title={b.accountName}
                          subtitle={
                            <span>
                              Vence {formatDate(b.dueDate)}
                              {b.dueSoon ? ' · vence em breve' : ''}
                              {b.datesEstimated ? ' (est.)' : ''}
                            </span>
                          }
                          trailing={
                            <strong>
                              <Money cents={b.amountCents} />
                            </strong>
                          }
                          onClick={() => navigate(links.cards({ accountId: b.accountId }))}
                        />
                      ))}
                    </List>
                  </Card>
                </GridItem>

                <GridItem md={4}>
                  <Card variant="elevated" style={{ height: '100%' }}>
                    <SectionHeader
                      title="Para você olhar"
                      action={
                        <Button variant="text" size="sm" to={links.insights()}>
                          Ver todas
                        </Button>
                      }
                    />
                    {d.insights.length === 0 ? (
                      <Text variant="bodySmall" color="muted">
                        Nenhum alerta ativo no momento.
                      </Text>
                    ) : (
                      <List segmented>
                        {d.insights.map((ins) => (
                          <ListItem
                            key={ins.id}
                            title={<RichText parts={ins.titleParts} />}
                            subtitle={<RichText parts={ins.bodyParts} />}
                            onClick={() => navigate(ins.link ?? links.insights())}
                          />
                        ))}
                      </List>
                    )}
                  </Card>
                </GridItem>

                <GridItem md={4}>
                  <Card variant="elevated" style={{ height: '100%' }}>
                    <SectionHeader
                      title="Contas"
                      action={
                        <Button variant="text" size="sm" to={links.connections()}>
                          Ajustes
                        </Button>
                      }
                    />
                    <List segmented>
                      {d.sync.map((s) => (
                        <ListItem
                          key={s.accountId}
                          title={s.displayName}
                          subtitle={formatRelativeSync(s.lastSyncAt)}
                          trailing={<SyncStatus state={s.state} compact />}
                          onClick={() => navigate(links.connections())}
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
    </PullToRefresh>
  );
}
