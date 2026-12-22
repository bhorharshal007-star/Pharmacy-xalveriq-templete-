// Shared Hono API. Vercel serves the browser bundle on each configured origin.
import { createApp } from './app.ts';

const app = createApp();
export default {
  fetch(request: Request, env: Record<string, unknown>, ctx: unknown) {
    if(!env.APP_MODE)return new Response('Configuration required',{status:503});
    return app.fetch(request, env, ctx as never);
  },
};
