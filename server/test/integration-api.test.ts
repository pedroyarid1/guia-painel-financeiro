import { describe, expect, it } from 'vitest';
import { createApp } from '../src/api/app.ts';
import { loadInsightThresholds } from '../src/config.ts';
import { openDatabase } from '../src/db/index.ts';
import { MockDataSource } from '../src/sources/mock.ts';
import { runSync } from '../src/sync/sync.ts';

async function setup(overrides: Partial<{ bindHost: string; appAccessToken: string }> = {}) {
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
      bindHost: overrides.bindHost ?? '127.0.0.1',
      appAccessToken: overrides.appAccessToken ?? '',
      pluggyAuthorizedAt: null,
      pluggyClientId: '',
      pluggyClientSecret: '',
      paymentProvider: 'mock',
      paymentDailyLimitCents: 500000,
      thresholds,
    },
  });
  return { db, app };
}

describe('integration API: security, undo, notes, rules, CSV and payments', () => {
  it('blocks DNS rebinding Host and external Origin CSRF on loopback mode', async () => {
    const { db, app } = await setup();
    const badHost = await app.request('http://evil.example.com/api/meta');
    expect(badHost.status).toBe(403);

    const badOrigin = await app.request('http://127.0.0.1:5174/api/rules', {
      method: 'POST',
      headers: { origin: 'https://evil.example.com', 'content-type': 'application/json' },
      body: JSON.stringify({ pattern: 'padaria', categoryId: '10020000' }),
    });
    expect(badOrigin.status).toBe(403);
    db.close();
  });

  it('requires APP_ACCESS_TOKEN on LAN mode and rejects short tokens on startup', async () => {
    const db = openDatabase(':memory:');
    const source = new MockDataSource('2026-11-18');
    const thresholds = loadInsightThresholds();
    expect(() =>
      createApp({
        db,
        source,
        config: {
          dataSource: 'mock',
          dataDir: 'local-data',
          port: 5174,
          bindHost: '0.0.0.0',
          appAccessToken: 'short',
          pluggyAuthorizedAt: null,
          pluggyClientId: '',
          pluggyClientSecret: '',
          paymentProvider: 'mock',
          paymentDailyLimitCents: 500000,
          thresholds,
        },
      }),
    ).toThrow();
    db.close();

    const secret = 'tok_1234567890_abcdefghijklmnop';
    const lan = await setup({ bindHost: '0.0.0.0', appAccessToken: secret });
    expect((await lan.app.request('http://192.168.1.10:5174/api/health')).status).toBe(200);
    expect((await lan.app.request('http://192.168.1.10:5174/api/meta')).status).toBe(401);
    const authed = await lan.app.request('http://192.168.1.10:5174/api/meta', {
      headers: { authorization: `Bearer ${secret}` },
    });
    expect(authed.status).toBe(200);
    lan.db.close();
  });

  it('supports recategorize/rule preview/note/CSV export and real Undo flows', async () => {
    const { db, app } = await setup();
    const list = (await (await app.request('/api/transactions?month=2026-11&review=1')).json()) as any;
    expect(list.items.length).toBeGreaterThan(0);
    const first = list.items[0];

    // Personal note searchable via SQL search_text
    const noted = await app.request(`/api/transactions/${first.localKey}/note`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ note: 'Reunião cliente alfa' }),
    });
    expect(noted.status).toBe(200);
    const found = (await (await app.request('/api/transactions?q=reuniao%20alfa')).json()) as any;
    expect(found.items.some((i: any) => i.localKey === first.localKey)).toBe(true);

    // Rule preview blocks generic terms
    const badPrev = (await (await app.request('/api/rules/preview?pattern=pix')).json()) as any;
    expect(badPrev.allowed).toBe(false);
    const goodPrev = (await (await app.request('/api/rules/preview?pattern=spotify')).json()) as any;
    expect(goodPrev.allowed).toBe(true);
    expect(goodPrev.matchCount).toBeGreaterThan(0);

    // Recategorize + undo
    const rec = (await (
      await app.request(`/api/transactions/${first.localKey}/category`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ categoryId: '21010000' }),
      })
    ).json()) as any;
    expect(rec.transaction.categoryId).toBe('21010000');

    const cleared = (await (
      await app.request(`/api/transactions/${first.localKey}/category`, { method: 'DELETE' })
    ).json()) as any;
    expect(cleared.categorySource).not.toBe('manual');

    // Batch confirm review + undo
    const conf = (await (
      await app.request('/api/transactions/reviewed', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query: { month: '2026-11' } }),
      })
    ).json()) as any;
    expect(conf.confirmedCount).toBeGreaterThan(0);
    const undone = (await (
      await app.request('/api/transactions/reviewed/undo', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ previous: conf.previous }),
      })
    ).json()) as any;
    expect(undone.restoredCount).toBe(conf.confirmedCount);

    // CSV export
    const csvRes = await app.request('/api/transactions/export.csv?month=2026-11');
    expect(csvRes.status).toBe(200);
    expect(await csvRes.text()).toContain('MesFatura');
    db.close();
  });

  it('executes idempotent payment flow with mock bank authorization and audit log', async () => {
    const { db, app } = await setup();
    const idem = 'idem-test-001';
    const created1 = (await (
      await app.request('/api/payments', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: idem,
          kind: 'pix_key',
          amountCents: 15000,
          description: 'Mensalidade academia',
          recipientName: 'Academia Central',
          recipientKey: 'academia@exemplo.com.br',
        }),
      })
    ).json()) as any;
    const created2 = (await (
      await app.request('/api/payments', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: idem,
          kind: 'pix_key',
          amountCents: 15000,
          description: 'Mensalidade academia',
          recipientName: 'Academia Central',
          recipientKey: 'academia@exemplo.com.br',
        }),
      })
    ).json()) as any;
    expect(created2.id).toBe(created1.id);
    expect(created1.brcodePayload).toContain('br.gov.bcb.pix');

    // Exceeds daily limit
    const over = await app.request('/api/payments', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        kind: 'pix_key',
        amountCents: 600000,
        description: 'Acima do teto',
        recipientName: 'Teste',
        recipientKey: 'teste@exemplo.com.br',
      }),
    });
    expect(over.status).toBe(400);

    const auth = (await (
      await app.request(`/api/payments/${created1.id}/authorize`, { method: 'POST' })
    ).json()) as any;
    expect(auth.status).toBe('awaiting_bank_auth');

    const done = (await (
      await app.request(`/api/payments/${created1.id}/mock-decision`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decision: 'approve' }),
      })
    ).json()) as any;
    expect(done.status).toBe('completed');
    expect(done.linkedTxLocalKey).toBeTruthy();
    expect(done.events.length).toBeGreaterThanOrEqual(3);
    db.close();
  });
});
