import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

if (fs.existsSync('.env')) {
  process.loadEnvFile('.env');
}

const live = process.argv.includes('--live');
const checks = [];
const [major, minor] = process.versions.node.split('.').map(Number);
checks.push({
  name: 'Node.js',
  ok: major > 22 || (major === 22 && minor >= 18),
  detail: `v${process.versions.node} (mínimo >= 22.18)`,
});

const source = process.env.DATA_SOURCE || 'mock';
const bindHost = process.env.BIND_HOST || '127.0.0.1';
const token = process.env.APP_ACCESS_TOKEN || '';
const dataDir = path.resolve(process.env.DATA_DIR || 'local-data');
const defaultDataDir = path.resolve('local-data');
const paymentProvider = process.env.PAYMENT_PROVIDER || 'mock';
const paymentsSandbox = process.env.PLUGGY_PAYMENTS_SANDBOX === 'true';

const hasPluggyCreds = Boolean(process.env.PLUGGY_CLIENT_ID && process.env.PLUGGY_CLIENT_SECRET);
const itemIds = (process.env.PLUGGY_ITEM_IDS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

checks.push({
  name: 'DATA_SOURCE',
  ok: source === 'mock' || source === 'pluggy',
  detail: source,
});

if (source === 'pluggy') {
  checks.push({
    name: 'Credenciais Pluggy',
    ok: hasPluggyCreds && itemIds.length > 0,
    detail:
      hasPluggyCreds && itemIds.length > 0
        ? `Configuradas (${itemIds.length} itemId${itemIds.length > 1 ? 's' : ''})`
        : 'Faltam PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET ou PLUGGY_ITEM_IDS',
  });
  if (dataDir === defaultDataDir) {
    checks.push({
      name: 'Isolamento DATA_DIR',
      ok: true,
      warn: true,
      detail: 'Recomendado usar DATA_DIR=local-data/real com DATA_SOURCE=pluggy para não misturar dados mock',
    });
  } else {
    checks.push({
      name: 'Isolamento DATA_DIR',
      ok: true,
      detail: dataDir,
    });
  }
  const authAt = process.env.PLUGGY_AUTHORIZED_AT;
  if (authAt && /^\d{4}-\d{2}-\d{2}$/.test(authAt)) {
    const days = Math.floor((Date.now() - Date.parse(`${authAt}T00:00:00Z`)) / 86_400_000);
    checks.push({
      name: 'Validade Meu Pluggy',
      ok: days < 335,
      detail: `${Math.max(0, 365 - days)} dias restantes`,
    });
  }
}

checks.push({
  name: 'PAYMENT_PROVIDER',
  ok:
    (paymentProvider === 'mock' || paymentProvider === 'pluggy') &&
    (paymentProvider !== 'pluggy' || hasPluggyCreds),
  detail:
    paymentProvider === 'pluggy'
      ? hasPluggyCreds
        ? `pluggy (${paymentsSandbox ? 'sandbox' : 'produção'})`
        : 'pluggy sem PLUGGY_CLIENT_ID / PLUGGY_CLIENT_SECRET'
      : paymentProvider === 'mock'
        ? 'mock (local/simulado)'
        : `inválido: ${paymentProvider}`,
});

checks.push({
  name: 'Segurança de rede',
  ok: bindHost === '127.0.0.1' || bindHost === 'localhost' || token.length >= 24,
  detail:
    bindHost === '127.0.0.1' || bindHost === 'localhost'
      ? `Local (${bindHost})`
      : token.length >= 24
        ? `LAN (${bindHost}) protegida por APP_ACCESS_TOKEN`
        : `PERIGO: BIND_HOST=${bindHost} sem APP_ACCESS_TOKEN >= 24 chars`,
});

const customCats = [
  path.join(dataDir, 'custom-categories.json'),
  path.resolve('local-data/custom-categories.json'),
].find((p) => fs.existsSync(p));
if (customCats) {
  try {
    const parsed = JSON.parse(fs.readFileSync(customCats, 'utf8'));
    checks.push({
      name: 'custom-categories.json',
      ok: Array.isArray(parsed),
      detail: Array.isArray(parsed) ? `${parsed.length} entradas` : 'Deve ser um array JSON',
    });
  } catch (err) {
    checks.push({
      name: 'custom-categories.json',
      ok: false,
      detail: `JSON inválido: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
} else {
  checks.push({ name: 'custom-categories.json', ok: true, detail: 'Opcional (não configurado)' });
}

const dbPath = path.join(dataDir, 'finance.db');
if (fs.existsSync(dbPath)) {
  try {
    const db = new Database(dbPath, { readonly: true });
    const row = db.pragma('integrity_check', { simple: true });
    const version = db.pragma('user_version', { simple: true });
    db.close();
    checks.push({
      name: 'SQLite',
      ok: row === 'ok',
      detail: `${dbPath} (schema v${version}, integrity=${row})`,
    });
  } catch (err) {
    checks.push({ name: 'SQLite', ok: false, detail: err instanceof Error ? err.message : String(err) });
  }
} else {
  checks.push({ name: 'SQLite', ok: true, detail: `Será criado em ${dbPath} ao iniciar` });
}

if (live) {
  if (source !== 'pluggy' || !hasPluggyCreds || itemIds.length === 0) {
    checks.push({
      name: 'Pluggy (--live)',
      ok: false,
      detail:
        'Defina DATA_SOURCE=pluggy, PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET e PLUGGY_ITEM_IDS para testar ao vivo',
    });
  } else {
    try {
      const { PluggyClient } = await import('pluggy-sdk');
      const client = new PluggyClient({
        clientId: (process.env.PLUGGY_CLIENT_ID || '').trim(),
        clientSecret: (process.env.PLUGGY_CLIENT_SECRET || '').trim(),
      });
      for (const itemId of itemIds) {
        try {
          const item = await client.fetchItem(itemId);
          const lastUpdated =
            item.lastUpdatedAt instanceof Date
              ? item.lastUpdatedAt.toISOString()
              : (item.lastUpdatedAt ?? 'n/d');
          const consent =
            item.consentExpiresAt instanceof Date
              ? item.consentExpiresAt.toISOString().slice(0, 10)
              : (item.consentExpiresAt ?? 'n/d');
          const status = item.status ?? 'UNKNOWN';
          const ok = status === 'UPDATED' || status === 'UPDATING';
          checks.push({
            name: `Item ${itemId.slice(0, 8)}…`,
            ok,
            warn: !ok,
            detail: `conector=${item.connector?.name ?? 'n/d'}, status=${status}, atualizado=${lastUpdated}, expira=${consent}`,
          });
        } catch (err) {
          checks.push({
            name: `Item ${itemId.slice(0, 8)}…`,
            ok: false,
            detail: err instanceof Error ? err.message.slice(0, 160) : String(err),
          });
        }
      }
    } catch (err) {
      checks.push({
        name: 'Pluggy (--live)',
        ok: false,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }
}

let failed = false;
for (const c of checks) {
  const icon = !c.ok ? 'FALHA' : c.warn ? 'AVISO' : 'OK';
  if (!c.ok) failed = true;
  console.log(`[${icon}] ${c.name}: ${c.detail}`);
}
process.exit(failed ? 1 : 0);
