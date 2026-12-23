import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { AccountsResponse, TransactionDto, TransactionListResponse } from '../../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { useApi } from '../../api/useApi.ts';
import {
  Button,
  DetailSheet,
  MenuChip,
  PullToRefresh,
  SearchBar,
  Tabs,
  Text,
} from '../../design/components/index.ts';
import { Money, TransactionRow } from '../../design/finance/index.ts';
import { formatDateHeading } from '../../design/format.ts';
import { useDebouncedValue } from '../../design/hooks.ts';
import { AsyncContent, Page } from '../../design/page/Page.tsx';
import { useSnackbar } from '../../design/providers/SnackbarProvider.tsx';
import { useSharedTransition } from '../../design/sharedTransition.ts';
import { useMeta } from '../../state/meta.tsx';
import { useMonth } from '../../state/month.tsx';
import { useSyncAction } from '../../state/syncAction.ts';
import { buildTxQueryParams } from './filters.ts';
import { TransactionDetail } from './TransactionDetail.tsx';

export default function TransactionsPage() {
  const { month } = useMonth();
  const { meta, categories, version, bumpVersion } = useMeta();
  const { triggerSync } = useSyncAction();
  const snack = useSnackbar();
  const [params, setParams] = useSearchParams();
  const { activeKey, runTransition } = useSharedTransition();
  const searchRef = useRef<HTMLInputElement>(null);

  const review = params.get('review') === '1';
  const period = params.get('period') || 'month';
  const accountId = params.get('accountId') || 'all';
  const categoryId = params.get('categoryId') || 'all';
  const type = params.get('type') || 'all';
  const [qInput, setQInput] = useState(params.get('q') || '');
  const q = useDebouncedValue(qInput, 180);
  const [selectedTx, setSelectedTx] = useState<TransactionDto | null>(null);

  const accounts = useApi<AccountsResponse>('/api/accounts', version);
  const queryParams = buildTxQueryParams({ month, period, accountId, categoryId, type, q, review });
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(queryParams)) {
    if (v !== undefined && v !== '') qs.set(k, v === true ? '1' : String(v));
  }
  const list = useApi<TransactionListResponse>(`/api/transactions?${qs.toString()}`, version);

  const setParam = (k: string, v: string | null) => {
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (!v || v === 'all') p.delete(k);
        else p.set(k, v);
        return p;
      },
      { replace: true },
    );
  };

  const confirmAll = async () => {
    const res = await api.confirmReviewed({ query: { ...queryParams, review: true } });
    bumpVersion();
    snack.showUndo(`${res.confirmedCount} transação(ões) confirmada(s).`, async () => {
      await api.undoConfirmReviewed(res.previous);
      bumpVersion();
    });
  };

  const confirmOne = async (tx: TransactionDto) => {
    const res = await api.confirmReviewed({ keys: [tx.localKey] });
    bumpVersion();
    snack.showUndo('Categoria confirmada.', async () => {
      await api.undoConfirmReviewed(res.previous);
      bumpVersion();
    });
  };

  const grouped = useMemo(() => {
    const map = new Map<string, TransactionDto[]>();
    for (const tx of list.data?.items ?? []) {
      const arr = map.get(tx.date) ?? [];
      arr.push(tx);
      map.set(tx.date, arr);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [list.data]);

  return (
    <PullToRefresh onRefresh={triggerSync}>
      <Page
        title="Transações"
        subtitle={list.data ? `${list.data.total} encontradas · pressione / para buscar` : undefined}
        actions={
          <a
            className="md-btn md-btn--outlined md-btn--sm md-state-layer"
            href={api.exportCsvUrl(queryParams)}
            download="transacoes.csv"
          >
            Exportar CSV
          </a>
        }
      >
        <Tabs
          value={review ? 'review' : 'all'}
          onChange={(v) => setParam('review', v === 'review' ? '1' : null)}
          items={[
            { value: 'all', label: 'Todas' },
            {
              value: 'review',
              label: 'Para revisar',
              badge: list.data?.reviewCount ?? meta?.reviewCount ?? 0,
            },
          ]}
        />

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <SearchBar
            inputRef={searchRef}
            value={qInput}
            onChange={(val) => {
              setQInput(val);
              setParam('q', val || null);
            }}
            placeholder="Buscar texto, nota ou valor (ex.: 187,40)"
          />
          <MenuChip
            label="Período"
            icon="calendar_month"
            value={period}
            onSelect={(v) => setParam('period', v)}
            options={[
              { value: 'month', label: 'Mês selecionado' },
              { value: 'all', label: 'Todo o período' },
            ]}
          />
          <MenuChip
            label="Conta"
            icon="account_balance"
            value={accountId}
            onSelect={(v) => setParam('accountId', v)}
            options={[
              { value: 'all', label: 'Todas as contas' },
              ...(accounts.data?.accounts ?? []).map((a) => ({ value: a.accountId, label: a.displayName })),
            ]}
          />
          <MenuChip
            label="Categoria"
            icon="category"
            value={categoryId}
            onSelect={(v) => setParam('categoryId', v)}
            options={[
              { value: 'all', label: 'Todas as categorias' },
              ...categories.map((c) => ({ value: c.id, label: c.name })),
            ]}
          />
          <MenuChip
            label="Tipo"
            icon="filter_list"
            value={type}
            onSelect={(v) => setParam('type', v)}
            options={[
              { value: 'all', label: 'Todos os tipos' },
              { value: 'expense', label: 'Gastos' },
              { value: 'income', label: 'Receitas' },
              { value: 'movement', label: 'Movimentações' },
            ]}
          />
          {review && (list.data?.items.length ?? 0) > 0 && (
            <Button variant="filled" size="sm" icon="done_all" onClick={() => void confirmAll()}>
              Confirmar todas
            </Button>
          )}
        </div>

        <AsyncContent
          data={list.data}
          loading={list.loading}
          error={list.error}
          onRetry={list.reload}
          isEmpty={(d) => d.items.length === 0}
          empty={{
            icon: review ? 'task_alt' : 'search_off',
            title: review ? 'Fila de revisão zerada' : 'Nenhuma transação encontrada',
            description: review
              ? 'Todas as transações com categoria sugerida deste filtro já foram confirmadas.'
              : 'Tente remover algum filtro ou buscar por outro termo.',
          }}
        >
          {() => (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              {grouped.map(([date, items]) => {
                const dayExpense = items
                  .filter((i) => i.flow === 'expense' && !i.isDuplicate && !i.isRemoved)
                  .reduce((s, i) => s + i.amountCents, 0);
                return (
                  <section key={date} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div
                      style={{
                        position: 'sticky',
                        top: 64,
                        zIndex: 5,
                        display: 'flex',
                        justifyContent: 'space-between',
                        padding: '4px 2px',
                        background: 'var(--md-sys-color-background)',
                      }}
                    >
                      <Text variant="labelLarge" emphasized>
                        {formatDateHeading(date, meta?.today ?? date)}
                      </Text>
                      {dayExpense > 0 && (
                        <Text variant="labelMedium" color="muted">
                          <Money cents={dayExpense} />
                        </Text>
                      )}
                    </div>
                    {items.map((tx) => (
                      <TransactionRow
                        key={tx.localKey}
                        tx={tx}
                        morphActive={activeKey === tx.localKey}
                        onConfirm={() => void confirmOne(tx)}
                        onClick={() => runTransition(tx.localKey, () => setSelectedTx(tx))}
                      />
                    ))}
                  </section>
                );
              })}
            </div>
          )}
        </AsyncContent>

        <DetailSheet
          open={Boolean(selectedTx)}
          onClose={() => setSelectedTx(null)}
          title={selectedTx?.description ?? 'Transação'}
          morph={Boolean(activeKey)}
        >
          {selectedTx && <TransactionDetail tx={selectedTx} onDone={() => setSelectedTx(null)} />}
        </DetailSheet>
      </Page>
    </PullToRefresh>
  );
}
