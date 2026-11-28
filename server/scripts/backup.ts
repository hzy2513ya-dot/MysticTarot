import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { config } from '../src/config.js';
import { Database } from '../src/db/database.js';

mkdirSync(config.backupDir, { recursive: true });
if (!existsSync(config.dbPath)) {
  throw new Error(`database not found: ${config.dbPath}`);
}
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const target = resolve(config.backupDir, `mystictarot-${stamp}.db`);

const db = new Database(config.dbPath);
try {
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
} finally {
  db.close();
}

copyFileSync(config.dbPath, target);
const size = statSync(target).size;
console.log(JSON.stringify({ ok: true, source: config.dbPath, target, bytes: size }));
