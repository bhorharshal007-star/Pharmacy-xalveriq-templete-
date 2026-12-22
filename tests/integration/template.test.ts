import { describe, it, expect } from 'vitest';
import { setup, uploadForm } from '../helpers.ts';
import { DEMO_SLUG, FIXTURE_B_SLUG } from '../../scripts/lib/seed-demo.ts';
import { detectImage } from '../../worker/services/media.ts';

// Minimal valid image headers (content after the magic bytes is irrelevant to detection).
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 1, 2, 3, 4]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0]);
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

function raster(){
  const fd=new FormData();
  fd.append('file',new Blob([new Uint8Array([0,0,0,1,0,0,0,1,20,180,75,255])],{type:'application/x-xalveriq-rgba'}),'pixels');
  return fd;
}
type Profile = { profile: Record<string, unknown> & { sections: Record<string, boolean>; logo_url: string | null; storefront_url: string | null } };

describe('image type detection', () => {
  it('accepts PNG/JPEG/WebP by magic bytes and rejects SVG, HTML and short data', () => {
    expect(detectImage(PNG)).toBe('image/png');
    expect(detectImage(JPEG)).toBe('image/jpeg');
    expect(detectImage(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
    expect(detectImage(SVG)).toBeNull();
    expect(detectImage(new TextEncoder().encode('<html><body>hi</body></html>'))).toBeNull();
    expect(detectImage(new Uint8Array([0x89, 0x50]))).toBeNull();
  });
});

describe('reusable template configuration', () => {
  it('saves site metadata and enabled sections and exposes them publicly', async () => {
    const t = await setup();
    const a = await t.login('owner');
    const r = await t.req('/api/owner/profile', {
      method: 'PATCH',
      ...a,
      body: JSON.stringify({ site_title: 'Sharma Medical Store — Demo pharmacy', site_description: 'Fictional demo', map_url: 'https://maps.example.invalid/x', sections: { services: false } }),
    });
    expect(r.status).toBe(200);
    await t.publish(a);
    const pub = await t.json<Profile>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}`));
    expect(pub.profile.site_title).toBe('Sharma Medical Store — Demo pharmacy');
    expect(pub.profile.map_url).toBe('https://maps.example.invalid/x');
    expect(pub.profile.sections.services).toBe(false);
    expect(pub.profile.sections.about).toBe(true); // untouched keys stay enabled
    expect(pub.profile).not.toHaveProperty('private_notes');
    expect(pub.profile).not.toHaveProperty('sections_json');
    // A second partial update keeps earlier section choices.
    await t.req('/api/owner/profile', { method: 'PATCH', ...a, body: JSON.stringify({ sections: { contact: false } }) });
    await t.publish(a);
    const pub2 = await t.json<Profile>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}`));
    expect(pub2.profile.sections).toMatchObject({ services: false, contact: false, about: true });
  });

  it('rejects unknown section keys and javascript: map links', async () => {
    const t = await setup();
    const a = await t.login('owner');
    expect((await t.req('/api/owner/profile', { method: 'PATCH', ...a, body: JSON.stringify({ sections: { admin: true } }) })).status).toBe(400);
    expect((await t.req('/api/owner/profile', { method: 'PATCH', ...a, body: JSON.stringify({ map_url: 'javascript:alert(1)' }) })).status).toBe(400);
  });
});

describe('logo, storefront and pharmacist images', () => {
  it('uploads a logo, serves it publicly with safe headers, and replaces it cleanly', async () => {
    const t = await setup();
    const a = await t.login('owner');
    const up = await t.req('/api/owner/media/logo', { method: 'POST', ...a, body: raster() });
    expect(up.status).toBe(201);
    await t.publish(a);
    const pub = await t.json<Profile>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}`));
    expect(pub.profile.logo_url).toMatch(new RegExp(`^/api/public/pharmacy/${DEMO_SLUG}/media/`));
    const img = await t.req(pub.profile.logo_url!);
    expect(img.status).toBe(200);
    expect(img.headers.get('content-type')).toBe('image/png');
    expect(img.headers.get('x-content-type-options')).toBe('nosniff');
    expect(img.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(detectImage(new Uint8Array(await img.arrayBuffer()))).toBe('image/png');

    // Publishing a replacement retains history and its URL stops working.
    await t.req('/api/owner/media/logo', { method: 'POST', ...a, body: raster() });
    expect((await t.req(pub.profile.logo_url!)).status).toBe(200);
    await t.publish(a);
    expect((await t.req(pub.profile.logo_url!)).status).toBe(404);
    const count = t.raw.prepare("SELECT COUNT(*) AS n FROM media WHERE kind = 'logo'").get() as { n: number };
    expect(count.n).toBe(2);

    // Removing it clears the public URL.
    expect((await t.req('/api/owner/media/logo', { method: 'DELETE', ...a })).status).toBe(200);
    await t.publish(a);
    const after = await t.json<Profile>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}`));
    expect(after.profile.logo_url).toBeNull();
  });

  it('rejects SVG, disguised files, oversized images and staff without profile permission', async () => {
    const t = await setup();
    const a = await t.login('owner');
    expect((await t.req('/api/owner/media/logo', { method: 'POST', ...a, body: uploadForm('logo.png', SVG) })).status).toBe(400);
    expect((await t.req('/api/owner/media/logo', { method: 'POST', ...a, body: uploadForm('x.png', 'not an image at all') })).status).toBe(400);
    const big = new Uint8Array(700 * 1024);
    big.set(PNG);
    expect((await t.req('/api/owner/media/storefront', { method: 'POST', ...a, body: uploadForm('big.png', big) })).status).toBe(413);
    expect((await t.req('/api/owner/media/banner', { method: 'POST', ...a, body: uploadForm('x.png', PNG) })).status).toBe(404);
    const staff = await t.login('staff');
    expect((await t.req('/api/owner/media/logo', { method: 'POST', ...staff, body: raster() })).status).toBe(403);
    expect((await t.req('/api/owner/media/logo', { method: 'POST', body: raster() })).status).toBe(401);
  });

  it('serves a pharmacist photo only while that pharmacist is public', async () => {
    const t = await setup();
    const a = await t.login('owner');
    const list = await t.json<{ items: { id: string }[] }>(await t.req('/api/owner/pharmacists', a));
    const id = list.items[0].id;
    expect((await t.req(`/api/owner/pharmacists/${id}/photo`, { method: 'POST', ...a, body: raster() })).status).toBe(201);
    await t.publish(a);
    const disc = await t.json<{ pharmacists: { photo_url: string | null }[] }>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}/disclosures`));
    const url = disc.pharmacists[0].photo_url!;
    expect((await t.req(url)).status).toBe(200);
    await t.req(`/api/owner/pharmacists/${id}`, { method: 'PATCH', ...a, body: JSON.stringify({ is_public: false }) });
    await t.publish(a);
    expect((await t.req(url)).status).toBe(404);
  });
});

describe('second pharmacy: branding, inventory and private data stay separate', () => {
  it('keeps each store’s branding and images on its own public site', async () => {
    const t = await setup();
    const a = await t.login('owner');
    const b = await t.login('storeBOwner');
    await t.req('/api/owner/profile', { method: 'PATCH', ...a, body: JSON.stringify({ accent_color: '#1A73E8', site_title: 'Store A title' }) });
    await t.req('/api/owner/profile', { method: 'PATCH', ...b, body: JSON.stringify({ accent_color: '#188038', site_title: 'Store B title', default_language: 'hi' }) });
    await t.req('/api/owner/media/logo', { method: 'POST', ...b, body: raster() });

    await t.publish(a); await t.publish(b);
    const pa = await t.json<Profile>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}`));
    const pb = await t.json<Profile>(await t.req(`/api/public/pharmacy/${FIXTURE_B_SLUG}`));
    expect(pa.profile).toMatchObject({ accent_color: '#1A73E8', site_title: 'Store A title', default_language: 'en', logo_url: null });
    expect(pb.profile).toMatchObject({ accent_color: '#188038', site_title: 'Store B title', default_language: 'hi' });
    expect(pb.profile.logo_url).toMatch(new RegExp(`/pharmacy/${FIXTURE_B_SLUG}/media/`));

    // Store B's image is not reachable through store A's URL space.
    const mediaId = pb.profile.logo_url!.split('/').pop();
    expect((await t.req(`/api/public/pharmacy/${DEMO_SLUG}/media/${mediaId}`)).status).toBe(404);

    // Owner A cannot remove or replace store B's images (writes are scoped to the session store).
    await t.req('/api/owner/media/logo', { method: 'DELETE', ...a });
    const pb2 = await t.json<Profile>(await t.req(`/api/public/pharmacy/${FIXTURE_B_SLUG}`));
    expect(pb2.profile.logo_url).toBe(pb.profile.logo_url);

    // Owner A cannot attach a photo to store B's pharmacist.
    const bPh = await t.json<{ items: { id: string }[] }>(await t.req('/api/owner/pharmacists', b));
    if (bPh.items[0]) expect((await t.req(`/api/owner/pharmacists/${bPh.items[0].id}/photo`, { method: 'POST', ...a, body: uploadForm('p.png', PNG) })).status).toBe(404);

    // Inventory stays separate.
    const invA = await t.json<{ total: number }>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}/inventory?q=UNPUBLISHED-B`));
    expect(invA.total).toBe(0);
  });
});
