import { describe, it, expect } from 'vitest';
import QRCode from 'qrcode';
import { PNG } from 'pngjs';
import jsQR from 'jsqr';

async function decode(text: string): Promise<string | null> {
  const buf = await QRCode.toBuffer(text, { type: 'png', errorCorrectionLevel: 'M', margin: 4, width: 512 });
  const png = PNG.sync.read(buf);
  const out = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  return out?.data ?? null;
}

describe('QR poster code', () => {
  it('decodes back to the exact store URL', async () => {
    const url = 'https://pharmacy.example.in/medicines?src=qr';
    expect(await decode(url)).toBe(url);
  });
  it('round-trips a long slug URL', async () => {
    const url = 'http://127.0.0.1:8787/?store=sharma-medical-store-demo';
    expect(await decode(url)).toBe(url);
  });
});
