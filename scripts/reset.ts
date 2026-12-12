import { existsSync, rmSync } from 'node:fs';
import { openSqlite } from '../server/sqlite-adapter.ts';
import { dbPath } from '../server/config.ts';
import { migrate } from './lib/migrations.ts';
import { seedDemo } from './lib/seed-demo.ts';
import { assertDemoMode } from './lib/guard.ts';

assertDemoMode('db:reset');
const path = dbPath();
if (!/\.data[\\/][^\\/]+\.db$/.test(path) && !process.argv.includes('--force-path')) {
  console.error(`[refused] reset only deletes databases inside .data/ (got ${path}).`);
  process.exit(2);
}
for (const suffix of ['', '-wal', '-shm']) if (existsSync(path + suffix)) rmSync(path + suffix);
const { db, raw } = openSqlite(path);
migrate(raw);
const r = await seedDemo(db);
console.log(`[reset] fresh demo database at ${path} (${r.itemCount} items). Stop and restart the server if it was running.`);
raw.close();
