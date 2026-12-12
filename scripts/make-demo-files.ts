// Generates the fictional sample import files in demo-data/ and copies the downloadable ones to public/samples/.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as XLSX from 'xlsx';
import { demoCatalog } from './lib/demo-catalog.ts';

const header = ['Medicine Name', 'Generic Name', 'Strength', 'Pack Size', 'Manufacturer', 'SKU', 'Quantity', 'MRP'];
const cat = demoCatalog();
// The sample upload changes the demo stock visibly: some quantities differ, 5 new items are added.
const rows = cat.slice(0, 80).map((i, n) => [i.name, i.composition, i.strength, i.pack, i.manufacturer, i.sku, n % 7 === 0 ? 0 : (i.quantity ?? 25) + 5, i.mrp]);
rows.push(
  ['Cefixime', 'Cefixime', '200 mg', '10 tablets', 'Demo Pharma Labs', 'DEMO-NEW-01', 30, '109.00'],
  ['Fexofenadine', 'Fexofenadine Hydrochloride', '120 mg', '10 tablets', 'Demo Pharma Labs', 'DEMO-NEW-02', 18, '186.50'],
  ['Rabeprazole', 'Rabeprazole Sodium', '20 mg', '15 tablets', 'Example Healthcare (fictional)', 'DEMO-NEW-03', 4, '142.00'],
  ['Nimesulide Gel (sample)', 'Nimesulide', '1% w/w', '30 g', 'Demo Pharma Labs', 'DEMO-NEW-04', 12, '95.00'],
  ['पैरासिटामोल (हिंदी नाम उदाहरण)', 'Paracetamol', '500 mg', '15 tablets', 'Demo Pharma Labs', 'DEMO-NEW-05', 50, '32.00'],
);
const csvEsc = (v: unknown) => {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const toCsv = (r: unknown[][]) => '\uFEFF' + r.map((x) => x.map(csvEsc).join(',')).join('\r\n') + '\r\n';

const demo = resolve(process.cwd(), 'demo-data');
const pub = resolve(process.cwd(), 'public', 'samples');
mkdirSync(demo, { recursive: true });
mkdirSync(pub, { recursive: true });

const sample = toCsv([header, ...rows]);
writeFileSync(resolve(demo, 'sample-inventory.csv'), sample);
writeFileSync(resolve(pub, 'sample-inventory.csv'), sample);

// XLSX with two sheets (worksheet selection) and billing-style header aliases on the second sheet.
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([header, ...rows]), 'Stock');
XLSX.utils.book_append_sheet(
  wb,
  XLSX.utils.aoa_to_sheet([
    ['Item Description', 'Composition', 'Strength', 'Packing', 'Company', 'Item Code', 'Closing Stock', 'Retail Price'],
    ...rows.slice(0, 20),
  ]),
  'Billing export',
);
const xbuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
writeFileSync(resolve(demo, 'sample-inventory.xlsx'), xbuf);
writeFileSync(resolve(pub, 'sample-inventory.xlsx'), xbuf);

// Invalid fixture: missing name, negative and decimal quantities, bad price, formula cell, over-long text.
const invalid = toCsv([
  header,
  ['', 'Paracetamol', '500 mg', '10 tablets', 'Demo Pharma Labs', 'BAD-01', 10, '20'],
  ['Valid Row Medicine', 'Test', '5 mg', '10 tablets', 'Demo Pharma Labs', 'BAD-02', -5, '20'],
  ['Decimal Qty Medicine', 'Test', '5 mg', '10 tablets', 'Demo Pharma Labs', 'BAD-03', '2.5', '20'],
  ['Bad Price Medicine', 'Test', '5 mg', '10 tablets', 'Demo Pharma Labs', 'BAD-04', 10, 'abc'],
  ['=HYPERLINK("http://example.invalid","click")', 'Test', '5 mg', '10 tablets', 'Demo Pharma Labs', 'BAD-05', 10, '20'],
  ['X'.repeat(250), 'Test', '5 mg', '10 tablets', 'Demo Pharma Labs', 'BAD-06', 10, '20'],
  ['Good Medicine In Invalid File', 'Test', '5 mg', '10 tablets', 'Demo Pharma Labs', 'GOOD-01', 10, '20'],
]);
writeFileSync(resolve(demo, 'invalid-inventory.csv'), invalid);

const dup = toCsv([
  header,
  ['Paracetamol', 'Paracetamol', '500 mg', '10 tablets', 'Demo Pharma Labs', 'DUP-01', 10, '20'],
  ['Paracetamol', 'Paracetamol', '500 mg', '10 tablets', 'Demo Pharma Labs', 'DUP-01', 12, '20'],
  ['Cetirizine', 'Cetirizine', '10 mg', '10 tablets', 'Demo Pharma Labs', '', 10, '15'],
  ['Cetirizine', 'Cetirizine', '10 mg', '10 tablets', 'Demo Pharma Labs', '', 11, '15'],
  ['Cetirizine', 'Cetirizine', '5 mg', '10 tablets', 'Demo Pharma Labs', '', 11, '12'],
  ['Unique Item', 'Test', '1 mg', '10 tablets', 'Demo Pharma Labs', 'UNIQ-01', 3, '9'],
]);
writeFileSync(resolve(demo, 'duplicate-inventory.csv'), dup);
console.log(`[demo-files] wrote sample (${rows.length} rows), xlsx (2 sheets), invalid and duplicate fixtures to demo-data/ and public/samples/`);
