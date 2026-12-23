import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

if (fs.existsSync('.env')) {
  process.loadEnvFile('.env');
}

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
checks.push({
  name: 'DATA_SOURCE',
  ok: source === 'mock' || source === 'pluggy',
  detail: source,
});

if (source === 'pluggy') {
  const hasCreds = Boolean(process.env.PLUGGY_CLIENT_ID && process.env.PLUGGY_CLIENT_SECRET);
  const hasItems = Boolean((process.env.PLUGGY_ITEM_IDS || '').trim());
  checks.push({
    name: 'Credenciais Pluggy',
    ok: hasCreds && hasItems,
    detail: hasCreds && hasItems ? 'Configuradas' : 'Faltam PLUGGY_CLIENT_ID, SECRET ou ITEM_IDS',
  });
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
  name: 'Segurança de rede',
  ok: bindHost === '127.0.0.1' || bindHost === 'localhost' || token.length >= 24,
  detail:
    bindHost === '127.0.0.1' || bindHost === 'localhost'
      ? `Local (${bindHost})`
      : token.length >= 24
        ? `LAN (${bindHost}) protegida por APP_ACCESS_TOKEN`
        : `PERIGO: BIND_HOST=${bindHost} sem APP_ACCESS_TOKEN >= 24 chars`,
});

const dataDir = path.resolve(process.env.DATA_DIR || 'local-data');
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

let failed = false;
for (const c of checks) {
  const icon = c.ok ? 'OK' : 'FALHA';
  if (!c.ok) failed = true;
  console.log(`[${icon}] ${c.name}: ${c.detail}`);
}
process.exit(failed ? 1 : 0);
