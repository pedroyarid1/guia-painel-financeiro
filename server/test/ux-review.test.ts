import { describe, expect, it } from 'vitest';
import { createApp } from '../src/api/app.ts';
import { loadInsightThresholds } from '../src/config.ts';
import { openDatabase } from '../src/db/index.ts';
import { addMonths } from '../src/domain/dates.ts';
import { MockDataSource } from '../src/sources/mock.ts';
import { runSync } from '../src/sync/sync.ts';

describe('ux-review accounting invariant across screens and criteria', () => {
  it('guarantees sum(categories) === total === monthly bar === overview === cashflow === sum(cashflow.days)', async () => {
    const today = '2026-11-18';
    const db = openDatabase(':memory:');
    const source = new MockDataSource(today);
    const thresholds = loadInsightThresholds();
    await runSync(db, source, { today, thresholds });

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

    const months = [addMonths('2026-11', -2), addMonths('2026-11', -1), '2026-11'];
    for (const basis of ['bill', 'purchase'] as const) {
      const monthly = (await (
        await app.request(`/api/spending/monthly?end=2026-11&months=12&basis=${basis}`)
      ).json()) as any;
      for (const m of months) {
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
    db.close();
  });
});
