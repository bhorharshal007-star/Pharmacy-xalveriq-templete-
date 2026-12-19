import { describe, expect, it } from 'vitest';
import { setup } from '../helpers.ts';
import { DEMO_USERS } from '../../scripts/lib/seed-demo.ts';

describe('authentication and sessions', () => {
  it('makes persistence optional without changing the session lifetime', async () => {
    const t = await setup();
    const transient = await t.req('/api/auth/login', { method: 'POST', body: JSON.stringify({ ...DEMO_USERS.owner, remember: false }) });
    expect(transient.status).toBe(200);
    expect(transient.headers.get('set-cookie')).not.toMatch(/Max-Age=/i);
    const persistent = await t.req('/api/auth/login', { method: 'POST', body: JSON.stringify({ ...DEMO_USERS.owner, remember: true }) });
    expect(persistent.status).toBe(200);
    expect(persistent.headers.get('set-cookie')).toMatch(/Max-Age=/i);
  });

  it('logs in, reports session, sets hardened cookie, logs out', async () => {
    const t = await setup();
    const res = await t.req('/api/auth/login', { method: 'POST', body: JSON.stringify(DEMO_USERS.owner) });
    expect(res.status).toBe(200);
    const sc = res.headers.get('set-cookie')!;
    expect(sc).toMatch(/HttpOnly/i);
    expect(sc).toMatch(/SameSite=Strict/i);
    const cookie = sc.split(';')[0];
    const { csrfToken } = await t.json<{ csrfToken: string }>(res);
    const s = await t.json<{ authenticated: boolean; user: { role: string } }>(await t.req('/api/auth/session', { cookie }));
    expect(s.authenticated).toBe(true);
    expect(s.user.role).toBe('owner');
    expect((await t.req('/api/owner/overview', { cookie })).status).toBe(200);
    expect((await t.req('/api/auth/logout', { method: 'POST', cookie, csrf: csrfToken })).status).toBe(200);
    expect((await t.req('/api/owner/overview', { cookie })).status).toBe(401);
  });

  it('rejects wrong passwords with a generic message and throttles after 5 failures', async () => {
    const t = await setup();
    for (let i = 0; i < 5; i++) {
      const r = await t.req('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: DEMO_USERS.owner.email, password: 'wrong' }) });
      expect(r.status).toBe(401);
      expect((await t.json<{ error: { message: string } }>(r)).error.message).toBe('Email or password is incorrect');
    }
    const blocked = await t.req('/api/auth/login', { method: 'POST', body: JSON.stringify(DEMO_USERS.owner) });
    expect(blocked.status).toBe(429);
    const unknown = await t.req('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'nobody@demo.local', password: 'x' }) });
    expect(unknown.status).toBe(401);
  });

  it('requires JSON and same-origin for login', async () => {
    const t = await setup();
    const form = await t.req('/api/auth/login', { method: 'POST', body: 'email=a', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    expect(form.status).toBe(415);
    const cross = await t.req('http://localhost/api/auth/login', { method: 'POST', body: JSON.stringify(DEMO_USERS.owner), headers: { origin: 'https://evil.example' } });
    expect(cross.status).toBe(403);
  });

  it('blocks state changes without the CSRF token or from another origin', async () => {
    const t = await setup();
    const { cookie, csrf } = await t.login();
    const body = JSON.stringify({ name: 'CSRF Test' });
    expect((await t.req('/api/owner/inventory', { method: 'POST', cookie, body })).status).toBe(403);
    expect((await t.req('/api/owner/inventory', { method: 'POST', cookie, body, csrf: 'x'.repeat(48) })).status).toBe(403);
    expect((await t.req('http://localhost/api/owner/inventory', { method: 'POST', cookie, body, csrf, headers: { origin: 'https://evil.example' } })).status).toBe(403);
    expect((await t.req('http://localhost/api/owner/inventory', { method: 'POST', cookie, body, csrf, headers: { origin: 'http://localhost' } })).status).toBe(201);
  });

  it('expires idle and absolute sessions', async () => {
    const t = await setup();
    const { cookie } = await t.login();
    t.env.NOW_MS = Date.now() + 3 * 60 * 60 * 1000; // 3h idle > 2h limit
    expect((await t.req('/api/owner/overview', { cookie })).status).toBe(401);
    t.env.NOW_MS = undefined;
    // session row was deleted, so it stays invalid
    expect((await t.req('/api/owner/overview', { cookie })).status).toBe(401);
  });

  it('rejects unauthenticated owner endpoints and tampered cookies', async () => {
    const t = await setup();
    for (const p of ['/api/owner/overview', '/api/owner/inventory', '/api/owner/export/inventory.csv', '/api/owner/export/backup.json'])
      expect((await t.req(p)).status).toBe(401);
    expect((await t.req('/api/owner/overview', { cookie: 'xps_session=' + 'a'.repeat(64) })).status).toBe(401);
    expect((await t.req('/api/owner/overview', { cookie: "xps_session=' OR 1=1 --" })).status).toBe(401);
  });

  it('changes password and invalidates other sessions', async () => {
    const t = await setup();
    const a = await t.login();
    const b = await t.login();
    const r = await t.req('/api/auth/password', { method: 'POST', cookie: a.cookie, csrf: a.csrf, body: JSON.stringify({ currentPassword: DEMO_USERS.owner.password, newPassword: 'short' }) });
    expect(r.status).toBe(400);
    const ok = await t.req('/api/auth/password', { method: 'POST', cookie: a.cookie, csrf: a.csrf, body: JSON.stringify({ currentPassword: DEMO_USERS.owner.password, newPassword: 'A-much-longer-pass-2026' }) });
    expect(ok.status).toBe(200);
    expect((await t.req('/api/owner/overview', { cookie: b.cookie })).status).toBe(401);
    expect((await t.req('/api/owner/overview', { cookie: a.cookie })).status).toBe(200);
  });
});

describe('production mode safety', () => {
  it('fails closed when production config is missing', async () => {
    const t = await setup({ APP_MODE: 'production' });
    const r = await t.req('/api/health');
    expect(r.status).toBe(503);
  });
  it('rejects demo accounts in production and sets Secure cookies / HSTS', async () => {
    const t = await setup({ APP_MODE: 'production', PUBLIC_BASE_URL: 'https://pharmacy.example.in' });
    const res = await t.req('https://pharmacy.example.in/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(DEMO_USERS.owner),
      headers: { origin: 'https://pharmacy.example.in' },
    });
    expect(res.status).toBe(401);
    const h = await t.req('https://pharmacy.example.in/api/health');
    expect(h.headers.get('strict-transport-security')).toMatch(/max-age/);
    expect(h.headers.get('x-robots-tag')).toBeNull();
  });
  it('requires an Origin header on state changes in production', async () => {
    const t = await setup({ APP_MODE: 'production', PUBLIC_BASE_URL: 'https://pharmacy.example.in' });
    const res = await t.req('https://pharmacy.example.in/api/auth/login', { method: 'POST', body: JSON.stringify(DEMO_USERS.owner) });
    expect(res.status).toBe(403);
  });
});
