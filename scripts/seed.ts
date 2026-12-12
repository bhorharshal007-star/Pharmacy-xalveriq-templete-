import { openSqlite } from '../server/sqlite-adapter.ts';
import { dbPath } from '../server/config.ts';
import { migrate } from './lib/migrations.ts';
import { seedDemo, DEMO_SLUG } from './lib/seed-demo.ts';
import { assertDemoMode } from './lib/guard.ts';

assertDemoMode('db:seed');
const { db, raw } = openSqlite(dbPath());
migrate(raw);
const exists = raw.prepare('SELECT 1 FROM pharmacies WHERE slug = ?').get(DEMO_SLUG);
if (exists) {
  console.log('[seed] demo data already present; run `npm run db:reset` to start over.');
} else {
  const r = await seedDemo(db);
  console.log(`[seed] demo store "${DEMO_SLUG}" with ${r.itemCount} fictional items, 2 publications; isolation fixture store B created.`);
  console.log('[seed] demo logins are listed in README.md (local demo only; refused in production).');
}
raw.close();
