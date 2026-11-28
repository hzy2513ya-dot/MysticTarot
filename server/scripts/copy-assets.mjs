import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const source = resolve('server/src/db/migrations');
const target = resolve('dist/server/src/db/migrations');

if (!existsSync(source)) {
  throw new Error(`migrations directory not found: ${source}`);
}
mkdirSync(dirname(target), { recursive: true });
cpSync(source, target, { recursive: true, force: true });
console.log(`copied migrations -> ${target}`);
