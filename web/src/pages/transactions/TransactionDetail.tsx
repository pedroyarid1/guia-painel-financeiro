import { useEffect, useState } from 'react';
import type { RulePreviewResponse, TransactionDto } from '../../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { Button, Switch, Text, TextField } from '../../design/components/index.ts';
import { CategoryChip, Money } from '../../design/finance/index.ts';
import { formatDate, formatMonth, prettyDescription } from '../../design/format.ts';
import { useSnackbar } from '../../design/providers/SnackbarProvider.tsx';
import { useMeta } from '../../state/meta.tsx';
import { shiftMonthStr } from '../../state/month.tsx';
import { orderCategoriesFor } from './categoryOrder.ts';

function defaultRulePattern(tx: TransactionDto): string {
  const base = (tx.counterpartName || prettyDescription(tx.description)).toLowerCase();
  return base
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 3)
    .join(' ');
}

export function TransactionDetail({ tx, onDone }: { tx: TransactionDto; onDone: () => void }) {
  const { categories, bumpVersion } = useMeta();
  const snack = useSnackbar();
  const [catQuery, setCatQuery] = useState('');
  const [applyRule, setApplyRule] = useState(false);
  const [pattern, setPattern] = useState(() => defaultRulePattern(tx));
  const [preview, setPreview] = useState<RulePreviewResponse | null>(null);
  const [note, setNote] = useState(tx.note ?? '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!applyRule || !pattern.trim()) {
      setPreview(null);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      api
        .previewRule(pattern, ctrl.signal)
        .then(setPreview)
        .catch(() => {});
    }, 200);
    return () => {
      ctrl.abort();
      window.clearTimeout(timer);
    };
  }, [applyRule, pattern]);

  const ordered = orderCategoriesFor(categories, tx.categoryId).filter(
    (c) => !catQuery.trim() || c.name.toLowerCase().includes(catQuery.toLowerCase()),
  );

  const pickCategory = async (categoryId: string) => {
    if (applyRule && preview && !preview.allowed) {
      snack.show(preview.reason ?? 'Padrão de regra inválido.');
      return;
    }
    setSaving(true);
    try {
      const res = await api.recategorize(tx.localKey, {
        categoryId,
        createRule: applyRule,
        rulePattern: applyRule ? pattern : undefined,
      });
      bumpVersion();
      onDone();
      snack.showUndo(
        applyRule && res.rule
          ? `Categoria e regra "${res.rule.pattern}" aplicadas.`
          : `Categoria alterada para ${res.transaction.categoryName}.`,
        async () => {
          await api.clearCategory(tx.localKey);
          if (res.ruleCreated && res.rule) {
            await api.deleteRule(res.rule.id);
          } else if (res.rule && res.previousRuleCategoryId) {
            await api.createRule({ pattern: res.rule.pattern, categoryId: res.previousRuleCategoryId });
          }
          bumpVersion();
        },
      );
    } catch (err) {
      snack.show(err instanceof Error ? err.message : 'Falha ao salvar categoria.');
    } finally {
      setSaving(false);
    }
  };

  const toggleMovement = async (next: boolean) => {
    const prevOverride = tx.movementOverridden ? tx.isMovement : null;
    await api.setMovement(tx.localKey, next);
    bumpVersion();
    snack.showUndo(next ? 'Marcada como movimentação.' : 'Voltou a contar nos totais.', async () => {
      await api.setMovement(tx.localKey, prevOverride);
      bumpVersion();
    });
  };

  const changeStatementMonth = async (targetMonth: string | null) => {
    setSaving(true);
    try {
      const res = await api.setTransactionMonth(tx.localKey, targetMonth);
      bumpVersion();
      onDone();
      const label = targetMonth
        ? `Movida para ${formatMonth(res.transaction.statementMonth, 'long')}.`
        : `Competência restaurada para ${formatMonth(res.transaction.statementMonth, 'long')}.`;
      snack.showUndo(label, async () => {
        await api.setTransactionMonth(tx.localKey, res.previousStatementMonthOverride);
        bumpVersion();
      });
    } catch (err) {
      snack.show(err instanceof Error ? err.message : 'Falha ao alterar mês de competência.');
    } finally {
      setSaving(false);
    }
  };

  const saveNote = async () => {
    const prev = tx.note;
    await api.setNote(tx.localKey, note.trim() || null);
    bumpVersion();
    snack.showUndo('Nota pessoal salva.', async () => {
      await api.setNote(tx.localKey, prev);
      bumpVersion();
    });
  };

  const prevMonthTarget = shiftMonthStr(tx.statementMonth, -1);
  const nextMonthTarget = shiftMonthStr(tx.statementMonth, 1);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <Text variant="headlineMedium" emphasized>
          <Money cents={tx.flow === 'income' ? Math.abs(tx.amountCents) : -tx.amountCents} signed />
        </Text>
        <Text variant="bodySmall" color="muted">
          {formatDate(tx.date, true)} · {tx.accountName}
        </Text>
      </div>

      <div
        style={{
          padding: '10px 12px',
          borderRadius: 12,
          background: 'var(--md-sys-color-surface-container-low)',
        }}
      >
        <Text variant="bodySmall" color="muted">
          <strong>Por que está aqui:</strong> {tx.explainReason}
        </Text>
      </div>

      <div
        style={{
          padding: '12px',
          borderRadius: 14,
          background: 'var(--md-sys-color-surface-container-low)',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <Text variant="labelLarge" emphasized>
            Mês de competência
          </Text>
          <Text variant="bodySmall" color="muted">
            {formatMonth(tx.statementMonth, 'long')}
            {tx.statementMonthOverridden
              ? ' (manual)'
              : tx.statementMonth !== tx.date.slice(0, 7)
                ? tx.accountKind === 'CREDIT'
                  ? ' (fatura)'
                  : ' (virada do mês)'
                : ''}
          </Text>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <Button
            variant="tonal"
            size="sm"
            icon="chevron_left"
            disabled={saving}
            onClick={() => void changeStatementMonth(prevMonthTarget)}
          >
            {formatMonth(prevMonthTarget, 'short')}
          </Button>
          <Button
            variant="tonal"
            size="sm"
            icon="chevron_right"
            disabled={saving}
            onClick={() => void changeStatementMonth(nextMonthTarget)}
          >
            {formatMonth(nextMonthTarget, 'short')}
          </Button>
          {tx.statementMonthOverridden && (
            <Button
              variant="text"
              size="sm"
              icon="restart_alt"
              disabled={saving}
              onClick={() => void changeStatementMonth(null)}
            >
              Automático
            </Button>
          )}
        </div>
      </div>

      <Switch
        checked={applyRule}
        onChange={setApplyRule}
        label={`Aplicar a todas de "${pattern || prettyDescription(tx.description)}"`}
        description="Cria uma regra automática para o histórico e próximas sincronizações"
      />
      {applyRule && (
        <TextField
          label="Texto da regra"
          value={pattern}
          onChange={(e) => setPattern(e.target.value)}
          error={preview && !preview.allowed ? preview.reason : null}
          helper={
            preview?.allowed
              ? `Vai corresponder a ${preview.matchCount} transação(ões) no histórico.`
              : undefined
          }
        />
      )}

      <TextField
        label="Buscar categoria"
        placeholder="Ex.: Mercado, Alimentação, Saúde…"
        value={catQuery}
        onChange={(e) => setCatQuery(e.target.value)}
      />

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, maxHeight: 240, overflowY: 'auto' }}>
        {ordered.map((c) => (
          <CategoryChip
            key={c.id}
            name={c.name}
            color={c.color}
            icon={c.icon}
            selected={c.id === tx.categoryId}
            onClick={() => {
              if (!saving) void pickCategory(c.id);
            }}
          />
        ))}
      </div>

      <Switch
        checked={tx.isMovement}
        onChange={(next) => void toggleMovement(next)}
        label="Não é gasto nem receita (movimentação)"
        description="Exclui transferências próprias, aplicações e pagamentos de fatura dos totais"
      />

      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
        <div style={{ flex: 1 }}>
          <TextField
            label="Nota pessoal (pesquisável)"
            placeholder="Ex.: Almoço de aniversário, reembolso empresa…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        <Button variant="tonal" size="md" onClick={() => void saveNote()}>
          Salvar
        </Button>
      </div>
    </div>
  );
}
