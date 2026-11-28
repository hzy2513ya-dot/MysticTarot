import { copyFileSync, existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { config } from '../src/config.js';

const input = process.argv[2];
if (!input) {
  console.error('usage: tsx server/scripts/restore.ts <backup.db>');
  process.exit(2);
}
const source = resolve(input);
if (!existsSync(source)) {
  console.error(`backup not found: ${source}`);
  process.exit(2);
}
if (!statSync(source).isFile()) {
  console.error(`not a file: ${source}`);
  process.exit(2);
}

// Refuse to overwrite a non-empty database unless the operator explicitly opts in.
if (existsSync(config.dbPath) && statSync(config.dbPath).size > 0 && process.env.CONFIRM_RESTORE !== 'yes') {
  console.error(`refusing to overwrite ${config.dbPath}; set CONFIRM_RESTORE=yes to continue`);
  process.exit(3);
}

for (const suffix of ['-wal', '-shm']) {
  const sidecar = config.dbPath + suffix;
  if (existsSync(sidecar)) {
    throw new Error(`remove stale sidecar before restore: ${sidecar}`);
  }
}

copyFileSync(source, config.dbPath);
console.log(JSON.stringify({ ok: true, source, target: config.dbPath }));
