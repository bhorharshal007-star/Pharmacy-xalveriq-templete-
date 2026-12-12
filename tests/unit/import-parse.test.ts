import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { zipSync, strToU8 } from 'fflate';
import * as XLSX from 'xlsx';
import { autoMapping, parseCsv, parseMrp, parseQuantity, parseXlsx, validateRows, detectFileType } from '../../worker/services/import-parse.ts';
import { deriveAvailability, buildSearchText } from '../../worker/services/inventory.ts';
import { csvCell, toCsv } from '../../worker/lib/text.ts';
import { ApiError } from '../../worker/lib/http.ts';

describe('number parsing', () => {
  it('parses quantities; distinguishes unknown from zero', () => {
    expect(parseQuantity('')).toEqual({ ok: true, value: null });
    expect(parseQuantity('0')).toEqual({ ok: true, value: 0 });
    expect(parseQuantity('1,200')).toEqual({ ok: true, value: 1200 });
    expect(parseQuantity('12.0')).toEqual({ ok: true, value: 12 });
    expect(parseQuantity('-3')).toMatchObject({ ok: false, code: 'negative_quantity' });
    expect(parseQuantity('2.5')).toMatchObject({ ok: false, code: 'invalid_quantity' });
    expect(parseQuantity('ten')).toMatchObject({ ok: false });
  });
  it('converts MRP to integer paise exactly', () => {
    expect(parseMrp('₹ 45.50')).toEqual({ ok: true, value: 4550 });
    expect(parseMrp('Rs. 1,234.5')).toEqual({ ok: true, value: 123450 });
    expect(parseMrp('0.1')).toEqual({ ok: true, value: 10 });
    expect(parseMrp('19.99')).toEqual({ ok: true, value: 1999 });
    expect(parseMrp('')).toEqual({ ok: true, value: null });
    expect(parseMrp('-5')).toMatchObject({ ok: false, code: 'negative_price' });
    expect(parseMrp('1.234')).toMatchObject({ ok: false });
  });
});

describe('availability and search', () => {
  it('derives availability consistently', () => {
    expect(deriveAvailability(null, 10)).toBe('unknown');
    expect(deriveAvailability(0, 10)).toBe('out_of_stock');
    expect(deriveAvailability(10, 10)).toBe('low_stock');
    expect(deriveAvailability(11, 10)).toBe('in_stock');
    expect(deriveAvailability(null, 10, 'in_stock')).toBe('in_stock');
  });
  it('keeps Devanagari intact in search text', () => {
    expect(buildSearchText({ name: 'पैरासिटामोल', composition: 'Paracetamol' })).toBe('पैरासिटामोल paracetamol');
  });
});

describe('header alias mapping', () => {
  it('maps common billing-software headers case-insensitively', () => {
    const m = autoMapping(['Item Description', 'Composition', 'PACKING', 'Company', 'Item Code', 'Closing Stock', 'Retail Price']);
    expect(m).toMatchObject({ name: 'Item Description', composition: 'Composition', pack: 'PACKING', manufacturer: 'Company', sku: 'Item Code', quantity: 'Closing Stock', mrp: 'Retail Price' });
    expect(autoMapping(['Product', 'Available Qty', 'MRP'])).toMatchObject({ name: 'Product', quantity: 'Available Qty', mrp: 'MRP' });
    expect(autoMapping(['Product Name', 'Balance'])).toMatchObject({ name: 'Product Name', quantity: 'Balance' });
  });
});

describe('CSV parsing and validation', () => {
  it('flags formula cells, invalid numbers, missing names and too-long text with row numbers', async () => {
    const sheets = parseCsv(readFileSync('demo-data/invalid-inventory.csv'));
    const { valid, errors } = await validateRows(sheets[0], autoMapping(sheets[0].headers));
    expect(valid.map((v) => v.sku)).toEqual(['GOOD-01']);
    const codes = errors.map((e) => `${e.rowNumber}:${e.code}`);
    expect(codes).toEqual(
      expect.arrayContaining(['2:missing_name', '3:negative_quantity', '4:invalid_quantity', '5:invalid_price', '6:formula_not_allowed', '7:too_long']),
    );
  });
  it('rejects every occurrence of a duplicate identifier but keeps different strengths apart', async () => {
    const sheets = parseCsv(readFileSync('demo-data/duplicate-inventory.csv'));
    const { valid, errors, duplicateRows } = await validateRows(sheets[0], autoMapping(sheets[0].headers));
    expect(duplicateRows).toBe(4);
    expect(errors.filter((e) => e.code === 'duplicate_identifier')).toHaveLength(4);
    expect(valid.map((v) => v.name + ' ' + v.strength).sort()).toEqual(['Cetirizine 5 mg', 'Unique Item 1 mg']);
  });
  it('requires a name column', async () => {
    const sheets = parseCsv(new TextEncoder().encode('Qty,MRP\n1,2\n'));
    await expect(validateRows(sheets[0], autoMapping(sheets[0].headers))).rejects.toBeInstanceOf(ApiError);
  });
  it('rejects more than 10,000 rows instead of truncating', () => {
    const big = 'Medicine Name,Quantity\n' + Array.from({ length: 10_001 }, (_, i) => `Item ${i},1`).join('\n');
    expect(() => parseCsv(new TextEncoder().encode(big))).toThrow(/more than 10000/);
  });
  it('detects file types by extension only for csv/xlsx', () => {
    expect(detectFileType('a.CSV')).toBe('csv');
    expect(detectFileType('a.xlsx')).toBe('xlsx');
    expect(() => detectFileType('a.xlsm')).toThrow();
    expect(() => detectFileType('a.exe')).toThrow();
  });
});

describe('XLSX parsing', () => {
  it('reads multiple worksheets', () => {
    const sheets = parseXlsx(readFileSync('demo-data/sample-inventory.xlsx'));
    expect(sheets.map((s) => s.name)).toEqual(['Stock', 'Billing export']);
    expect(sheets[0].rows.length).toBe(85);
    expect(sheets[1].headers[0]).toBe('Item Description');
  });
  it('flags formula cells without evaluating them', async () => {
    const ws = XLSX.utils.aoa_to_sheet([['Medicine Name', 'Quantity'], ['Safe', 5], ['Calc', 0]]);
    ws['B3'] = { t: 'n', v: 99, f: 'B2*20' };
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'S');
    const sheets = parseXlsx(new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })));
    const r = await validateRows(sheets[0], autoMapping(sheets[0].headers));
    expect(r.valid.map((v) => v.name)).toEqual(['Safe']);
    expect(r.errors[0]).toMatchObject({ rowNumber: 3, code: 'formula_not_allowed' });
  });
  it('rejects macro workbooks, external links, non-zip and zip bombs', () => {
    const macro = zipSync({ 'xl/workbook.xml': strToU8('<x/>'), 'xl/vbaProject.bin': strToU8('x') });
    expect(() => parseXlsx(macro)).toThrow(/macros/);
    const ext = zipSync({ 'xl/workbook.xml': strToU8('<x/>'), 'xl/externalLinks/externalLink1.xml': strToU8('x') });
    expect(() => parseXlsx(ext)).toThrow(/external links/);
    expect(() => parseXlsx(strToU8('not a zip'))).toThrow(/not a valid/);
    const bomb = zipSync({ 'xl/workbook.xml': strToU8('<x/>'), 'xl/big.xml': new Uint8Array(31 * 1024 * 1024) }, { level: 9 });
    expect(bomb.byteLength).toBeLessThan(5 * 1024 * 1024);
    expect(() => parseXlsx(bomb)).toThrow(/30 MB/);
  });
});

describe('CSV export sanitisation', () => {
  it('neutralises formula injection and quotes', () => {
    expect(csvCell('=1+1')).toBe("'=1+1");
    expect(csvCell('+91 000')).toBe("'+91 000");
    expect(csvCell('-x')).toBe("'-x");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
    expect(toCsv(['h'], [['पैरासिटामोल']])).toBe('﻿h\r\nपैरासिटामोल\r\n');
  });
});
