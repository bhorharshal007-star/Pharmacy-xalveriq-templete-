import type { Db } from '../../worker/lib/db.ts';
import { nowIso, addDays } from '../../worker/lib/time.ts';
import { newId } from '../../worker/lib/crypto.ts';
import { publishDraft } from '../../worker/services/publish.ts';
import { DEMO_PROFILE, demoCatalog } from './demo-catalog.ts';
import { createStore, createUser, insertItems } from './provision.ts';

/** Local-only demo credentials. Users are flagged is_demo=1 and are refused by the server in production mode. */
export const DEMO_USERS = {
  owner: { email: 'owner@demo.local', password: 'DemoOwner#2026' },
  staff: { email: 'staff@demo.local', password: 'DemoStaff#2026' },
  storeBOwner: { email: 'owner-b@demo.local', password: 'DemoOwnerB#2026' },
  admin: { email: 'admin@demo.local', password: 'DemoAdmin#2026' },
};
export const DEMO_SLUG = 'sharma-medical-store-demo';
export const FIXTURE_B_SLUG = 'isolation-fixture-store';

export async function seedDemo(db: Db, now = new Date()) {
  const t0 = addDays(now, -9);
  const at0 = nowIso(t0);
  const storeA = await createStore(db, { slug: DEMO_SLUG, isDemo: true, profile: { ...DEMO_PROFILE, public_url: 'http://localhost:8787/' } }, at0);
  await db.batch([
    {
      sql: `INSERT INTO licences (id, pharmacy_id, licence_number, licence_type, holder_name, premises, authority, valid_until, status_note, is_public, updated_at)
            VALUES (?, ?, 'DEMO-NOT-A-LICENCE-20B', 'Retail drug licence (Form 20)', 'Demo Proprietor (fictional)', '12 Example Market Road (fictional)', 'Placeholder — licensing authority to be entered by owner', NULL, 'Demonstration placeholder — not a real licence', 1, ?),
                   (?, ?, 'DEMO-NOT-A-LICENCE-21B', 'Retail drug licence (Form 21)', 'Demo Proprietor (fictional)', '12 Example Market Road (fictional)', 'Placeholder — licensing authority to be entered by owner', NULL, 'Demonstration placeholder — not a real licence', 1, ?)`,
      params: [newId(), storeA, at0, newId(), storeA, at0],
    },
    {
      sql: `INSERT INTO pharmacists (id, pharmacy_id, name, registration_number, registration_authority, qualification, is_public, updated_at)
            VALUES (?, ?, 'Demo Pharmacist (fictional)', 'DEMO-REG-0000', 'Placeholder — pharmacy council to be entered by owner', 'D.Pharm (sample)', 1, ?)`,
      params: [newId(), storeA, at0],
    },
  ]);
  const owner = await createUser(db, { ...DEMO_USERS.owner, displayName: 'Demo Owner', isDemo: true, pharmacyId: storeA, role: 'owner' }, at0);
  await createUser(
    db,
    { ...DEMO_USERS.staff, displayName: 'Demo Staff', isDemo: true, pharmacyId: storeA, role: 'staff', permissions: ['inventory_edit', 'import'] },
    at0,
  );
  await db.run("INSERT INTO store_policy(pharmacy_id,plan_id,kind) VALUES (?,'professional','retail')",[storeA]);
  const catalog = demoCatalog();
  await insertItems(db, storeA, catalog, 10, at0);
  // Illustrative pack prices only for this fictional retail fixture.
  await db.run('UPDATE inventory_items SET selling_paise=CAST(mrp_paise*0.92 AS INTEGER) WHERE pharmacy_id=? AND mrp_paise IS NOT NULL',[storeA]);
  // Sample history: a genuine publication 9 days ago, a small edit, then a second publication 2 days ago.
  let rev = (await db.first<{ draft_revision: number }>('SELECT draft_revision FROM pharmacies WHERE id = ?', [storeA]))!.draft_revision;
  const pub1 = await publishDraft(db, { pharmacyId: storeA, userId: owner, expectedRevision: rev, expectedPublicationId: null, note: 'Initial demo stock list', at: at0 });
  const at1 = nowIso(addDays(now, -2));
  await db.batch([
    { sql: `UPDATE inventory_items SET quantity = 0, availability = 'out_of_stock', updated_at = ? WHERE pharmacy_id = ? AND sku IN ('DEMO-0003','DEMO-0010')`, params: [at1, storeA] },
    { sql: 'UPDATE pharmacies SET draft_revision = draft_revision + 1 WHERE id = ?', params: [storeA] },
  ]);
  rev++;
  await publishDraft(db, { pharmacyId: storeA, userId: owner, expectedRevision: rev, expectedPublicationId: pub1, note: 'Weekly update (sample)', at: at1 });

  // Isolation fixture: a second fictional store with its own owner and private draft.
  const storeB = await createStore(
    db,
    { slug: FIXTURE_B_SLUG, isDemo: true, profile: { business_name: 'Fixture Store B — Demonstration', city: 'Test City', state: 'Uttar Pradesh', private_notes: undefined } },
    at0,
  );
  await db.run(`UPDATE profiles SET private_notes = 'PRIVATE-B-NOTE: must never appear publicly' WHERE pharmacy_id = ?`, [storeB]);
  const ownerB = await createUser(db, { ...DEMO_USERS.storeBOwner, displayName: 'Fixture Owner B', isDemo: true, pharmacyId: storeB, role: 'owner' }, at0);
  await insertItems(
    db,
    storeB,
    [
      { sku: 'B-0001', name: 'Fixture Store B Paracetamol', composition: 'Paracetamol', strength: '500 mg', pack: '10 tablets', form: 'Tablet', manufacturer: 'Demo Pharma Labs', quantity: 40, mrp: '20.00' },
      { sku: 'B-0002', name: 'Fixture Store B Cetirizine', composition: 'Cetirizine', strength: '10 mg', pack: '10 tablets', form: 'Tablet', manufacturer: 'Demo Pharma Labs', quantity: 5, mrp: '18.50' },
    ],
    10,
    at0,
  );
  const revB = (await db.first<{ draft_revision: number }>('SELECT draft_revision FROM pharmacies WHERE id = ?', [storeB]))!.draft_revision;
  await publishDraft(db, { pharmacyId: storeB, userId: ownerB, expectedRevision: revB, expectedPublicationId: null, note: 'Fixture B publication', at: at0 });
  // A private, unpublished draft item in store B (must never leak).
  await insertItems(db, storeB, [{ sku: 'B-SECRET', name: 'UNPUBLISHED-B-DRAFT-ITEM', composition: '', strength: '', pack: '', form: 'Tablet', manufacturer: '', quantity: 1, mrp: '1' }], 10, at0);
  const hospital = await createStore(db,{slug:'sample-hospital',isDemo:true,profile:{
    business_name:'Sample Hospital Pharmacy — Demo', business_name_hi:'नमूना अस्पताल फ़ार्मेसी — डेमो',
    address_line:'Example Campus · East Wing',city:'Sample Nagar',hours:DEMO_PROFILE.hours
  }},at0);
  await db.run("INSERT INTO store_policy(pharmacy_id,plan_id,kind,counter,require_prices) VALUES (?,'enterprise','hospital','East Wing · Counter A',1)",[hospital]);
  const sample = catalog.filter(r=>r.sku.startsWith('SAMPLE-'));
  await insertItems(db,hospital,sample,10,at0);
  for (const row of sample) await db.run("INSERT INTO disclosure_drafts VALUES (?,?,?,?,'pack',?)",[hospital,row.sku,1200,1450,at1.slice(0,10)]);
  const revision = (await db.first<{draft_revision:number}>('SELECT draft_revision FROM pharmacies WHERE id=?',[hospital]))!.draft_revision;
  await publishDraft(db,{pharmacyId:hospital,userId:null,expectedRevision:revision,expectedPublicationId:null,note:'Fictional counter sample',at:at1});
  const admin = await createUser(db, { ...DEMO_USERS.admin, displayName: 'Xalveriq Demo Administrator', isDemo: true, pharmacyId: storeA, role: 'owner' }, at0);
  await db.batch([
    { sql: 'UPDATE users SET platform_admin=1 WHERE id=?', params: [admin] },
    { sql: "INSERT INTO memberships (user_id,pharmacy_id,role,permissions,created_at) VALUES (?,?,'owner','[]',?)", params: [admin,hospital,at0] },
  ]);
  return { storeA, storeB, owner, ownerB, itemCount: catalog.length };
}
