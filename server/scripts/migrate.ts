import { config } from '../src/config.js';
import { Database } from '../src/db/database.js';

const db = new Database(config.dbPath);
try {
  const rows = db.all<{ version: string }>('SELECT version FROM schema_migrations ORDER BY version');
  console.log(`database: ${config.dbPath}`);
  console.log(`migrations: ${rows.map((row) => row.version).join(', ') || '(none)'}`);
} finally {
  db.close();
}
