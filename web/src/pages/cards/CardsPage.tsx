import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { CardBillDto, CardsResponse, CommitmentsResponse } from '../../../../shared/types.ts';
import { useApi } from '../../api/useApi.ts';
import { StackedBars } from '../../design/charts/index.ts';
import {
  Button,
  Card,
  Chip,
  ChipSet,
  LinearProgress,
  List,
  ListItem,
  Text,
} from '../../design/components/index.ts';
import { Money, SectionHeader } from '../../design/finance/index.ts';
import { formatDate, formatMonth } from '../../design/format.ts';
import { AsyncContent, Grid, GridItem, Page } from '../../design/page/Page.tsx';
import { links } from '../../links.ts';
import { useMeta } from '../../state/meta.tsx';

export default function CardsPage() {
  const { version } = useMeta();
  const navigate = useNavigate();
  const cardsRes = useApi<CardsResponse>('/api/cards', version);
  const commRes = useApi<CommitmentsResponse>('/api/cards/commitments?months=12', version);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [selectedBill, setSelectedBill] = useState<CardBillDto | null>(null);

  return (
    <Page
      title="Cartões"
      subtitle="Fatura aberta estimada, histórico pela soma das compras e parcelas futuras"
    >
      <AsyncContent
        data={cardsRes.data}
        loading={cardsRes.loading}
        error={cardsRes.error}
        onRetry={cardsRes.reload}
        isEmpty={(d) => d.cards.length === 0}
        empty={{ icon: 'credit_card_off', title: 'Nenhum cartão conectado' }}
      >
        {(d) => {
          const card = d.cards.find((c) => c.accountId === selectedCardId) ?? d.cards[0];
          const billBars = [...card.previousBills].reverse().map((b) => ({
            key: b.month,
            totalCents: b.purchasesCents,
            bySeries: { fat: b.purchasesCents },
          }));

          return (
            <Grid>
              {d.cards.length > 1 && (
                <GridItem md={12}>
                  <ChipSet>
                    {d.cards.map((c) => (
                      <Chip
                        key={c.accountId}
                        label={c.displayName}
                        icon="credit_card"
                        selected={c.accountId === card.accountId}
                        onClick={() => {
                          setSelectedCardId(c.accountId);
                          setSelectedBill(null);
                        }}
                      />
                    ))}
                  </ChipSet>
                </GridItem>
              )}

              <GridItem md={6}>
                <Card variant="primary" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <Text variant="labelLarge" color="inherit">
                    Fatura atual ({formatMonth(card.currentBill.month)}){' '}
                    {card.currentBill.datesEstimated ? '· est.' : ''}
                  </Text>
                  <Text variant="displayMedium" emphasized color="inherit">
                    <Money cents={card.currentBill.purchasesCents} />
                  </Text>
                  <Text variant="bodySmall" color="inherit">
                    Fecha em {formatDate(card.currentBill.closingDate)} · vence em{' '}
                    {formatDate(card.currentBill.dueDate)} · {card.currentBill.txCount} compras
                  </Text>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                      <span>Limite usado</span>
                      <span>
                        <Money cents={card.usedCents} /> de <Money cents={card.creditLimitCents} />
                      </span>
                    </div>
                    <LinearProgress
                      value={card.usedCents}
                      max={Math.max(1, card.creditLimitCents)}
                      tone="positive"
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <Button
                      variant="elevated"
                      size="sm"
                      icon="qr_code_2"
                      onClick={() =>
                        navigate(
                          links.payments({
                            kind: 'bill',
                            amountCents: card.currentBill.purchasesCents,
                            description: `Fatura ${card.displayName}`,
                            recipientName: card.institution,
                          }),
                        )
                      }
                    >
                      Pagar fatura
                    </Button>
                    <Button
                      variant="outlined"
                      size="sm"
                      to={links.transactions({ accountId: card.accountId, month: card.currentBill.month })}
                    >
                      Ver compras
                    </Button>
                  </div>
                </Card>
              </GridItem>

              <GridItem md={6}>
                <Card variant="elevated" style={{ height: '100%' }}>
                  <SectionHeader
                    title="Histórico de faturas"
                    subtitle="Soma real das compras de cada ciclo"
                  />
                  <StackedBars
                    points={billBars}
                    series={[{ id: 'fat', color: '#4F46E5' }]}
                    onSelect={(m) => {
                      const hit = card.previousBills.find((b) => b.month === m) ?? null;
                      setSelectedBill(hit);
                    }}
                  />
                  {!card.billCheckAvailable && (
                    <Text variant="bodySmall" color="muted" style={{ marginTop: 8 }}>
                      Nota: o banco enviou totais divergentes na maioria das faturas via Open Finance; usamos
                      a soma das compras.
                    </Text>
                  )}
                </Card>
              </GridItem>

              {selectedBill && (
                <GridItem md={12}>
                  <Card variant="tonal">
                    <SectionHeader
                      title={`Fatura ${formatMonth(selectedBill.month)}`}
                      subtitle={`Compras: ${selectedBill.txCount} · vencimento ${formatDate(selectedBill.dueDate, true)}`}
                      action={
                        selectedBill.billId ? (
                          <Button
                            variant="tonal"
                            size="sm"
                            to={links.transactions({ billId: selectedBill.billId })}
                          >
                            Abrir lançamentos
                          </Button>
                        ) : null
                      }
                    />
                    <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
                      <div>
                        <Text variant="labelSmall" color="muted">
                          Soma das compras
                        </Text>
                        <Text variant="titleLarge" emphasized>
                          <Money cents={selectedBill.purchasesCents} />
                        </Text>
                      </div>
                      {selectedBill.totalCents !== null && (
                        <div>
                          <Text variant="labelSmall" color="muted">
                            Total informado pelo banco
                          </Text>
                          <Text variant="titleLarge">
                            <Money cents={selectedBill.totalCents} />
                          </Text>
                        </div>
                      )}
                    </div>
                  </Card>
                </GridItem>
              )}

              <GridItem md={12}>
                <Card variant="elevated">
                  <SectionHeader
                    title="Compromisso futuro (Parcelas)"
                    subtitle="Próximos 12 meses · lançadas + projetadas"
                  />
                  <StackedBars
                    points={(commRes.data?.months ?? []).map((m) => ({
                      key: m.month,
                      totalCents: m.totalCents,
                      bySeries: { posted: m.postedCents, projected: m.projectedCents },
                    }))}
                    series={[
                      { id: 'posted', color: '#4F46E5' },
                      { id: 'projected', color: '#039BE5' },
                    ]}
                  />
                  <List segmented>
                    {(commRes.data?.months ?? [])
                      .filter((m) => m.totalCents > 0)
                      .slice(0, 6)
                      .map((m) => (
                        <ListItem
                          key={m.month}
                          title={formatMonth(m.month)}
                          subtitle={`${m.items.length} parcela(s)`}
                          trailing={
                            <strong>
                              <Money cents={m.totalCents} />
                            </strong>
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
    </Page>
  );
}
