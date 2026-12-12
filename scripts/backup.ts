import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { openSqlite } from '../server/sqlite-adapter.ts';
import { dbPath, loadDotEnv } from '../server/config.ts';

loadDotEnv();
const dir = resolve(process.cwd(), 'backups');
mkdirSync(dir, { recursive: true });
const out = resolve(dir, `pharmacy-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
const { raw } = openSqlite(dbPath());
// VACUUM INTO writes a consistent snapshot even while the server is running.
raw.prepare('VACUUM INTO ?').run(out);
raw.close();
console.log(`[backup] wrote ${out}`);
