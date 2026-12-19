import type { Db } from './lib/db.ts';
import type { AppConfig, Bindings } from './env.ts';

export const PERMISSIONS = ['inventory_edit', 'import', 'publish', 'profile_edit', 'export'] as const;
export type Permission = (typeof PERMISSIONS)[number];

export interface SessionInfo {
  sessionId: string;
  userId: string;
  email: string;
  displayName: string;
  isDemo: boolean;
  pharmacyId: string;
  slug: string;
  role: 'admin' | 'owner' | 'staff';
  permissions: Permission[];
  csrfToken: string;
  expiresAt: string;
}

export interface Variables {
  db: Db;
  config: AppConfig;
  now: () => Date;
  session: SessionInfo | null;
  clientIp: string;
}
export type AppEnv = { Bindings: Bindings; Variables: Variables };
