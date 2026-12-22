import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { useI18n } from '../i18n/i18n.tsx';
import { saveBlob } from '../lib/api.ts';
import { LoadState, Message, PageTitle, useLoad } from './ui.tsx';

/** True for addresses that other phones generally cannot reach. */
export function isLocalUrl(u: string): boolean {
  try {
    const h = new URL(u).hostname;
    return h === 'localhost' || h.endsWith('.localhost') || h === '127.0.0.1' || h === '[::1]' || /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(h) || h.endsWith('.local');
  } catch {
    return true;
  }
}

export default function QrPage() {
  const { t } = useI18n();
  const { data, error, loading, reload } = useLoad<{ slug:string; profile: { business_name: string; business_name_hi: string | null; public_url: string | null } }>('/api/owner/profile');
  const [svg, setSvg] = useState('');
  const [qrErr, setQrErr] = useState<string | null>(null);
  const [variant, setVariant] = useState<'a4' | 'compact'>('a4');
  const url = data ? (import.meta.env.VITE_STOREFRONT_ORIGIN||location.origin)+'/p/'+data.slug+'/' : '';
  useEffect(() => {
    if (!url) return;
    // Real QR generation (error correction M) from the configured URL.
    QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 })
      .then(setSvg)
      .catch(() => setQrErr('QR generation failed'));
  }, [url]);
  const downloadPng = async () => {
    const canvas = document.createElement('canvas');
    await QRCode.toCanvas(canvas, url, { errorCorrectionLevel: 'M', margin: 2, width: 1024 });
    canvas.toBlob((blob) => blob && saveBlob(blob, 'pharmacy-qr.png'), 'image/png');
  };
  const print = (v: 'a4' | 'compact') => {
    setVariant(v);
    setTimeout(() => window.print(), 50);
  };
  return (
    <>
      <PageTitle title={t('qr.title')} />
      <p className="muted">{t('qr.help')}</p>
      <LoadState loading={loading && !data} error={error} onRetry={reload} />
      {data && !url && (
        <Message kind="warn">
          {t('qr.noUrl')} <Link to="/dashboard/profile">{t('dash.profile')}</Link>
        </Message>
      )}
      {qrErr && <Message kind="error">{qrErr}</Message>}
      {url && svg && (
        <div className="stack">
          <p>
            {t('qr.url')}: <code style={{ overflowWrap: 'anywhere' }}>{url}</code>
          </p>
          {isLocalUrl(url) && <Message kind="warn">{t('qr.localWarn')}</Message>}
          <div className="row no-print">
            <button className="btn" onClick={() => downloadPng()}>
              {t('qr.png')}
            </button>
            <button className="btn" onClick={() => saveBlob(new Blob([svg], { type: 'image/svg+xml' }), 'pharmacy-qr.svg')}>
              {t('qr.svg')}
            </button>
            <button className="btn btn-primary" onClick={() => print('a4')}>
              {t('qr.posterA4')}
            </button>
            <button className="btn" onClick={() => print('compact')}>
              {t('qr.posterCompact')}
            </button>
          </div>
          <div className={`poster print-area ${variant}`} data-testid="qr-poster">
            <div className="poster-head">
              <h2>{data!.profile.business_name}</h2>
              {data!.profile.business_name_hi && <p lang="hi">{data!.profile.business_name_hi}</p>}
            </div>
            <p className="poster-lead">
              {t('qr.posterHeading')}
              <br />
              <span lang="hi">{t('qr.posterHeadingHi')}</span>
            </p>
            {/* SVG markup is produced locally by the qrcode library from a validated URL (no user HTML). */}
            <div className="qr poster-qr" role="img" aria-label={`QR code: ${url}`} dangerouslySetInnerHTML={{ __html: svg }} />
            <p className="poster-scan">
              {t('qr.posterScan')} · <span lang="hi">{t('qr.posterScanHi')}</span>
            </p>
            <p className="url">{url}</p>
            <p className="small muted">
              {t('qr.posterNote')}
              <br />
              <span lang="hi">{t('qr.posterNoteHi')}</span>
            </p>
          </div>
        </div>
      )}
    </>
  );
}
