import { loadDotEnv } from '../../server/config.ts';

/** Demo seed/reset must never run against a production or preview configuration. */
export function assertDemoMode(action: string): void {
  loadDotEnv();
  const mode = process.env.APP_MODE ?? 'demo';
  if (mode !== 'demo') {
    console.error(`[refused] ${action} is only allowed when APP_MODE=demo (current: ${mode}).`);
    process.exit(2);
  }
}
