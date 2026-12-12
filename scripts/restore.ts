import { copyFileSync, existsSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { dbPath, loadDotEnv } from '../server/config.ts';

loadDotEnv();
const src = process.argv[2];
if (!src || !existsSync(src)) {
  console.error('Usage: npm run db:restore -- <path-to-backup.db>   (stop the server first)');
  process.exit(1);
}
let valid: boolean;
try {
  const check = new DatabaseSync(src, { readOnly: true });
  const ok = check.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
  const hasTables = check.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name IN ('pharmacies','inventory_items','d1_migrations')").get() as { n: number };
  check.close();
  valid = ok.integrity_check === 'ok' && hasTables.n === 3;
} catch {
  valid = false;
}
if (!valid) {
  console.error('[restore] refused: file is not a valid pharmacy database backup');
  process.exit(2);
}
const target = dbPath();
if (existsSync(target)) {
  const safety = `${target}.before-restore-${Date.now()}`;
  copyFileSync(target, safety);
  console.log(`[restore] previous database kept at ${safety}`);
}
for (const suffix of ['-wal', '-shm']) if (existsSync(target + suffix)) rmSync(target + suffix);
copyFileSync(src, target);
console.log(`[restore] restored ${src} -> ${target}`);
