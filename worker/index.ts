// Cloudflare Workers entry point (future hosting path; not deployed). D1 binding: DB. Static assets: ASSETS.
import { createApp } from './app.ts';

const app = createApp();
export default {
  fetch(request: Request, env: Record<string, unknown>, ctx: unknown) {
    return app.fetch(request, env, ctx as never);
  },
};
