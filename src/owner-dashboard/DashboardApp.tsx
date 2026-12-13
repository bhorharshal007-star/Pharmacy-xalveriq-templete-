import { useCallback, useEffect, useState, lazy, Suspense, type FormEvent } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { LanguageToggle, useI18n, type MessageKey } from '../i18n/i18n.tsx';
import { api, errorText, setCsrf } from '../lib/api.ts';
import { SessionCtx, useSession, type SessionState, type SessionUser } from './ui.tsx';
import {
  IconArchive, IconBadge, IconChart, IconChecklist, IconClose, IconExternal, IconHistory, IconHome,
  IconList, IconLogout, IconMenu, IconPlus, IconQr, IconSettings, IconStore, IconUpload, IconUser,
} from '../ui/icons.tsx';
import type { ReactNode } from 'react';
import { OverviewPage } from './Overview.tsx';
import { InventoryPage } from './Inventory.tsx';

// Heavier dashboard sections are split further so the first dashboard paint stays small.
const ImportPage = lazy(() => import('./ImportPage.tsx'));
const HistoryPage = lazy(() => import('./History.tsx'));
const ProfilePage = lazy(() => import('./Profile.tsx'));
const DisclosuresPage = lazy(() => import('./Disclosures.tsx'));
const QrPage = lazy(() => import('./Qr.tsx'));
const ReportsPage = lazy(() => import('./Reports.tsx'));
const SettingsPage = lazy(() => import('./Settings.tsx'));

interface SessionResponse {
  authenticated: boolean;
  user?: SessionUser;
  store?: { slug: string };
  csrfToken?: string;
}

export default function DashboardApp() {
  const [session, setSession] = useState<SessionResponse | null>(null);
  const loc = useLocation();
  const refresh = useCallback(async () => {
    try {
      const s = await api<SessionResponse>('/api/auth/session');
      setCsrf(s.csrfToken ?? null);
      setSession(s);
    } catch {
      setSession({ authenticated: false });
    }
  }, []);
  useEffect(() => {
    void refresh();
    const onUnauth = () => setSession({ authenticated: false });
    window.addEventListener('xps:unauthenticated', onUnauth);
    return () => window.removeEventListener('xps:unauthenticated', onUnauth);
  }, [refresh]);

  if (!session) return <p className="container section">…</p>;
  if (!session.authenticated) {
    if (loc.pathname !== '/login') return <Navigate to="/login" replace state={{ from: loc.pathname, expired: true }} />;
    return <LoginPage onDone={refresh} />;
  }
  if (loc.pathname === '/login') return <Navigate to="/dashboard" replace />;
  const value: SessionState = {
    user: session.user!,
    store: session.store!,
    refresh,
    logout: async () => {
      await api('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
      setCsrf(null);
      setSession({ authenticated: false });
    },
  };
  return (
    <SessionCtx.Provider value={value}>
      <DashboardShell />
    </SessionCtx.Provider>
  );
}

function LoginPage({ onDone }: { onDone: () => Promise<void> }) {
  const { t } = useI18n();
  const loc = useLocation();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    document.title = t('login.title');
  }, [t]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api('/api/auth/login', { method: 'POST', json: { email, password } });
      await onDone();
      nav((loc.state as { from?: string } | null)?.from ?? '/dashboard', { replace: true });
    } catch (e2) {
      setErr(errorText(e2, t));
      setBusy(false);
    }
  };
  return (
    <main className="login-wrap">
      <div className="login-card">
        <div className="spread" style={{ marginBottom: 20 }}>
          <Link to="/" className="text-link small">
            {t('nav.home')}
          </Link>
          <LanguageToggle />
        </div>
        <h1>{t('login.title')}</h1>
        <p className="muted small">{t('login.lead')}</p>
        {(loc.state as { expired?: boolean } | null)?.expired && <div className="notice">{t('err.unauthenticated')}</div>}
        {err && (
          <div className="notice notice-error" role="alert">
            {err}
          </div>
        )}
        <form onSubmit={submit} noValidate>
          <div className="field">
            <label htmlFor="email">{t('login.email')}</label>
            <input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="password">{t('login.password')}</label>
            <input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <button className="btn btn-primary" type="submit" disabled={busy} style={{ width: '100%' }}>
            {busy ? t('login.signingIn') : t('login.submit')}
          </button>
        </form>
        <p className="small muted" style={{ marginTop: 16 }}>
          {t('login.demoHint')}
        </p>
        <p className="small muted" style={{ marginBottom: 0 }}>{t('login.recovery')}</p>
      </div>
    </main>
  );
}

const MENU: { group: MessageKey; items: [string, MessageKey, ReactNode][] }[] = [
  {
    group: 'dash.group.stock',
    items: [
      ['/dashboard', 'dash.overview', <IconHome key="i" />],
      ['/dashboard/inventory', 'dash.inventory', <IconList key="i" />],
      ['/dashboard/inventory/new', 'dash.addMedicine', <IconPlus key="i" />],
      ['/dashboard/import', 'dash.import', <IconUpload key="i" />],
      ['/dashboard/history', 'dash.history', <IconHistory key="i" />],
    ],
  },
  {
    group: 'dash.group.store',
    items: [
      ['/dashboard/profile', 'dash.profile', <IconStore key="i" />],
      ['/dashboard/licence', 'dash.licence', <IconBadge key="i" />],
      ['/dashboard/pharmacist', 'dash.pharmacist', <IconUser key="i" />],
      ['/dashboard/disclosures', 'dash.disclosures', <IconChecklist key="i" />],
    ],
  },
  {
    group: 'dash.group.tools',
    items: [
      ['/dashboard/qr', 'dash.qr', <IconQr key="i" />],
      ['/dashboard/reports', 'dash.reports', <IconChart key="i" />],
      ['/dashboard/backup', 'dash.backup', <IconArchive key="i" />],
      ['/dashboard/settings', 'dash.settings', <IconSettings key="i" />],
    ],
  },
];

function DashboardShell() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const nav = useNavigate();
  useEffect(() => setOpen(false), [loc.pathname]);
  const ctx = useSession();
  return (
    <div className="dash">
      <a href="#dash-main" className="skip-link">
        {t('nav.skip')}
      </a>
      <header className="dash-top">
        <div className="dash-brand">
          <button
            type="button"
            className="icon-btn menu-toggle-dash"
            aria-expanded={open}
            aria-controls="dash-side"
            aria-label={open ? t('nav.close') : t('nav.menu')}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <IconClose size={22} /> : <IconMenu size={22} />}
          </button>
          <span className="brand-mark" aria-hidden="true" style={{ width: 32, height: 32, fontSize: '0.95rem' }}>
            X
          </span>
          <span className="name">{t('dash.title')}</span>
        </div>
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <a className="btn btn-small" href="/" target="_blank" rel="noopener">
            <IconExternal size={16} />
            <span className="hide-sm">{t('dash.viewSite')}</span>
          </a>
          <LanguageToggle />
        </div>
      </header>
      <div className="dash-body">
        <nav id="dash-side" className={`dash-side${open ? ' open' : ''}`} aria-label="Dashboard">
          <p className="who">{t('dash.signedInAs', { name: ctx.user.displayName, role: t(`dash.role.${ctx.user.role}`) })}</p>
          {MENU.map((g) => (
            <div key={g.group}>
              <p className="group-label">{t(g.group)}</p>
              <ul>
                {g.items.map(([to, key, icon]) => (
                  <li key={to}>
                    <NavLink to={to} end>
                      {icon}
                      <span>{t(key)}</span>
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <ul style={{ marginTop: 12, borderTop: '1px solid var(--border-soft)', paddingTop: 8 }}>
            <li>
              <button
                type="button"
                className="side-link"
                onClick={async () => {
                  await ctx.logout();
                  nav('/login', { replace: true });
                }}
              >
                <IconLogout />
                <span>{t('dash.logout')}</span>
              </button>
            </li>
          </ul>
        </nav>
        <main id="dash-main" className="dash-main" tabIndex={-1}>
          <Suspense fallback={<p role="status">{t('common.loading')}</p>}>
            <Routes>
              <Route index element={<OverviewPage />} />
              <Route path="inventory" element={<InventoryPage />} />
              <Route path="inventory/new" element={<InventoryPage startNew />} />
              <Route path="import" element={<ImportPage />} />
              <Route path="history" element={<HistoryPage />} />
              <Route path="profile" element={<ProfilePage section="profile" />} />
              <Route path="licence" element={<ProfilePage section="licences" />} />
              <Route path="pharmacist" element={<ProfilePage section="pharmacists" />} />
              <Route path="disclosures" element={<DisclosuresPage />} />
              <Route path="qr" element={<QrPage />} />
              <Route path="reports" element={<ReportsPage section="reports" />} />
              <Route path="backup" element={<ReportsPage section="backup" />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </Suspense>
        </main>
      </div>
    </div>
  );
}

