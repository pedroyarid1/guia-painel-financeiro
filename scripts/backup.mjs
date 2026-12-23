import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

if (fs.existsSync('.env')) {
  process.loadEnvFile('.env');
}

const dataDir = path.resolve(process.env.DATA_DIR || 'local-data');
const backupDir = path.resolve(process.env.BACKUP_DIR || path.join(dataDir, 'backups'));
const passphrase = process.env.BACKUP_PASSPHRASE || '';
const KEEP = 30;

const dbPath = path.join(dataDir, 'finance.db');
if (!fs.existsSync(dbPath)) {
  console.error(`Banco não encontrado em ${dbPath}. Rode o servidor uma vez antes do backup.`);
  process.exit(1);
}

fs.mkdirSync(backupDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const workDir = path.join(backupDir, `painel-${stamp}`);
fs.mkdirSync(workDir, { recursive: true });

function encryptFile(srcPath, destPath, secret) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(secret, salt, 32);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plain = fs.readFileSync(srcPath);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  fs.writeFileSync(destPath, Buffer.concat([Buffer.from('PFB1'), salt, iv, tag, encrypted]));
  fs.unlinkSync(srcPath);
}

const destDb = path.join(workDir, 'finance.db');
const db = new Database(dbPath, { readonly: true });
try {
  await db.backup(destDb);
} finally {
  db.close();
}

for (const name of fs.readdirSync(dataDir)) {
  if (!name.endsWith('.json')) continue;
  fs.copyFileSync(path.join(dataDir, name), path.join(workDir, name));
}

if (passphrase) {
  for (const name of fs.readdirSync(workDir)) {
    const p = path.join(workDir, name);
    encryptFile(p, `${p}.enc`, passphrase);
  }
}

const entries = fs
  .readdirSync(backupDir, { withFileTypes: true })
  .filter((e) => e.isDirectory() && e.name.startsWith('painel-'))
  .map((e) => e.name)
  .sort()
  .reverse();

for (const old of entries.slice(KEEP)) {
  fs.rmSync(path.join(backupDir, old), { recursive: true, force: true });
}

console.log(
  `Backup criado em ${workDir}${passphrase ? ' (criptografado com AES-256-GCM)' : ''}. Mantendo até ${KEEP} backups.`,
);
