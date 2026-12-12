import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useI18n } from '../i18n/i18n.tsx';
import { api } from '../lib/api.ts';
import { formatDate, formatDateTime, localiseDays, openNow } from '../lib/format.ts';
import { addressLine, telHref, useStore, waHref, type PublicProfile } from './store.tsx';
import { SearchIcon } from './MedicineSearch.tsx';

interface Disclosures {
  licences: { licence_number: string; licence_type: string | null; holder_name: string | null; premises: string | null; authority: string | null; valid_until: string | null; status_note: string | null }[];
  pharmacists: { name: string; registration_number: string | null; registration_authority: string | null; qualification: string | null }[];
}
function useDisclosures() {
  const { store } = useStore();
  const [d, setD] = useState<Disclosures | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    if (!store) return;
    api<Disclosures>(`/api/public/pharmacy/${store.slug}/disclosures`)
      .then(setD)
      .catch(() => setErr(true));
  }, [store]);
  return { d, err };
}

/** Contact links are real only when the owner enabled them and the store is not a fictional demo. */
function contactLinksAllowed(p: PublicProfile) {
  return p.contact_links_enabled && !p.is_demo;
}

function ContactActions({ p }: { p: PublicProfile }) {
  const { t } = useI18n();
  const live = contactLinksAllowed(p);
  const Disabled = ({ children }: { children: ReactNode }) => (
    <span className="btn" aria-disabled="true" title={t('contact.disabled')}>
      {children} <span className="small muted">({t('contact.disabled')})</span>
    </span>
  );
  return (
    <div className="row">
      {p.phone &&
        (live ? (
          <a className="btn btn-primary" href={telHref(p.phone)}>
            {t('home.callUs')}
          </a>
        ) : (
          <Disabled>{t('home.callUs')}</Disabled>
        ))}
      {p.whatsapp &&
        (live ? (
          <a className="btn" href={waHref(p.whatsapp)} target="_blank" rel="noopener noreferrer">
            {t('home.whatsapp')}
          </a>
        ) : (
          <Disabled>{t('home.whatsapp')}</Disabled>
        ))}
      {p.directions_url && !p.is_demo ? (
        <a className="btn" href={p.directions_url} target="_blank" rel="noopener noreferrer">
          {t('home.directions')}
        </a>
      ) : (
        <Disabled>{t('home.directions')}</Disabled>
      )}
    </div>
  );
}

function HoursList({ p }: { p: PublicProfile }) {
  const { t, lang } = useI18n();
  if (!p.hours.length) return <p className="muted">{t('common.notProvided')}</p>;
  return (
    <dl className="facts">
      {p.hours.map((h, i) => (
        <div key={i} style={{ display: 'contents' }}>
          <dt>{localiseDays(h.days, lang)}</dt>
          <dd>
            {h.open} – {h.close}
            {h.note ? ` (${h.note})` : ''}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function HomePage() {
  const { t, pick, lang } = useI18n();
  const { store } = useStore();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  if (!store) return null;
  const p = store.profile;
  const open = openNow(p.hours);
  return (
    <div className="container">
      <section className="home-top">
        <p className="muted" style={{ marginBottom: 4 }}>
          {pick(p.business_name, p.business_name_hi)}
        </p>
        <h1>{t('home.heading')}</h1>
        <p className="muted">{addressLine(p, pick)}</p>
        <form
          role="search"
          style={{ margin: '20px 0 8px', maxWidth: 680 }}
          onSubmit={(e) => {
            e.preventDefault();
            nav(q.trim() ? `/medicines?q=${encodeURIComponent(q.trim())}` : '/medicines');
          }}
        >
          <label htmlFor="home-q" className="visually-hidden">
            {t('med.searchLabel')}
          </label>
          <div className="search-box">
            <SearchIcon />
            <input id="home-q" type="search" maxLength={80} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('med.searchPlaceholder')} />
            <button className="btn btn-primary" type="submit">
              {t('med.search')}
            </button>
          </div>
        </form>
        <p className="small muted">
          {store.publication
            ? `${t('home.lastPublished')}: ${formatDateTime(store.publication.publishedAt, lang)} (${t('common.ist')})`
            : t('home.notPublished')}{' '}
          · <Link to="/medicines">{t('home.viewAll')}</Link>
        </p>
      </section>
      <section className="section home-grid">
        <div className="card stack">
          <h2>{t('home.storeInfo')}</h2>
          <div>
            <h3>{t('home.address')}</h3>
            <p>{addressLine(p, pick) || t('common.notProvided')}</p>
          </div>
          <div>
            <h3>
              {t('home.hours')}{' '}
              {open !== null && <span className={`chip ${open ? 'chip-in_stock' : 'chip-unknown'}`}>{open ? t('home.openNow') : t('home.closedNow')}</span>}
            </h3>
            <HoursList p={p} />
          </div>
          <div>
            <h3>{t('nav.contact')}</h3>
            <p>{p.phone ?? t('common.notProvided')}</p>
            <ContactActions p={p} />
          </div>
        </div>
        <div className="stack">
          <div className="card">
            <h2>{t('home.licencePharmacist')}</h2>
            <ul style={{ paddingLeft: 18, margin: 0 }}>
              <li>
                <Link to="/licence">{t('lic.title')}</Link>
              </li>
              <li>
                <Link to="/pharmacist">{t('ph.title')}</Link>
              </li>
            </ul>
          </div>
          {p.services.length > 0 && (
            <div className="card">
              <h2>{t('home.services')}</h2>
              <ul style={{ paddingLeft: 18, margin: 0 }}>
                {p.services.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

export function LicencePage() {
  const { t, lang } = useI18n();
  const { d, err } = useDisclosures();
  return (
    <div className="container section">
      <h1>{t('lic.title')}</h1>
      {err && <div className="notice notice-error">{t('common.error')}</div>}
      {!d && !err && <p role="status">{t('common.loading')}</p>}
      {d && d.licences.length === 0 && <p className="notice">{t('lic.empty')}</p>}
      <div className="stack">
        {d?.licences.map((l) => (
          <div className="card" key={l.licence_number}>
            <dl className="facts">
              <dt>{t('lic.number')}</dt>
              <dd>{l.licence_number}</dd>
              {l.licence_type && (
                <>
                  <dt>{t('lic.type')}</dt>
                  <dd>{l.licence_type}</dd>
                </>
              )}
              {l.holder_name && (
                <>
                  <dt>{t('lic.holder')}</dt>
                  <dd>{l.holder_name}</dd>
                </>
              )}
              {l.premises && (
                <>
                  <dt>{t('lic.premises')}</dt>
                  <dd>{l.premises}</dd>
                </>
              )}
              {l.authority && (
                <>
                  <dt>{t('lic.authority')}</dt>
                  <dd>{l.authority}</dd>
                </>
              )}
              {l.valid_until && (
                <>
                  <dt>{t('lic.validUntil')}</dt>
                  <dd>{formatDate(l.valid_until, lang)}</dd>
                </>
              )}
              {l.status_note && (
                <>
                  <dt>{t('lic.note')}</dt>
                  <dd>{l.status_note}</dd>
                </>
              )}
            </dl>
          </div>
        ))}
      </div>
      <p className="small muted" style={{ marginTop: 16 }}>
        {t('lic.disclaimer')}
      </p>
    </div>
  );
}

export function PharmacistPage() {
  const { t } = useI18n();
  const { d, err } = useDisclosures();
  return (
    <div className="container section">
      <h1>{t('ph.title')}</h1>
      {err && <div className="notice notice-error">{t('common.error')}</div>}
      {!d && !err && <p role="status">{t('common.loading')}</p>}
      {d && d.pharmacists.length === 0 && <p className="notice">{t('ph.empty')}</p>}
      <div className="stack">
        {d?.pharmacists.map((p) => (
          <div className="card row" key={p.name + p.registration_number} style={{ alignItems: 'flex-start', gap: 20 }}>
            <div className="silhouette" role="img" aria-label={t('ph.photoAlt')}>
              <svg width="64" height="64" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8v2.4h19.2v-2.4c0-3.2-6.4-4.8-9.6-4.8z" />
              </svg>
            </div>
            <div style={{ flex: '1 1 240px' }}>
              <h2>{p.name}</h2>
              <dl className="facts">
                <dt>{t('ph.reg')}</dt>
                <dd>{p.registration_number ?? t('common.notProvided')}</dd>
                <dt>{t('ph.authority')}</dt>
                <dd>{p.registration_authority ?? t('common.notProvided')}</dd>
                <dt>{t('ph.qualification')}</dt>
                <dd>{p.qualification ?? t('common.notProvided')}</dd>
              </dl>
            </div>
          </div>
        ))}
      </div>
      <p className="small muted" style={{ marginTop: 16 }}>
        {t('ph.disclaimer')}
      </p>
    </div>
  );
}

export function AboutPage() {
  const { t, pick } = useI18n();
  const { store } = useStore();
  if (!store) return null;
  const p = store.profile;
  return (
    <div className="container section stack">
      <h1>{t('about.title')}</h1>
      <p style={{ maxWidth: 720, whiteSpace: 'pre-line' }}>{pick(p.about, p.about_hi) || t('common.notProvided')}</p>
      {p.services.length > 0 && (
        <div>
          <h2>{t('home.services')}</h2>
          <ul>
            {p.services.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid-2">
        <div>
          <h2>{t('home.hours')}</h2>
          <HoursList p={p} />
        </div>
        <div>
          <h2>{t('home.address')}</h2>
          <p>{addressLine(p, pick) || t('common.notProvided')}</p>
        </div>
      </div>
    </div>
  );
}

export function ContactPage() {
  const { t, pick } = useI18n();
  const { store } = useStore();
  if (!store) return null;
  const p = store.profile;
  const live = contactLinksAllowed(p);
  return (
    <div className="container section stack">
      <h1>{t('contact.title')}</h1>
      <div className="card">
        <dl className="facts">
          <dt>{t('contact.phone')}</dt>
          <dd>{p.phone ? live ? <a href={telHref(p.phone)}>{p.phone}</a> : p.phone : t('common.notProvided')}</dd>
          <dt>{t('home.whatsapp')}</dt>
          <dd>{p.whatsapp ?? t('common.notProvided')}</dd>
          <dt>{t('contact.email')}</dt>
          <dd>{p.email ? live ? <a href={`mailto:${p.email}`}>{p.email}</a> : p.email : t('common.notProvided')}</dd>
          <dt>{t('home.address')}</dt>
          <dd>{addressLine(p, pick) || t('common.notProvided')}</dd>
        </dl>
      </div>
      <ContactActions p={p} />
      <div>
        <h2>{t('home.hours')}</h2>
        <HoursList p={p} />
      </div>
      <p className="notice small">{t('contact.noForms')}</p>
    </div>
  );
}

export function PrivacyPage() {
  const { t } = useI18n();
  return (
    <div className="container section" style={{ maxWidth: 760 }}>
      <h1>{t('privacy.title')}</h1>
      <p>{t('privacy.p1')}</p>
      <p>{t('privacy.p2')}</p>
      <p>{t('privacy.p3')}</p>
      <p className="small muted">{t('footer.notice')}</p>
    </div>
  );
}

export function NotFoundPage() {
  const { t } = useI18n();
  return (
    <div className="container section">
      <h1>{t('notFound.title')}</h1>
      <Link to="/">{t('notFound.home')}</Link>
    </div>
  );
}
