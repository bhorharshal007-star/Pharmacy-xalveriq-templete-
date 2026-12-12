/** Trim, collapse whitespace, strip control characters. Preserves Unicode (Devanagari etc.). */
export function cleanText(v: unknown, max = 200): string | null {
  if (v === null || v === undefined) return null;
  // eslint-disable-next-line no-control-regex
  const s = String(v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  return s.length > max ? s.slice(0, max) : s;
}

export function searchText(parts: (string | null | undefined)[]): string {
  return parts
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase('en-IN')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Neutralise spreadsheet formula injection in exported CSV cells (OWASP guidance). */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}
export function toCsv(header: string[], rows: unknown[][]): string {
  // BOM so Excel opens UTF-8 (Hindi) correctly
  return '﻿' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function formatPaise(p: number | null): string {
  if (p === null || p === undefined) return '';
  return (p / 100).toFixed(2);
}
