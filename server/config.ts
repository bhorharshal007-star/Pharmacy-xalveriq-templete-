import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

/** Loads `.env` (if present) without overriding real environment variables. No secrets are required for demo mode. */
export function loadDotEnv(path = resolve(process.cwd(), '.env')): void {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m || line.trim().startsWith('#')) continue;
    if (process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
export function dbPath(): string {
  return process.env.DB_PATH ?? resolve(process.cwd(), '.data', 'pharmacy.db');
}
