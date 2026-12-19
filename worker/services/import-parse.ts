// Spreadsheet parsing and row validation for inventory imports.
// Libraries: PapaParse (CSV, MIT), fflate (ZIP inspection, MIT), SheetJS CE 0.20.3 from the official CDN (Apache-2.0).
import Papa from 'papaparse';
import { unzipSync } from 'fflate';
import * as XLSX from 'xlsx';
import { autoSku, normaliseSku, SKU_RE, MAX_MRP_PAISE, MAX_QUANTITY, buildSearchText } from './inventory.ts';
import { ApiError } from '../lib/http.ts';

export const IMPORT_LIMITS = {
  maxFileBytes: 5 * 1024 * 1024, // uploaded (compressed) size
  maxUncompressedBytes: 30 * 1024 * 1024, // total XLSX decompressed size (zip-bomb guard)
  maxZipEntries: 500,
  maxRows: 10_000,
  maxColumns: 40,
  maxCellChars: 500,
  maxSheets: 20,
} as const;

export const FIELDS = ['name', 'composition', 'strength', 'pack', 'form', 'manufacturer', 'sku', 'quantity', 'mrp'] as const;
export type Field = (typeof FIELDS)[number];
export type Mapping = Partial<Record<Field, string | null>>; // field -> header text

export const FIELD_ALIASES: Record<Field, string[]> = {
  name: ['medicine name', 'product', 'item name', 'product name', 'item description', 'item', 'medicine', 'drug name', 'description', 'name'],
  composition: ['generic name', 'composition', 'generic', 'salt', 'salt composition', 'content', 'molecule'],
  strength: ['strength', 'potency', 'dose strength'],
  pack: ['pack size', 'pack', 'packing', 'pack size unit', 'unit', 'pack qty'],
  form: ['dosage form', 'form', 'type', 'item type'],
  manufacturer: ['manufacturer', 'company', 'mfr', 'mfg', 'marketed by', 'company name', 'mfg name'],
  sku: ['sku', 'item code', 'product code', 'code', 'barcode', 'item id'],
  quantity: ['quantity', 'qty', 'stock', 'closing stock', 'available qty', 'balance', 'balance qty', 'closing qty', 'available', 'stock qty'],
  mrp: ['mrp', 'retail price', 'price', 'mrp rs', 'mrp inr', 'rate', 'selling price'],
};
const normHeader = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export interface ParsedRow {
  rowNumber: number; // 1-based spreadsheet row number
  cells: string[];
  formulaCols: number[];
}
export interface ParsedSheet {
  name: string;
  headers: string[];
  rows: ParsedRow[];
}

function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '');
  } catch {
    // Many Indian billing tools export Windows-1252 CSV.
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

function finaliseSheet(name: string, matrix: { cells: string[]; formulaCols: number[]; rowNumber: number }[]): ParsedSheet {
  const firstIdx = matrix.findIndex((r) => r.cells.some((c) => c.trim() !== ''));
  if (firstIdx === -1) return { name, headers: [], rows: [] };
  const headers = matrix[firstIdx].cells.map((c) => c.trim());
  if (headers.length > IMPORT_LIMITS.maxColumns)
    throw new ApiError(400, 'too_many_columns', `Sheet "${name}" has more than ${IMPORT_LIMITS.maxColumns} columns`);
  const rows = matrix.slice(firstIdx + 1).filter((r) => r.cells.some((c) => c.trim() !== ''));
  if (rows.length > IMPORT_LIMITS.maxRows)
    throw new ApiError(400, 'too_many_rows', `The file has more than ${IMPORT_LIMITS.maxRows} data rows. Split it into smaller files.`);
  return { name, headers, rows };
}

export function parseCsv(bytes: Uint8Array): ParsedSheet[] {
  const text = decodeText(bytes);
  // eslint-disable-next-line no-control-regex -- deliberately detecting NUL bytes in binary uploads
  if (/\u0000/.test(text)) throw new ApiError(400, 'invalid_file', 'This does not look like a text CSV file');
  const res = Papa.parse<string[]>(text, { skipEmptyLines: 'greedy', preview: IMPORT_LIMITS.maxRows + 5 });
  const fatal = res.errors.find((e) => e.type === 'Quotes');
  if (fatal) throw new ApiError(400, 'invalid_csv', `CSV quoting error near row ${(fatal.row ?? 0) + 1}`);
  const matrix = res.data.map((cells, i) => ({
    rowNumber: i + 1,
    cells: cells.map((c) => String(c ?? '')),
    // In CSV a leading "=" means the cell was a spreadsheet formula; we never evaluate it.
    formulaCols: cells.map((c, j) => (/^\s*=/.test(String(c)) ? j : -1)).filter((j) => j >= 0),
  }));
  return [finaliseSheet('CSV', matrix)];
}

export function inspectXlsxZip(bytes: Uint8Array): void {
  if (!(bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04))
    throw new ApiError(400, 'invalid_file', 'This is not a valid .xlsx workbook');
  let total = 0;
  let count = 0;
  let hasWorkbook = false;
  try {
    unzipSync(bytes, {
      filter(file) {
        count++;
        total += file.originalSize;
        const n = file.name.toLowerCase();
        if (n === 'xl/workbook.xml') hasWorkbook = true;
        if (n.includes('vbaproject.bin')) throw new ApiError(400, 'macros_not_allowed', 'Workbooks with macros are not accepted');
        if (n.startsWith('xl/externallinks/'))
          throw new ApiError(400, 'external_links_not_allowed', 'Workbooks with external links are not accepted');
        return false; // inspect only; never decompress here
      },
    });
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(400, 'invalid_file', 'The workbook could not be read (corrupt ZIP container)');
  }
  if (count > IMPORT_LIMITS.maxZipEntries) throw new ApiError(400, 'invalid_file', 'Workbook contains too many parts');
  if (total > IMPORT_LIMITS.maxUncompressedBytes)
    throw new ApiError(400, 'file_too_large', 'Workbook expands to more than 30 MB; export a smaller file');
  if (!hasWorkbook) throw new ApiError(400, 'invalid_file', 'Only .xlsx workbooks are supported (not .xls, .xlsb or .xlsm)');
}

export function parseXlsx(bytes: Uint8Array): ParsedSheet[] {
  inspectXlsxZip(bytes);
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(bytes, {
      type: 'array',
      cellFormula: true,
      cellHTML: false,
      cellStyles: false,
      bookVBA: false,
      sheetRows: IMPORT_LIMITS.maxRows + 5,
    });
  } catch {
    throw new ApiError(400, 'invalid_file', 'The workbook could not be read');
  }
  if (wb.SheetNames.length > IMPORT_LIMITS.maxSheets) throw new ApiError(400, 'invalid_file', 'Too many worksheets');
  return wb.SheetNames.map((name) => {
    const ws = wb.Sheets[name];
    const ref = ws?.['!ref'];
    if (!ws || !ref) return { name, headers: [], rows: [] };
    const range = XLSX.utils.decode_range(ref);
    if (range.e.c - range.s.c + 1 > IMPORT_LIMITS.maxColumns)
      throw new ApiError(400, 'too_many_columns', `Sheet "${name}" has more than ${IMPORT_LIMITS.maxColumns} columns`);
    const matrix: { cells: string[]; formulaCols: number[]; rowNumber: number }[] = [];
    for (let r = range.s.r; r <= range.e.r; r++) {
      const cells: string[] = [];
      const formulaCols: number[] = [];
      for (let c = range.s.c; c <= range.e.c; c++) {
        const cell = ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
        if (!cell) {
          cells.push('');
          continue;
        }
        if (cell.f) formulaCols.push(c - range.s.c);
        let v: string;
        if (cell.t === 'n' || cell.t === 'b') v = String(cell.v);
        else if (cell.t === 'e') v = '';
        else v = String(cell.w ?? cell.v ?? '');
        cells.push(v);
      }
      matrix.push({ cells, formulaCols, rowNumber: r + 1 });
    }
    return finaliseSheet(name, matrix);
  });
}

export function detectFileType(fileName: string): 'csv' | 'xlsx' {
  const n = fileName.toLowerCase();
  if (n.endsWith('.csv')) return 'csv';
  if (n.endsWith('.xlsx')) return 'xlsx';
  throw new ApiError(400, 'unsupported_type', 'Upload a .csv or .xlsx file (not .xls, .xlsm or other formats)');
}

export function autoMapping(headers: string[]): Mapping {
  const mapping: Mapping = {};
  const used = new Set<number>();
  for (const field of FIELDS) {
    for (const alias of FIELD_ALIASES[field]) {
      const idx = headers.findIndex((h, i) => !used.has(i) && normHeader(h) === alias);
      if (idx >= 0) {
        mapping[field] = headers[idx];
        used.add(idx);
        break;
      }
    }
    if (!(field in mapping)) mapping[field] = null;
  }
  return mapping;
}

export interface NormalisedRow {
  rowNumber: number;
  sku: string;
  name: string;
  composition: string | null;
  strength: string | null;
  pack: string | null;
  form: string | null;
  manufacturer: string | null;
  quantity: number | null;
  mrp_paise: number | null;
  search_text: string;
}
export interface RowError {
  rowNumber: number;
  field: string | null;
  code: string;
  message: string;
}

export function parseQuantity(raw: string): { ok: true; value: number | null } | { ok: false; code: string; message: string } {
  const s = raw.replace(/,/g, '').trim();
  if (s === '') return { ok: true, value: null };
  if (/^-\s*\d/.test(s)) return { ok: false, code: 'negative_quantity', message: 'Quantity cannot be negative' };
  if (!/^\d+(\.0+)?$/.test(s)) return { ok: false, code: 'invalid_quantity', message: `Quantity "${raw.slice(0, 20)}" is not a whole number` };
  const n = parseInt(s, 10);
  if (n > MAX_QUANTITY) return { ok: false, code: 'invalid_quantity', message: 'Quantity is unrealistically large' };
  return { ok: true, value: n };
}
/** Exact decimal → integer paise conversion (no floating point). */
export function parseMrp(raw: string): { ok: true; value: number | null } | { ok: false; code: string; message: string } {
  const s = raw.replace(/₹|rs\.?|inr|,|\s/gi, '');
  if (s === '') return { ok: true, value: null };
  if (s.startsWith('-')) return { ok: false, code: 'negative_price', message: 'MRP cannot be negative' };
  const m = /^(\d{1,9})(?:\.(\d{1,2})0*)?$/.exec(s);
  if (!m) return { ok: false, code: 'invalid_price', message: `MRP "${raw.slice(0, 20)}" is not a valid amount` };
  const paise = parseInt(m[1], 10) * 100 + parseInt((m[2] ?? '0').padEnd(2, '0'), 10);
  if (paise > MAX_MRP_PAISE) return { ok: false, code: 'invalid_price', message: 'MRP is unrealistically large' };
  return { ok: true, value: paise };
}

const TEXT_LIMITS: Record<string, number> = { name: 200, composition: 300, strength: 80, pack: 80, form: 60, manufacturer: 120 };

export async function validateRows(
  sheet: ParsedSheet,
  mapping: Mapping,
): Promise<{ valid: NormalisedRow[]; errors: RowError[]; duplicateRows: number }> {
  if (!mapping.name) throw new ApiError(400, 'mapping_required', 'Choose which column contains the medicine name');
  const colIndex: Partial<Record<Field, number>> = {};
  for (const f of FIELDS) {
    const h = mapping[f];
    if (!h) continue;
    const idx = sheet.headers.indexOf(h);
    if (idx < 0) throw new ApiError(400, 'mapping_invalid', `Column "${h}" was not found in the sheet`);
    colIndex[f] = idx;
  }
  const errors: RowError[] = [];
  const candidates: NormalisedRow[] = [];
  for (const row of sheet.rows) {
    const rowErrors: RowError[] = [];
    const get = (f: Field) => {
      const i = colIndex[f];
      if (i === undefined) return '';
      if (row.formulaCols.includes(i)) {
        rowErrors.push({ rowNumber: row.rowNumber, field: f, code: 'formula_not_allowed', message: `Formula cells are not accepted (${f})` });
        return '';
      }
      // eslint-disable-next-line no-control-regex -- strip control characters from cell text
      const v = (row.cells[i] ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
      if (v.length > IMPORT_LIMITS.maxCellChars || (TEXT_LIMITS[f] && v.length > TEXT_LIMITS[f])) {
        rowErrors.push({ rowNumber: row.rowNumber, field: f, code: 'too_long', message: `${f} is too long` });
        return '';
      }
      return v;
    };
    const name = get('name');
    if (!name && !rowErrors.length) rowErrors.push({ rowNumber: row.rowNumber, field: 'name', code: 'missing_name', message: 'Medicine name is missing' });
    const opt = (f: Field) => get(f) || null;
    const composition = opt('composition');
    const strength = opt('strength');
    const pack = opt('pack');
    const form = opt('form');
    const manufacturer = opt('manufacturer');
    const q = parseQuantity(get('quantity'));
    if (!q.ok) rowErrors.push({ rowNumber: row.rowNumber, field: 'quantity', code: q.code, message: q.message });
    const p = parseMrp(get('mrp'));
    if (!p.ok) rowErrors.push({ rowNumber: row.rowNumber, field: 'mrp', code: p.code, message: p.message });
    const rawSku = get('sku');
    if (rawSku && !SKU_RE.test(rawSku))
      rowErrors.push({ rowNumber: row.rowNumber, field: 'sku', code: 'invalid_sku', message: 'SKU has unsupported characters' });
    if (rowErrors.length) {
      errors.push(...rowErrors);
      continue;
    }
    const sku = rawSku ? normaliseSku(rawSku) : await autoSku(name, strength, pack, manufacturer, form);
    candidates.push({
      rowNumber: row.rowNumber,
      sku,
      name,
      composition,
      strength,
      pack,
      form,
      manufacturer,
      quantity: q.ok ? q.value : null,
      mrp_paise: p.ok ? p.value : null,
      search_text: buildSearchText({ name, composition, strength, manufacturer }),
    });
  }
  // Duplicate identifiers: every occurrence is rejected so nothing is silently collapsed.
  const bySku = new Map<string, NormalisedRow[]>();
  for (const r of candidates) bySku.set(r.sku, [...(bySku.get(r.sku) ?? []), r]);
  const valid: NormalisedRow[] = [];
  let duplicateRows = 0;
  for (const [sku, rows] of bySku) {
    if (rows.length === 1) {
      valid.push(rows[0]);
      continue;
    }
    duplicateRows += rows.length;
    const nums = rows.map((r) => r.rowNumber).join(', ');
    for (const r of rows)
      errors.push({
        rowNumber: r.rowNumber,
        field: 'sku',
        code: 'duplicate_identifier',
        message: `Duplicate item ${sku.startsWith('AUTO-') ? '(same name, strength and pack)' : `SKU ${sku}`} on rows ${nums}`,
      });
  }
  errors.sort((a, b) => a.rowNumber - b.rowNumber);
  valid.sort((a, b) => a.rowNumber - b.rowNumber);
  return { valid, errors, duplicateRows };
}
