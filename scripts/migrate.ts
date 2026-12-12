import { openSqlite } from '../server/sqlite-adapter.ts';
import { dbPath, loadDotEnv } from '../server/config.ts';
import { migrate } from './lib/migrations.ts';

loadDotEnv();
const path = dbPath();
const { raw } = openSqlite(path);
const applied = migrate(raw);
console.log(applied.length ? `[migrate] ${path}: applied ${applied.join(', ')}` : `[migrate] ${path}: already up to date`);
raw.close();
