import fs from 'node:fs';
import path from 'node:path';
import type { DataSourceKind, InsightThresholds, PaymentProviderKind } from '../../shared/types.ts';

export interface AppConfig {
  dataSource: DataSourceKind;
  dataDir: string;
  dbPath: string;
  port: number;
  bindHost: string;
  appAccessToken: string;
  syncIntervalHours: number;
  pluggyClientId: string;
  pluggyClientSecret: string;
  pluggyItemIds: string[];
  pluggyAuthorizedAt: string | null;
  paymentProvider: PaymentProviderKind;
  pluggyPaymentsSandbox: boolean;
  paymentDailyLimitCents: number;
  thresholds: InsightThresholds;
}

export function loadEnvIfPresent(): void {
  if (fs.existsSync('.env')) {
    process.loadEnvFile('.env');
  }
}

export function loadInsightThresholds(): InsightThresholds {
  const file = path.resolve('server/config/insights.json');
  return JSON.parse(fs.readFileSync(file, 'utf8')) as InsightThresholds;
}

export function loadConfig(): AppConfig {
  const dataSource: DataSourceKind = process.env.DATA_SOURCE === 'pluggy' ? 'pluggy' : 'mock';
  const dataDir = path.resolve(process.env.DATA_DIR || 'local-data');
  const dbPath = path.join(dataDir, 'finance.db');
  const isCloudRun = Boolean(process.env.K_SERVICE);
  const port = Number(process.env.PORT || (isCloudRun ? 8080 : 5174));
  const bindHost = (process.env.BIND_HOST || (isCloudRun ? '0.0.0.0' : '127.0.0.1')).trim();
  const appAccessToken = (process.env.APP_ACCESS_TOKEN || '').trim();
  const syncIntervalHours = Math.max(0, Number(process.env.SYNC_INTERVAL_HOURS || 0) || 0);
  const paymentProvider: PaymentProviderKind = process.env.PAYMENT_PROVIDER === 'pluggy' ? 'pluggy' : 'mock';
  const pluggyPaymentsSandbox = process.env.PLUGGY_PAYMENTS_SANDBOX === 'true';
  const paymentDailyLimitCents = Math.max(
    10000,
    Number(process.env.PAYMENT_DAILY_LIMIT_CENTS || 500000) || 500000,
  );
  const pluggyItemIds = (process.env.PLUGGY_ITEM_IDS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const pluggyAuthorizedAt =
    process.env.PLUGGY_AUTHORIZED_AT && /^\d{4}-\d{2}-\d{2}$/.test(process.env.PLUGGY_AUTHORIZED_AT)
      ? process.env.PLUGGY_AUTHORIZED_AT
      : null;

  return {
    dataSource,
    dataDir,
    dbPath,
    port: Number.isFinite(port) && port > 0 ? port : 5174,
    bindHost,
    appAccessToken,
    syncIntervalHours,
    pluggyClientId: (process.env.PLUGGY_CLIENT_ID || '').trim(),
    pluggyClientSecret: (process.env.PLUGGY_CLIENT_SECRET || '').trim(),
    pluggyItemIds,
    pluggyAuthorizedAt,
    paymentProvider,
    pluggyPaymentsSandbox,
    paymentDailyLimitCents,
    thresholds: loadInsightThresholds(),
  };
}
