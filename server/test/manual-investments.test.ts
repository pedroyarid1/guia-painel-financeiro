import { describe, expect, it } from 'vitest';
import { openDatabase } from '../src/db/index.ts';
import {
  createManualInvestment,
  deleteManualInvestment,
  listManualInvestments,
  restoreManualInvestment,
  updateManualInvestment,
} from '../src/services/manual-investments.ts';
import { refreshBenchmarks } from '../src/sync/benchmarks.ts';

describe('manual investments lifecycle', () => {
  it('creates asset position, records multi-currency TWR flow on quantity change, deletes and restores', async () => {
    const db = openDatabase(':memory:');
    const today = '2026-11-18';
    await refreshBenchmarks(db, today, 'mock');

    const created = await createManualInvestment(
      db,
      {
        name: 'Vanguard S&P 500',
        institution: 'Avenue',
        kind: 'asset',
        ticker: 'VOO',
        currency: 'USD',
        quantity: 2,
        startDate: '2026-11-01',
      },
      today,
      'mock',
    );
    expect(created.brlValueCents).toBeGreaterThan(0);
    expect(created.fxRate).toBeGreaterThan(0);

    const updated = await updateManualInvestment(db, created.id, { quantity: 5 }, today, 'mock');
    expect(updated.quantity).toBe(5);
    const flow = db
      .prepare('SELECT currency, flow_brl_cents FROM manual_investment_flows WHERE manual_id = ?')
      .get(created.id) as { currency: string; flow_brl_cents: number };
    expect(flow.currency).toBe('USD');
    expect(flow.flow_brl_cents).toBeGreaterThan(0);

    deleteManualInvestment(db, created.id);
    expect(listManualInvestments(db, today)).toHaveLength(0);

    const restored = restoreManualInvestment(db, created.id, today);
    expect(restored.id).toBe(created.id);
    expect(listManualInvestments(db, today)).toHaveLength(1);
    db.close();
  });
});
