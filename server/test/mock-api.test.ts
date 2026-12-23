import { describe, expect, it } from 'vitest';
import { createApp } from '../src/api/app.ts';
import { loadInsightThresholds } from '../src/config.ts';
import { openDatabase } from '../src/db/index.ts';
import { seedMockManualInvestments } from '../src/services/manual-investments.ts';
import { MockDataSource } from '../src/sources/mock.ts';
import { runSync } from '../src/sync/sync.ts';

async function setup(today = '2026-11-18') {
  const db = openDatabase(':memory:');
  const source = new MockDataSource(today);
  const thresholds = loadInsightThresholds();
  await runSync(db, source, { today, thresholds });
  await seedMockManualInvestments(db, today);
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
  return { db, app, today };
}

describe('mock API smoke tests', () => {
  it('serves all 8 screen endpoints cleanly', async () => {
    const { db, app } = await setup();
    const paths = [
      '/api/health',
      '/api/meta',
      '/api/categories',
      '/api/accounts',
      '/api/overview?month=2026-11',
      '/api/spending?month=2026-11',
      '/api/spending/monthly?end=2026-11&months=12',
      '/api/spending/recurring',
      '/api/spending/cashflow?month=2026-11',
      '/api/transactions?month=2026-11',
      '/api/rules',
      '/api/cards',
      '/api/cards/commitments?months=12',
      '/api/investments',
      '/api/investments/history',
      '/api/investments/performance',
      '/api/benchmarks?series=cdi',
      '/api/manual-investments',
      '/api/insights',
      '/api/insights/config',
      '/api/connections',
      '/api/sync/log',
      '/api/payments',
    ];
    for (const p of paths) {
      const res = await app.request(p);
      expect(res.status, p).toBe(200);
    }
    const perf = (await (await app.request('/api/investments/performance')).json()) as any;
    expect(perf.points.length).toBeGreaterThan(20);
    db.close();
  });
});
