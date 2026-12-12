import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { hasSavedLanguage, LanguageToggle, useI18n } from '../i18n/i18n.tsx';
import { StoreProvider, useStore } from './store.tsx';

const NAV = [
  ['/', 'nav.home'],
  ['/medicines', 'nav.medicines'],
  ['/licence', 'nav.licence'],
  ['/pharmacist', 'nav.pharmacist'],
  ['/about', 'nav.about'],
  ['/contact', 'nav.contact'],
] as const;

export function PublicLayout() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}

function Shell() {
  const { t, pick, setLang } = useI18n();
  const { store, error, status, reload } = useStore();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    if (store && !hasSavedLanguage() && store.profile.default_language === 'hi') setLang('hi');
  }, [store, setLang]);
  useEffect(() => {
    if (store) document.title = pick(store.profile.business_name, store.profile.business_name_hi);
  }, [store, pick]);
  const name = store ? pick(store.profile.business_name, store.profile.business_name_hi) : '';
  const brandStyle = store?.profile.accent_color ? ({ '--brand': store.profile.accent_color } as React.CSSProperties) : undefined;

  return (
    <>
      <a href="#main" className="skip-link">
        {t('nav.skip')}
      </a>
      {store?.profile.is_demo && (
        <div className="demo-banner" role="note">
          <div className="container">{t('demo.banner')}</div>
        </div>
      )}
      <header className="site-header">
        <div className="container bar">
          <Link to="/" className="brand" style={brandStyle}>
            <span className="brand-mark" aria-hidden="true">
              {(store?.profile.business_name ?? '+').trim().charAt(0).toUpperCase()}
            </span>
            <span className="name">{name || ' '}</span>
          </Link>
          <nav className="nav-desktop" aria-label="Main">
            {NAV.map(([to, key]) => (
              <NavLink key={to} to={to} end={to === '/'}>
                {t(key)}
              </NavLink>
            ))}
          </nav>
          <div className="header-actions">
            <LanguageToggle />
            <button
              type="button"
              className="btn btn-small menu-toggle"
              aria-expanded={open}
              aria-controls="mobile-nav"
              onClick={() => setOpen((o) => !o)}
            >
              {open ? t('nav.close') : t('nav.menu')}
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
            </ul>
          </nav>
        )}
      </header>
      <main id="main" ref={mainRef} tabIndex={-1}>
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
          <p className="container section" role="status">
            {t('common.loading')}
          </p>
        ) : (
          <Outlet />
        )}
      </main>
      <footer className="site-footer">
        <div className="container stack">
          {store && (
            <p>
              <strong>{name}</strong>
            </p>
          )}
          <p>{t('footer.notice')}</p>
          <p className="row">
            <Link to="/privacy">{t('nav.privacy')}</Link>
            <span aria-hidden="true">·</span>
            <Link to="/login">{t('footer.owner')}</Link>
          </p>
          <p>
            {t('footer.software')}
            {store?.profile.show_xalveriq_credit && (
              <>
                {' '}
                {t('footer.credit')}
              </>
            )}
          </p>
        </div>
      </footer>
    </>
  );
}
