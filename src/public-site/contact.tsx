import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useI18n, type MessageKey } from '../i18n/i18n.tsx';
import { IconChat, IconDirections, IconInfo, IconMail, IconPhone, IconPin } from '../ui/icons.tsx';
import { telHref, waHref, type PublicProfile } from './store.tsx';

export type ContactKind = 'call' | 'whatsapp' | 'directions' | 'map' | 'email';

const ICON: Record<ContactKind, (p: { size?: number }) => ReactNode> = {
  call: IconPhone,
  whatsapp: IconChat,
  directions: IconDirections,
  map: IconPin,
  email: IconMail,
};
const LABEL: Record<ContactKind, MessageKey> = {
  call: 'home.callUs',
  whatsapp: 'contact.whatsappEnquiry',
  directions: 'home.directions',
  map: 'contact.map',
  email: 'contact.email',
};

/**
 * Real contact links only for a live store whose owner enabled them. The fictional demo shows an
 * explanatory preview instead, so it can never dial or message a real number.
 */
export function contactMode(p: PublicProfile): 'live' | 'preview' | 'off' {
  if (p.is_demo) return 'preview';
  return p.contact_links_enabled ? 'live' : 'off';
}

function hrefFor(kind: ContactKind, p: PublicProfile): string | null {
  switch (kind) {
    case 'call':
      return p.phone ? telHref(p.phone) : null;
    case 'whatsapp':
      return p.whatsapp ? waHref(p.whatsapp) : null;
    case 'directions':
      return p.directions_url;
    case 'map':
      return p.map_url;
    case 'email':
      return p.email ? `mailto:${p.email}` : null;
  }
}

const PreviewCtx = createContext<(k: ContactKind) => void>(() => undefined);

export function ContactPreviewProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [kind, setKind] = useState<ContactKind | null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (kind && !d.open) d.showModal();
    if (!kind && d.open) d.close();
  }, [kind]);
  return (
    <PreviewCtx.Provider value={setKind}>
      {children}
      <dialog ref={ref} onClose={() => setKind(null)} aria-labelledby="demo-preview-title" className="demo-dialog">
        {kind && (
          <>
            <div className="dlg-head">
              <h2 id="demo-preview-title" className="row" style={{ gap: 10 }}>
                <IconInfo size={22} />
                {t('demo.previewTitle', { action: t(LABEL[kind]) })}
              </h2>
            </div>
            <div className="dlg-body">
              <p>{t(`demo.preview.${kind}` as MessageKey)}</p>
              <p className="small muted">{t('demo.previewNote')}</p>
            </div>
            <div className="dlg-foot">
              <button className="btn btn-primary" onClick={() => setKind(null)} autoFocus>
                {t('demo.ok')}
              </button>
            </div>
          </>
        )}
      </dialog>
    </PreviewCtx.Provider>
  );
}

/** A contact button. Renders nothing when the detail is missing or contact links are off. */
export function ContactAction({ kind, p, variant = 'default', label }: { kind: ContactKind; p: PublicProfile; variant?: 'default' | 'primary' | 'plain'; label?: string }) {
  const { t } = useI18n();
  const preview = useContext(PreviewCtx);
  const mode = contactMode(p);
  const href = hrefFor(kind, p);
  const raw = kind === 'call' ? p.phone : kind === 'whatsapp' ? p.whatsapp : kind === 'email' ? p.email : href;
  // The demo still demonstrates directions/map even without a configured link.
  const demoLocation = mode === 'preview' && (kind === 'directions' || kind === 'map');
  if ((!raw && !demoLocation) || mode === 'off') return null;
  const Icon = ICON[kind];
  const cls = variant === 'plain' ? 'link-action' : `btn ${variant === 'primary' ? 'btn-primary' : ''}`;
  const content = (
    <>
      <Icon size={18} />
      <span>{label ?? t(LABEL[kind])}</span>
    </>
  );
  if (mode === 'preview' || !href) {
    return (
      <button type="button" className={cls} onClick={() => preview(kind)}>
        {content}
      </button>
    );
  }
  const external = kind === 'whatsapp' || kind === 'directions' || kind === 'map';
  return (
    <a className={cls} href={href} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
      {content}
    </a>
  );
}
