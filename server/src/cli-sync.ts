import { loadConfig, loadEnvIfPresent } from './config.ts';
import { markInterruptedSyncs, openDatabase } from './db/index.ts';
import { MockDataSource } from './sources/mock.ts';
import { PluggyDataSource } from './sources/pluggy.ts';
import { runSync } from './sync/sync.ts';

loadEnvIfPresent();
const config = loadConfig();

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

try {
  const result = await runSync(db, source, {
    trigger: 'cli',
    thresholds: config.thresholds,
    authorizedAt: config.pluggyAuthorizedAt,
    dataDir: config.dataDir,
  });
  console.log(
    `Sincronização (${config.dataSource}) finalizada: status=${result.status}, novas=${result.summary?.added ?? 0}, atualizadas=${result.summary?.updated ?? 0}, avisos=${result.warnings.length}`,
  );
  for (const w of result.warnings) console.warn(`  - ${w}`);
  if (result.error) {
    console.error(result.error);
    process.exitCode = 1;
  }
} finally {
  db.close();
}
