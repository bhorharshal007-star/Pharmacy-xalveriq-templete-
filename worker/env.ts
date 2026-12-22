import type { Db } from './lib/db.ts';

export type AppMode = 'demo' | 'preview' | 'production';

/** Raw bindings: Workers passes D1 as `DB`; the Node server and tests pass a ready `db` adapter. */
export interface Bindings {
  STAGING_D1_MEDIA?:string;
  REQUEST_LIMIT?:import('@cloudflare/workers-types').RateLimit;
  MEDIA?: import('@cloudflare/workers-types').R2Bucket;
  DB?: unknown;
  db?: Db;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  FACEBOOK_APP_ID?: string;
  FACEBOOK_APP_SECRET?: string;
  TWILIO_ACCOUNT_SID?: string;
  TWILIO_AUTH_TOKEN?: string;
  TWILIO_VERIFY_SERVICE_SID?: string;
  APP_MODE?: string;
  PUBLIC_BASE_URL?: string;
  DEFAULT_STORE_SLUG?: string;
  ALLOWED_ORIGINS?: string;
  clientIp?: string;
  /** Test hook: fixed "now" in ms. Ignored in production. */
  NOW_MS?: number;
}

export interface AppConfig {
  mode: AppMode;
  publicBaseUrl: string | null;
  defaultStoreSlug: string;
  allowedOrigins: string[];
  secureCookies: boolean;
}

export class ConfigError extends Error {}

/** Validates runtime configuration and fails closed when production settings are unsafe. */
export function loadConfig(env: Bindings): AppConfig {
  const mode = (env.APP_MODE ?? 'demo') as AppMode;
  if (!['demo', 'preview', 'production'].includes(mode)) throw new ConfigError('APP_MODE must be demo, preview or production');
  const publicBaseUrl = env.PUBLIC_BASE_URL?.trim() || null;
  const defaultStoreSlug = (env.DEFAULT_STORE_SLUG ?? 'sharma-medical-store-demo').trim();
  if (!/^[a-z0-9-]{3,48}$/.test(defaultStoreSlug)) throw new ConfigError('DEFAULT_STORE_SLUG is invalid');
  const allowedOrigins = (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (mode !== 'demo') {
    if (!publicBaseUrl || !publicBaseUrl.startsWith('https://'))
      throw new ConfigError(`PUBLIC_BASE_URL must be an https:// URL in ${mode} mode`);
    if (allowedOrigins.length === 0) allowedOrigins.push(new URL(publicBaseUrl).origin);
    if (allowedOrigins.some((o) => !o.startsWith('https://'))) throw new ConfigError('ALLOWED_ORIGINS must be https in production/preview');
  }
  return { mode, publicBaseUrl, defaultStoreSlug, allowedOrigins, secureCookies: mode !== 'demo' };
}
