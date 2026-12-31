import { Hono } from 'hono';
import type { AuthStatusResponse, DataSourceKind, PluggyConfigStatusDto } from '../../../shared/types.ts';
import { createApp } from '../api/app.ts';
import type { AppConfig } from '../config.ts';
import { openDatabase, type SqliteDb } from '../db/index.ts';
import { todayBrasilia } from '../domain/dates.ts';
import { MockPaymentProvider } from '../payments/mock-provider.ts';
import { PluggyPaymentProvider } from '../payments/pluggy-provider.ts';
import { seedMockManualInvestments } from '../services/manual-investments.ts';
import { MockDataSource } from '../sources/mock.ts';
import { PluggyDataSource } from '../sources/pluggy.ts';
import type { DataSource } from '../sources/types.ts';
import { recomputeLocal, runSync } from '../sync/sync.ts';
import { getFirebaseAdmin } from './firebase-admin.ts';
import {
  clearUserFinancialData,
  deletePluggyConnection,
  hydrateSqliteFromFirestore,
  loadPluggyConnection,
  type PersistScope,
  persistScopesToFirestore,
  type StoredPluggyConnection,
  savePluggyConnection,
} from './firestore-store.ts';

interface UserWorkspace {
  uid: string;
  db: SqliteDb;
  source: DataSource;
  connection: StoredPluggyConnection | null;
  subApp: Hono;
  hydratedAt: number;
}

function maskClientId(clientId: string | null | undefined): string | null {
  if (!clientId) return null;
  if (clientId.length <= 8) return `${clientId.slice(0, 2)}••••`;
  return `${clientId.slice(0, 4)}••••${clientId.slice(-4)}`;
}

function normalizeHost(raw: string | undefined): string {
  return (raw ?? '').split(',')[0].trim().split(':')[0].toLowerCase();
}

function isSameOriginUrl(rawUrl: string | undefined, expectedHost: string): boolean {
  if (!rawUrl) return true;
  try {
    const parsed = new URL(rawUrl);
    const reqHost = normalizeHost(expectedHost);
    const urlHost = parsed.hostname.toLowerCase();
    if (urlHost === reqHost) return true;
    if (
      (reqHost === '127.0.0.1' || reqHost === 'localhost') &&
      (urlHost === '127.0.0.1' || urlHost === 'localhost')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function scopesForMutation(method: string, pathname: string): Set<PersistScope> {
  const scopes = new Set<PersistScope>();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return scopes;
  if (pathname === '/api/sync') {
    scopes.add('sync');
    scopes.add('payments');
    return scopes;
  }
  if (pathname.startsWith('/api/settings')) {
    scopes.add('overrides');
    scopes.add('insights');
    return scopes;
  }
  if (pathname.startsWith('/api/accounts/')) {
    scopes.add('accounts');
    scopes.add('insights');
    return scopes;
  }
  if (pathname.startsWith('/api/rules')) {
    scopes.add('rules');
    scopes.add('overrides');
    scopes.add('insights');
    return scopes;
  }
  if (pathname.startsWith('/api/transactions')) {
    scopes.add('overrides');
    scopes.add('rules');
    scopes.add('insights');
    return scopes;
  }
  if (pathname.startsWith('/api/manual-investments')) {
    scopes.add('manual');
    scopes.add('insights');
    return scopes;
  }
  if (pathname.startsWith('/api/insights')) {
    scopes.add('insights');
    return scopes;
  }
  if (pathname.startsWith('/api/payments') && pathname !== '/api/payments/brcode') {
    scopes.add('payments');
    if (pathname.endsWith('/mock-decision')) {
      scopes.add('accounts');
      scopes.add('sync');
    }
    return scopes;
  }
  return scopes;
}

function buildConfigDto(signedIn: boolean, conn: StoredPluggyConnection | null): PluggyConfigStatusDto {
  const configured = Boolean(conn && conn.dataSource === 'pluggy' && conn.itemIds.length > 0);
  return {
    cloudMode: true,
    signedIn,
    configured,
    dataSource: configured ? 'pluggy' : 'mock',
    clientIdMasked: configured ? maskClientId(conn?.clientId) : null,
    itemIds: configured ? (conn?.itemIds ?? []) : [],
    authorizedAt: configured ? (conn?.authorizedAt ?? null) : null,
    paymentsSandbox: Boolean(conn?.paymentsSandbox),
  };
}

function buildSubApp(
  db: SqliteDb,
  source: DataSource,
  baseConfig: AppConfig,
  conn: StoredPluggyConnection | null,
): Hono {
  const isPluggy = conn?.dataSource === 'pluggy';
  const effectiveConfig = {
    ...baseConfig,
    bindHost: '127.0.0.1',
    appAccessToken: '',
    dataSource: (isPluggy ? 'pluggy' : 'mock') as DataSourceKind,
    pluggyClientId: isPluggy ? conn.clientId : '',
    pluggyClientSecret: isPluggy ? conn.clientSecret : '',
    pluggyItemIds: isPluggy ? conn.itemIds : [],
    pluggyAuthorizedAt: isPluggy ? conn.authorizedAt : null,
    paymentProvider: (isPluggy ? 'pluggy' : 'mock') as DataSourceKind,
    pluggyPaymentsSandbox: Boolean(conn?.paymentsSandbox),
  };
  const paymentProvider = isPluggy
    ? new PluggyPaymentProvider(conn.clientId, conn.clientSecret, {
        isSandbox: Boolean(conn.paymentsSandbox),
      })
    : new MockPaymentProvider();
  return createApp({
    db,
    source,
    config: effectiveConfig,
    paymentProvider,
  });
}

async function seedDemoWorkspace(db: SqliteDb, baseConfig: AppConfig): Promise<MockDataSource> {
  const mock = new MockDataSource();
  const today = todayBrasilia();
  await runSync(db, mock, {
    trigger: 'boot',
    today,
    thresholds: baseConfig.thresholds,
    skipMarket: false,
  });
  await seedMockManualInvestments(db, today);
  recomputeLocal(db, today, baseConfig.thresholds);
  return mock;
}

export async function createCloudApp(baseConfig: AppConfig): Promise<Hono> {
  const { auth: adminAuth } = getFirebaseAdmin();
  const workspaces = new Map<string, UserWorkspace>();
  const inflight = new Map<string, Promise<UserWorkspace>>();

  // Read-only shared demo workspace so visitors see the live interactive dashboard before signing in.
  const demoDb = openDatabase(':memory:');
  const demoSource = await seedDemoWorkspace(demoDb, baseConfig);
  const demoApp = buildSubApp(demoDb, demoSource, baseConfig, null);

  async function ensureWorkspace(uid: string): Promise<UserWorkspace> {
    const existing = workspaces.get(uid);
    if (existing) return existing;
    const pending = inflight.get(uid);
    if (pending) return pending;

    const promise = (async (): Promise<UserWorkspace> => {
      const db = openDatabase(':memory:');
      const conn = await loadPluggyConnection(uid);
      const { hasData } = await hydrateSqliteFromFirestore(uid, db);

      let source: DataSource;
      if (conn && conn.dataSource === 'pluggy' && conn.itemIds.length > 0) {
        source = new PluggyDataSource(conn.clientId, conn.clientSecret, conn.itemIds);
        if (!hasData) {
          await runSync(db, source, {
            trigger: 'boot',
            today: todayBrasilia(),
            thresholds: baseConfig.thresholds,
            authorizedAt: conn.authorizedAt,
          });
          await persistScopesToFirestore(uid, db, new Set<PersistScope>(['sync']));
        } else {
          recomputeLocal(db, todayBrasilia(), baseConfig.thresholds);
        }
      } else {
        source = new MockDataSource();
        if (!hasData) {
          const today = todayBrasilia();
          await runSync(db, source, {
            trigger: 'boot',
            today,
            thresholds: baseConfig.thresholds,
          });
          await seedMockManualInvestments(db, today);
          recomputeLocal(db, today, baseConfig.thresholds);
        } else {
          recomputeLocal(db, todayBrasilia(), baseConfig.thresholds);
        }
      }

      const ws: UserWorkspace = {
        uid,
        db,
        source,
        connection: conn,
        subApp: buildSubApp(db, source, baseConfig, conn),
        hydratedAt: Date.now(),
      };
      workspaces.set(uid, ws);
      return ws;
    })();

    inflight.set(uid, promise);
    try {
      return await promise;
    } finally {
      inflight.delete(uid);
    }
  }

  function rewriteInternalRequest(req: Request, newBody?: ArrayBuffer): Request {
    const url = new URL(req.url);
    url.protocol = 'http:';
    url.host = '127.0.0.1:8080';
    const headers = new Headers(req.headers);
    headers.set('host', '127.0.0.1:8080');
    headers.delete('origin');
    headers.delete('referer');
    headers.delete('authorization');
    const method = req.method.toUpperCase();
    return new Request(url.toString(), {
      method,
      headers,
      body: ['GET', 'HEAD'].includes(method) ? undefined : newBody,
    });
  }

  const app = new Hono();

  app.use('/api/*', async (c, next) => {
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'no-referrer');
    c.header('Cache-Control', 'no-store');

    const method = c.req.method.toUpperCase();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      const host = c.req.header('x-forwarded-host') || c.req.header('host') || new URL(c.req.url).host;
      const origin = c.req.header('origin');
      const referer = c.req.header('referer');
      if (origin && !isSameOriginUrl(origin, host)) {
        return c.json({ error: 'FORBIDDEN_ORIGIN', message: 'Origem externa bloqueada por segurança.' }, 403);
      }
      if (!origin && referer && !isSameOriginUrl(referer, host)) {
        return c.json(
          { error: 'FORBIDDEN_ORIGIN', message: 'Referer externo bloqueado por segurança.' },
          403,
        );
      }
    }
    await next();
  });

  app.all('/api/*', async (c) => {
    const reqPath = c.req.path;
    const method = c.req.method.toUpperCase();

    if (reqPath === '/api/health' && method === 'GET') {
      return c.json({ ok: true, cloudMode: true });
    }

    const authHeader = c.req.header('authorization') ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    let uid: string | null = null;
    if (token) {
      try {
        const decoded = await adminAuth.verifyIdToken(token);
        if (decoded.firebase?.sign_in_provider === 'anonymous') {
          return c.json(
            {
              error: 'INVALID_TOKEN',
              message: 'Acesso anônimo não é permitido. Entre com sua conta Google.',
            },
            401,
          );
        }
        uid = decoded.uid;
      } catch {
        return c.json(
          { error: 'INVALID_TOKEN', message: 'Sessão expirada ou inválida. Entre novamente com Google.' },
          401,
        );
      }
    }

    if (reqPath === '/api/auth/status' && method === 'GET') {
      const body: AuthStatusResponse = {
        lanProtected: false,
        authenticated: Boolean(uid),
        bindHost: baseConfig.bindHost,
        cloudMode: true,
      };
      return c.json(body);
    }

    if (reqPath === '/api/auth/pairing' && method === 'GET') {
      return c.json({
        enabled: false,
        bindHost: baseConfig.bindHost,
        port: baseConfig.port,
        pairingUrls: [],
      });
    }

    if (reqPath === '/api/pluggy/config' && method === 'GET') {
      if (!uid) return c.json(buildConfigDto(false, null));
      const ws = await ensureWorkspace(uid);
      return c.json(buildConfigDto(true, ws.connection));
    }

    if (!uid) {
      // Allow stateless QR/BR Code generation and read-only demo views before sign-in
      if (method === 'GET' || reqPath === '/api/payments/brcode') {
        const bodyBuf = method === 'GET' || method === 'HEAD' ? undefined : await c.req.raw.arrayBuffer();
        const res = await demoApp.fetch(rewriteInternalRequest(c.req.raw, bodyBuf));
        if (reqPath === '/api/meta' && res.ok) {
          const meta = (await res.json()) as Record<string, unknown>;
          return c.json({ ...meta, cloudMode: true, lanProtected: false });
        }
        return res;
      }
      return c.json(
        {
          error: 'AUTH_REQUIRED',
          message: 'Entre com sua conta Google para salvar alterações ou conectar seus bancos.',
        },
        401,
      );
    }

    const ws = await ensureWorkspace(uid);

    if (reqPath === '/api/pluggy/config' && method === 'POST') {
      let body: {
        clientId?: string;
        clientSecret?: string;
        itemIds?: string[] | string;
        authorizedAt?: string | null;
        paymentsSandbox?: boolean;
      };
      try {
        body = (await c.req.json()) as typeof body;
      } catch {
        return c.json({ error: 'INVALID_JSON', message: 'Corpo JSON inválido.' }, 400);
      }

      const clientId = (body.clientId ?? '').trim();
      const clientSecret = (body.clientSecret ?? '').trim() || ws.connection?.clientSecret || '';
      const rawItems = Array.isArray(body.itemIds) ? body.itemIds : (body.itemIds ?? '').split(/[\n,;]+/);
      const itemIds = rawItems.map((s) => s.trim()).filter(Boolean);
      const authorizedAt =
        body.authorizedAt && /^\d{4}-\d{2}-\d{2}$/.test(body.authorizedAt.trim())
          ? body.authorizedAt.trim()
          : null;
      const paymentsSandbox = Boolean(body.paymentsSandbox);

      if (!clientId || !clientSecret || itemIds.length === 0) {
        return c.json(
          {
            error: 'INVALID_BODY',
            message: 'Informe Client ID, Client Secret e pelo menos um Item ID do Pluggy Passport.',
          },
          400,
        );
      }

      const saved = await savePluggyConnection(uid, {
        dataSource: 'pluggy',
        clientId,
        clientSecret,
        itemIds,
        authorizedAt,
        paymentsSandbox,
      });

      // Reset mock data if switching from mock -> pluggy
      if (ws.connection?.dataSource !== 'pluggy') {
        await clearUserFinancialData(uid);
        ws.db.close();
        ws.db = openDatabase(':memory:');
      }
      ws.connection = saved;
      ws.source = new PluggyDataSource(saved.clientId, saved.clientSecret, saved.itemIds);
      ws.subApp = buildSubApp(ws.db, ws.source, baseConfig, saved);

      const sync = await runSync(ws.db, ws.source, {
        trigger: 'manual',
        today: todayBrasilia(),
        thresholds: baseConfig.thresholds,
        authorizedAt: saved.authorizedAt,
      });
      await persistScopesToFirestore(uid, ws.db, new Set<PersistScope>(['sync']));

      return c.json({ ok: true, sync, config: buildConfigDto(true, saved) });
    }

    if (reqPath === '/api/pluggy/config' && method === 'DELETE') {
      await deletePluggyConnection(uid);
      await clearUserFinancialData(uid);
      ws.db.close();
      ws.db = openDatabase(':memory:');
      ws.connection = null;
      ws.source = new MockDataSource();
      const today = todayBrasilia();
      await runSync(ws.db, ws.source, {
        trigger: 'boot',
        today,
        thresholds: baseConfig.thresholds,
      });
      await seedMockManualInvestments(ws.db, today);
      recomputeLocal(ws.db, today, baseConfig.thresholds);
      ws.subApp = buildSubApp(ws.db, ws.source, baseConfig, null);
      return c.json({ ok: true, config: buildConfigDto(true, null) });
    }

    const bodyBuf = method === 'GET' || method === 'HEAD' ? undefined : await c.req.raw.arrayBuffer();
    const res = await ws.subApp.fetch(rewriteInternalRequest(c.req.raw, bodyBuf));

    if (res.ok) {
      const scopes = scopesForMutation(method, reqPath);
      if (scopes.size > 0) {
        // Persist synchronously before responding so writes survive container restarts immediately.
        await persistScopesToFirestore(uid, ws.db, scopes);
      }
    }

    if (reqPath === '/api/meta' && res.ok) {
      const meta = (await res.json()) as Record<string, unknown>;
      return c.json({ ...meta, cloudMode: true, lanProtected: false });
    }

    return res;
  });

  return app;
}
