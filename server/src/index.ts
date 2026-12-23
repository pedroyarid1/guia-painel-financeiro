import fs from 'node:fs';
import path from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import type { Hono } from 'hono';
import { createApp } from './api/app.ts';
import { createCloudApp } from './cloud/cloud-app.ts';
import { hasFirebaseAppletConfig } from './cloud/firebase-admin.ts';
import { loadConfig, loadEnvIfPresent } from './config.ts';
import { getSetting, markInterruptedSyncs, openDatabase } from './db/index.ts';
import { todayBrasilia } from './domain/dates.ts';
import { seedMockManualInvestments } from './services/manual-investments.ts';
import { MockDataSource } from './sources/mock.ts';
import { PluggyDataSource } from './sources/pluggy.ts';
import { recomputeLocal, runSync } from './sync/sync.ts';

loadEnvIfPresent();
const config = loadConfig();

const isCloudMode =
  Boolean(process.env.K_SERVICE || process.env.CLOUD_MODE === 'true') && hasFirebaseAppletConfig();

let app: Hono;
if (isCloudMode) {
  app = await createCloudApp(config);
} else {
  if (
    config.bindHost !== '127.0.0.1' &&
    config.bindHost !== 'localhost' &&
    config.appAccessToken.length < 24
  ) {
    console.error(
      'Erro de segurança: BIND_HOST diferente de 127.0.0.1 exige APP_ACCESS_TOKEN com pelo menos 24 caracteres no .env.',
    );
    process.exit(1);
  }

  if (
    config.dataSource === 'pluggy' &&
    (!config.pluggyClientId || !config.pluggyClientSecret || config.pluggyItemIds.length === 0)
  ) {
    console.error(
      'Configuração Pluggy incompleta: preencha PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET e PLUGGY_ITEM_IDS no .env (copie de .env.example e siga docs/02-pluggy-na-pratica.md).',
    );
    process.exit(1);
  }

  const db = openDatabase(config.dbPath);
  markInterruptedSyncs(db);

  const source =
    config.dataSource === 'pluggy'
      ? new PluggyDataSource(config.pluggyClientId, config.pluggyClientSecret, config.pluggyItemIds)
      : new MockDataSource();

  const lastSync = getSetting(db, 'last_sync_at');
  const needsBootSync = !lastSync || Date.now() - Date.parse(lastSync) > 6 * 3_600_000;

  if (needsBootSync) {
    await runSync(db, source, {
      trigger: 'boot',
      today: todayBrasilia(),
      thresholds: config.thresholds,
      authorizedAt: config.pluggyAuthorizedAt,
      dataDir: config.dataDir,
    });
    if (config.dataSource === 'mock') {
      await seedMockManualInvestments(db, todayBrasilia());
      recomputeLocal(db, todayBrasilia(), config.thresholds, config.dataDir);
    }
  } else {
    recomputeLocal(db, todayBrasilia(), config.thresholds, config.dataDir);
  }

  app = createApp({ db, source, config });

  if (config.syncIntervalHours > 0) {
    const intervalMs = config.syncIntervalHours * 3_600_000;
    setInterval(() => {
      void runSync(db, source, {
        trigger: 'schedule',
        today: todayBrasilia(),
        thresholds: config.thresholds,
        authorizedAt: config.pluggyAuthorizedAt,
        dataDir: config.dataDir,
      });
    }, intervalMs).unref();
  }
}

// Serve built SPA assets if dist/web exists
const webDist = path.resolve('dist/web');
if (fs.existsSync(webDist)) {
  app.use('/*', serveStatic({ root: './dist/web' }));
  app.get('*', (c) => {
    if (c.req.path.startsWith('/api/'))
      return c.json({ error: 'NOT_FOUND', message: 'Rota não encontrada.' }, 404);
    const html = fs.readFileSync(path.join(webDist, 'index.html'), 'utf8');
    return c.html(html);
  });
}

serve(
  {
    fetch: app.fetch,
    hostname: config.bindHost,
    port: config.port,
  },
  (info) => {
    const displayHost = config.bindHost === '127.0.0.1' ? 'localhost' : config.bindHost;
    console.log(
      `Painel Financeiro rodando em http://${displayHost}:${info.port} (modo: ${isCloudMode ? 'cloud' : config.dataSource})`,
    );
  },
);
