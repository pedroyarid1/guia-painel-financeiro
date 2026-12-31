import { describe, expect, it } from 'vitest';
import { createApp } from '../src/api/app.ts';
import { loadInsightThresholds } from '../src/config.ts';
import { openDatabase } from '../src/db/index.ts';
import { financialMonthForDate } from '../src/domain/dates.ts';
import { MockDataSource } from '../src/sources/mock.ts';
import { recomputeLocal, runSync } from '../src/sync/sync.ts';

describe('financial month cycle (salary cutoff day) and per-transaction month override', () => {
  it('computes financialMonthForDate accurately across month lengths and year boundaries', () => {
    expect(financialMonthForDate('2026-11-30', 1)).toBe('2026-11');
    expect(financialMonthForDate('2026-11-27', 28)).toBe('2026-11');
    expect(financialMonthForDate('2026-11-28', 28)).toBe('2026-12');
    expect(financialMonthForDate('2026-11-30', 28)).toBe('2026-12');
    expect(financialMonthForDate('2026-12-30', 28)).toBe('2027-01');
    expect(financialMonthForDate('2026-11-29', 30)).toBe('2026-11');
    expect(financialMonthForDate('2026-11-30', 30)).toBe('2026-12');
    // February (28 days) clamps cutoff 30 to 28 so last day of Feb rolls into March
    expect(financialMonthForDate('2026-02-27', 30)).toBe('2026-02');
    expect(financialMonthForDate('2026-02-28', 30)).toBe('2026-03');
  });

  it('rolls late-month bank salary & payments into next month while preserving accounting invariants and real undo', async () => {
    const today = '2026-11-30';
    const db = openDatabase(':memory:');
    const source = new MockDataSource(today);
    const thresholds = loadInsightThresholds();
    await runSync(db, source, { today, thresholds });

    // Pick a visible BANK account and inject explicit Nov 30 salary + Nov 30 payment + Nov 27 payment
    const bankAcc = db
      .prepare("SELECT account_id FROM accounts WHERE kind = 'BANK' AND is_removed = 0 LIMIT 1")
      .get() as { account_id: string };
    expect(bankAcc).toBeTruthy();

    const nowIso = '2026-11-30T15:00:00.000Z';
    const insertTx = db.prepare(`
      INSERT INTO transactions (
        local_key, pluggy_id, provider_id, account_id, date, description, description_raw,
        amount_original_cents, currency, type, status, spend_cents, operation_type,
        statement_month, category_id, category_source, is_movement, is_duplicate, is_removed,
        in_totals, flow, is_new, first_seen_at, last_seen_at
      ) VALUES (
        @localKey, @localKey, NULL, @accountId, @date, @description, @description,
        @amountOriginalCents, 'BRL', @type, 'POSTED', @spendCents, 'PIX',
        '2026-11', @categoryId, 'manual', 0, 0, 0,
        1, @flow, 0, @nowIso, @nowIso
      )
    `);

    insertTx.run({
      localKey: 'test_salary_nov30',
      accountId: bankAcc.account_id,
      date: '2026-11-30',
      description: 'Salario Mensal Empresa',
      amountOriginalCents: 1000000,
      type: 'CREDIT',
      spendCents: -1000000,
      categoryId: '01010000',
      flow: 'income',
      nowIso,
    });
    insertTx.run({
      localKey: 'test_rent_nov30',
      accountId: bankAcc.account_id,
      date: '2026-11-30',
      description: 'Pix Aluguel Dezembro',
      amountOriginalCents: -250000,
      type: 'DEBIT',
      spendCents: 250000,
      categoryId: '08010000',
      flow: 'expense',
      nowIso,
    });
    insertTx.run({
      localKey: 'test_early_nov27',
      accountId: bankAcc.account_id,
      date: '2026-11-27',
      description: 'Pix Condominio Antecipado',
      amountOriginalCents: -85000,
      type: 'DEBIT',
      spendCents: 85000,
      categoryId: '08010000',
      flow: 'expense',
      nowIso,
    });
    recomputeLocal(db, today, thresholds);

    const app = createApp({
      db,
      source,
      today,
      config: {
        dataSource: 'mock',
        dataDir: 'local-data',
        port: 5174,
        bindHost: '127.0.0.1',
        appAccessToken: '',
        pluggyAuthorizedAt: null,
        pluggyClientId: '',
        pluggyClientSecret: '',
        paymentProvider: 'mock',
        paymentDailyLimitCents: 500000,
        thresholds,
      },
    });

    // Default cutoff is day 25: Nov 27 and Nov 30 items already roll into 2026-12
    const metaBefore = (await (await app.request('/api/meta')).json()) as any;
    expect(metaBefore.monthCutoffDay).toBe(25);
    expect(metaBefore.currentMonth).toBe('2026-12');

    // Switch cutoff to day 28 (Nov 28-30 stay in Dec 2026, while Nov 27 moves back to Nov 2026)
    const setRes = await app.request('/api/settings/cycle', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ monthCutoffDay: 28 }),
    });
    expect(setRes.status).toBe(200);
    const setBody = (await setRes.json()) as any;
    expect(setBody.monthCutoffDay).toBe(28);
    expect(setBody.previousMonthCutoffDay).toBe(25);
    expect(setBody.currentMonth).toBe('2026-12');
    expect(setBody.updatedCount).toBeGreaterThanOrEqual(1);

    const metaAfter = (await (await app.request('/api/meta')).json()) as any;
    expect(metaAfter.monthCutoffDay).toBe(28);
    expect(metaAfter.currentMonth).toBe('2026-12');
    expect(metaAfter.lastMonth >= '2026-12').toBe(true);

    // Verify Nov 30 salary & rent now appear in Dec 2026 transactions and cashflow
    const decTxs = (await (await app.request('/api/transactions?month=2026-12&pageSize=200')).json()) as any;
    const decKeys = new Set(decTxs.items.map((i: any) => i.localKey));
    expect(decKeys.has('test_salary_nov30')).toBe(true);
    expect(decKeys.has('test_rent_nov30')).toBe(true);
    expect(decKeys.has('test_early_nov27')).toBe(false);

    const decCf = (await (
      await app.request('/api/spending/cashflow?month=2026-12&basis=bill')
    ).json()) as any;
    expect(decCf.incomeCents).toBeGreaterThanOrEqual(1000000);
    expect(decCf.expenseCents).toBeGreaterThanOrEqual(250000);

    // Accounting invariant MUST hold across Oct, Nov, Dec for both bill and purchase criteria
    for (const basis of ['bill', 'purchase'] as const) {
      const monthly = (await (
        await app.request(`/api/spending/monthly?end=2026-12&months=12&basis=${basis}`)
      ).json()) as any;
      for (const m of ['2026-10', '2026-11', '2026-12']) {
        const sp = (await (await app.request(`/api/spending?month=${m}&basis=${basis}`)).json()) as any;
        const ov = (await (await app.request(`/api/overview?month=${m}&basis=${basis}`)).json()) as any;
        const cf = (await (
          await app.request(`/api/spending/cashflow?month=${m}&basis=${basis}`)
        ).json()) as any;
        const catSum = sp.categories.reduce((s: number, c: any) => s + c.amountCents, 0);
        const bar = monthly.series.find((p: any) => p.month === m)?.totalCents;
        const dailySum = cf.days.reduce((s: number, d: any) => s + d.expenseCents, 0);

        expect(catSum, `${m}/${basis} catSum`).toBe(sp.totalCents);
        expect(bar, `${m}/${basis} monthly`).toBe(sp.totalCents);
        expect(ov.spending.monthCents, `${m}/${basis} overview`).toBe(sp.totalCents);
        expect(cf.expenseCents, `${m}/${basis} cashflow`).toBe(sp.totalCents);
        expect(dailySum, `${m}/${basis} cashflow.days`).toBe(sp.totalCents);
      }
    }

    // Per-transaction manual override: move Nov 27 exception to Dec 2026
    const beforeDecSpend = (
      (await (await app.request('/api/spending?month=2026-12&basis=bill')).json()) as any
    ).totalCents;
    const moveRes = await app.request('/api/transactions/test_early_nov27/month', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ statementMonth: '2026-12' }),
    });
    expect(moveRes.status).toBe(200);
    const moveBody = (await moveRes.json()) as any;
    expect(moveBody.transaction.statementMonth).toBe('2026-12');
    expect(moveBody.transaction.statementMonthOverridden).toBe(true);
    expect(moveBody.previousStatementMonthOverride).toBeNull();

    const afterDecSpend = (
      (await (await app.request('/api/spending?month=2026-12&basis=bill')).json()) as any
    ).totalCents;
    expect(afterDecSpend).toBe(beforeDecSpend + 85000);

    // Real Undo on per-transaction override restores Nov 27 back to Nov 2026
    const undoMoveRes = await app.request('/api/transactions/test_early_nov27/month', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ statementMonth: moveBody.previousStatementMonthOverride }),
    });
    expect(undoMoveRes.status).toBe(200);
    const undoMoveBody = (await undoMoveRes.json()) as any;
    expect(undoMoveBody.transaction.statementMonth).toBe('2026-11');
    expect(undoMoveBody.transaction.statementMonthOverridden).toBe(false);

    // Switching to calendar day 1 moves Nov 30 items back to 2026-11
    const calCycleRes = await app.request('/api/settings/cycle', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ monthCutoffDay: 1 }),
    });
    expect(calCycleRes.status).toBe(200);
    const novTxs = (await (await app.request('/api/transactions?month=2026-11&pageSize=200')).json()) as any;
    const novKeys = new Set(novTxs.items.map((i: any) => i.localKey));
    expect(novKeys.has('test_salary_nov30')).toBe(true);
    expect(novKeys.has('test_rent_nov30')).toBe(true);

    // Real Undo back to default (25) restores Nov 27 and Nov 30 into Dec 2026
    const undoCycleRes = await app.request('/api/settings/cycle', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ monthCutoffDay: setBody.previousMonthCutoffDay }),
    });
    expect(undoCycleRes.status).toBe(200);
    const decAgain = (await (
      await app.request('/api/transactions?month=2026-12&pageSize=200')
    ).json()) as any;
    const decAgainKeys = new Set(decAgain.items.map((i: any) => i.localKey));
    expect(decAgainKeys.has('test_salary_nov30')).toBe(true);
    expect(decAgainKeys.has('test_early_nov27')).toBe(true);

    db.close();
  });
});
