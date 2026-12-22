import { useEffect, useState, type CSSProperties } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { hasSavedLanguage, LanguageToggle, useI18n } from '../i18n/i18n.tsx';
import { localiseDays, openNow, todayHours } from '../lib/format.ts';
import { IconClock, IconClose, IconMenu, IconPhone, IconPin } from '../ui/icons.tsx';
import { ContactAction, ContactPreviewProvider } from './contact.tsx';
import { addressLine, StoreProvider, useStore, type PublicProfile } from './store.tsx';

const NAV = [
  ['/', 'nav.home'],
  ['/medicines', 'nav.medicines'],
  ['/about', 'nav.about'],
  ['/licence', 'nav.licencePharmacist'],
  ['/contact', 'nav.contact'],
] as const;

export function PublicLayout() {
  return (
    <StoreProvider>
      <ContactPreviewProvider>
        <Shell />
      </ContactPreviewProvider>
    </StoreProvider>
  );
}

/** Logo image if the owner uploaded one, otherwise a lettermark in the brand colour. */
export function BrandMark({ p, size = 36 }: { p: PublicProfile; size?: number }) {
  if (p.logo_url) return <img className="brand-logo" src={p.logo_url} alt="" width={size} height={size} />;
  return (
    <span className="brand-mark" aria-hidden="true" style={{ width: size, height: size }}>
      {p.business_name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

export function OpenStatus({ p }: { p: PublicProfile }) {
  const { t } = useI18n();
  const [now,setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()),30000);
    return () => clearInterval(timer);
  }, []);
  const open = openNow(p.hours, now);
  if (open === null) return null;
  return <span className={`status-dot ${open ? 'is-open' : 'is-closed'}`}>{open ? t('home.openNow') : t('home.closedNow')}</span>;
}

export function TodayHours({ p }: { p: PublicProfile }) {
  const { t } = useI18n();
  if (!p.hours.length) return <>{t('home.hoursNotSet')}</>;
  const h = todayHours(p.hours);
  return <>{h && h.open !== h.close ? `${t('home.today')} ${h.open} – ${h.close}` : t('home.closedToday')}</>;
}

function Shell() {
  const { t, pick, setLang, lang } = useI18n();
  const { store, error, status, reload } = useStore();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    if (store?.bilingual === false) { setLang('en'); return; }
    if (store && !hasSavedLanguage() && store.profile.default_language === 'hi') setLang('hi');
  }, [store, setLang]);
  useEffect(() => {
    if (!store) return;
    const p = store.profile;
    document.title = p.site_title || pick(p.business_name, p.business_name_hi);
    const desc = p.site_description || pick(p.tagline, p.tagline_hi) || '';
    let meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'description';
      document.head.appendChild(meta);
    }
    meta.content = desc;
  }, [store, pick]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [loc.pathname]);

  const p = store?.profile;
  const name = p ? pick(p.business_name, p.business_name_hi) : '';
  const brandStyle = p?.accent_color ? ({ '--brand': p.accent_color, '--accent': p.accent_color } as CSSProperties) : undefined;

  return (
    <div className="site" style={brandStyle}>
      <a href="#main" className="skip-link">
        {t('nav.skip')}
      </a>
      {p?.is_demo && (
        <div className="demo-strip" role="note">
          <div className="container">{t('demo.banner')}
            {store?.sampleTypes && <label className="sample-type">{pick("Sample pharmacy type","नमूना फ़ार्मेसी का प्रकार")}
              <select value={store.slug === 'sample-hospital' ? 'hospital':'retail'} onChange={e=>{
                try {sessionStorage.setItem('xq-sample',e.target.value);window.location.reload();}
                catch { e.target.setCustomValidity('Enable session storage to change the sample.'); e.target.reportValidity(); }
              }}>
                <option value="retail">{pick('Retail','खुदरा')}</option><option value="hospital">{pick('Hospital','अस्पताल')}</option>
              </select></label>}
          </div>
        </div>
      )}
      {p && (
        <div className="utility-bar">
          <div className="container utility-inner">
            <span className="util-item">
              <IconClock size={16} />
              <TodayHours p={p} />
            </span>
            <OpenStatus p={p} />
            {p.phone && (
              <span className="util-item util-phone">
                <IconPhone size={16} />
                {p.phone}
              </span>
            )}
            <span className="util-spacer" />
            {store?.bilingual !== false && <LanguageToggle />}
          </div>
        </div>
      )}
      <header className="site-header">
        <div className="container bar">
          <Link to="/" className="brand">
            {p && <BrandMark p={p} />}
            <span className="brand-text">
              <span className="name">{name || ' '}</span>
              {p?.city && <span className="brand-sub">{[p.city, p.state].filter(Boolean).join(', ')}</span>}
            </span>
          </Link>
          <nav className="nav-desktop" aria-label="Main">
            {NAV.map(([to, key]) => (
              <NavLink key={to} to={to} end={to === '/'}>
                {t(key)}
              </NavLink>
            ))}
          </nav>
          <div className="header-actions">
            {import.meta.env.VITE_PUBLIC_DEMO !== '1' && <Link className="staff-entry" to="/login">{pick('Staff sign in','स्टाफ प्रवेश')}</Link>}
            {p && (
              <span className="header-cta">
                <ContactAction kind="call" p={p} variant="primary" label={t('nav.callPharmacy')} />
              </span>
            )}
            <button
              type="button"
              className="icon-btn menu-toggle"
              aria-expanded={open}
              aria-controls="mobile-nav"
              aria-label={open ? t('nav.close') : t('nav.menu')}
              onClick={() => setOpen((o) => !o)}
            >
              {open ? <IconClose size={22} /> : <IconMenu size={22} />}
            </button>
          </div>
        </div>
        {open && (
          <nav id="mobile-nav" className="mobile-nav" aria-label="Main">
            <ul className="container">
              {NAV.map(([to, key]) => (
                <li key={to}>
                  <NavLink to={to} end={to === '/'}>
                    {t(key)}
                  </NavLink>
                </li>
              ))}
              {p && (
                <li className="mobile-cta">
                  <ContactAction kind="call" p={p} variant="primary" label={t('nav.callPharmacy')} />
                </li>
              )}
            </ul>
          </nav>
        )}
      </header>
      <main id="main" tabIndex={-1}>
        {error ? (
          <div className="container section">
            <div className="notice notice-error" role="alert">
              {status === 401 ? 'Private preview: please sign in from the owner login.' : t('common.error')}
            </div>
            <button className="btn" onClick={reload}>
              {t('common.retry')}
            </button>
          </div>
        ) : !store ? (
          <div className="container section" role="status" aria-live="polite">
            <div className="skeleton skeleton-title" />
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line short" />
            <span className="visually-hidden">{t('common.loading')}</span>
          </div>
        ) : (
          <Outlet />
        )}
      </main>
      {p && (
        <footer className="site-footer">
          <div className="container row">{[p.storefront_url,p.gallery1_url,p.gallery2_url].map((photo,i)=>photo&&<img key={photo} src={photo} alt={name+' · '+(i+1)} loading="lazy" style={{width:'30%',maxHeight:220,objectFit:'cover',borderRadius:16}}/>)}</div>
          <div className="container footer-grid">
            <div className="footer-col">
              <div className="brand footer-brand">
                <BrandMark p={p} size={32} />
                <span className="name">{name}</span>
              </div>
              {pick(p.tagline, p.tagline_hi) && <p>{pick(p.tagline, p.tagline_hi)}</p>}
              {p.social_url&&<a href={p.social_url} rel="noopener noreferrer" target="_blank">{pick('Social profile','सोशल प्रोफ़ाइल')}</a>}
              <p className="footer-addr">
                <IconPin size={16} />
                <span>{addressLine(p, pick) || t('common.notProvided')}</span>
              </p>
            </div>
            <div className="footer-col">
              <h2 className="footer-h">{t('footer.links')}</h2>
              <ul className="footer-links">
                {NAV.map(([to, key]) => (
                  <li key={to}>
                    <Link to={to}>{t(key)}</Link>
                  </li>
                ))}
                <li>
                  <Link to="/privacy">{t('nav.privacy')}</Link>
                </li>
              </ul>
            </div>
            <div className="footer-col">
              <h2 className="footer-h">{t('footer.contact')}</h2>
              <ul className="footer-links">
                {p.phone && <li>{p.phone}</li>}
                {p.email && <li>{p.email}</li>}
                {p.hours.map((h, i) => (
                  <li key={i}>
                    {localiseDays(h.days, lang)}: {h.open} – {h.close}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="container footer-legal">
            <p>{t('footer.notice')}</p>
            <p className="footer-meta">
              <span>{t('footer.software')}</span>
              {p.show_xalveriq_credit && <span>{t('footer.credit')}</span>}
              {p.is_demo && <a href={['127.0.0.1','localhost'].includes(window.location.hostname)
                ? 'http://127.0.0.1:5178/industries/pharmacy/' : 'https://xalveriq.vercel.app/industries/pharmacy/'}>
                {pick('Get a website for your pharmacy','अपनी फ़ार्मेसी के लिए वेबसाइट देखें')}</a>}
              <Link to="/privacy">{t('nav.privacy')}</Link>
              <a href={(store?.ownerOrigin??'')+'/login'}>{t('footer.ownerLogin')}</a>
            </p>
          </div>
        </footer>
      )}
    </div>
  );
}
