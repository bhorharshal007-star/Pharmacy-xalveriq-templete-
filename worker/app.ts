import { access } from './routes/access.ts';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { AppEnv } from './types.ts';
import { ApiError } from './lib/http.ts';
import { contextMiddleware, requireSession, securityHeaders, sessionMiddleware } from './middleware/security.ts';
import { authRoutes } from './routes/auth.ts';
import { publicRoutes } from './routes/public.ts';
import { inventoryRoutes } from './routes/owner-inventory.ts';
import { storeRoutes } from './routes/owner-store.ts';
import { basicRoutes } from './routes/basic.ts';
import { mediaRoutes } from './routes/owner-media.ts';
import { staffRoutes } from './routes/owner-staff.ts';
import { adminRoutes } from './routes/admin.ts';
import { MEDIA_MAX_BYTES } from './services/media.ts';
import { IMPORT_LIMITS } from './services/import-parse.ts';

export function createApp() {
  const app = new Hono<AppEnv>();
  app.use('*', securityHeaders);
  app.use('*', async (c,next)=>{
    const key=c.req.header('cf-connecting-ip')??c.env.clientIp??'unknown';
    if(c.env.REQUEST_LIMIT && !(await c.env.REQUEST_LIMIT.limit({key})).success){
      c.header('Retry-After','60');
      return c.json({error:{code:'rate_limit',message:'Please wait one minute and retry.'}},429);
    }
    return next();
  });
  app.use('*', contextMiddleware);
  app.use('/api/owner/import/preview', bodyLimit({ maxSize: IMPORT_LIMITS.maxFileBytes + 64 * 1024, onError: (c) => c.json({ error: { code: 'file_too_large', message: 'Files must be 5 MB or smaller' } }, 413) }));
  const isImageUpload = (path: string, method: string) => method === 'POST' && /^\/api\/owner\/(media\/(logo|storefront|cover|gallery1|gallery2)|pharmacists\/[^/]+\/photo)$/.test(path);
  app.use('/api/*', async (c, next) => {
    if (c.req.path === '/api/owner/import/preview') return next();
    if (isImageUpload(c.req.path, c.req.method))
      return bodyLimit({ maxSize: MEDIA_MAX_BYTES + 16 * 1024, onError: (cc) => cc.json({ error: { code: 'image_too_large', message: 'Images must be 600 KB or smaller' } }, 413) })(c, next);
    return bodyLimit({ maxSize: 64 * 1024, onError: (cc) => cc.json({ error: { code: 'payload_too_large', message: 'Request too large' } }, 413) })(c, next);
  });
  app.use('*', sessionMiddleware);

  app.get('/api/health', (c) => c.json({ ok: true, mode: c.get('config').mode }));
  app.route('/api/auth', authRoutes);
  app.route('/api/public', publicRoutes);
  app.use('/api/owner/*', requireSession);
  app.use('/api/admin/*', requireSession);
  app.route('/api',access);
  app.route('/api/owner', inventoryRoutes);
  app.route('/api/owner', storeRoutes);
  app.route('/api/owner', mediaRoutes);
  app.route('/api/owner', staffRoutes);
  app.route('/api/admin', adminRoutes);
  app.route('/basic', basicRoutes);
  app.all('/api/*', (c) => c.json({ error: { code: 'not_found', message: 'Not found' } }, 404));

  app.onError((err, c) => {
    if (err instanceof ApiError) {
      return c.json({ error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) } }, err.status as 400);
    }
    // Log server-side without request bodies (may contain passwords or stock data); never leak stack traces.
    if (/CHECK constraint failed.*publish_guard/i.test(String(err))) return c.json({error:{code:'edit_conflict',message:'The draft has changed. Reload and review again.'}},409);
    console.error(JSON.stringify({event:'request_error',method:c.req.method,name:err.name}));
    return c.json({ error: { code: 'internal_error', message: 'Something went wrong. Please try again.' } }, 500);
  });
  return app;
}
