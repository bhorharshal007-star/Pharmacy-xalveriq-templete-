import googleMark from '../assets/google-g.png';
import pharmacistPhoto from '../assets/pharmacy-shelves.jpg';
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
import { BrandMark } from '../public-site/PublicLayout.tsx';
import type { PublicProfile } from '../public-site/store.tsx';

// Heavier dashboard sections are split further so the first dashboard paint stays small.
const ImportPage = lazy(() => import('./ImportPage.tsx'));
const HistoryPage = lazy(() => import('./History.tsx'));
const ProfilePage = lazy(() => import('./Profile.tsx'));
const DisclosuresPage = lazy(() => import('./Disclosures.tsx'));
const QrPage = lazy(() => import('./Qr.tsx'));
const ReportsPage = lazy(() => import('./Reports.tsx'));
const SettingsPage = lazy(() => import('./Settings.tsx'));
const StaffPage = lazy(() => import('./Staff.tsx'));
const AdminConsole = lazy(() => import('./AdminConsole.tsx'));

interface SessionResponse {
  authenticated: boolean;
  user?: SessionUser;
  store?: { slug: string };
  csrfToken?: string;
}

export default function DashboardApp() {
  const [expired, setExpired] = useState(false);
  const [session, setSession] = useState<SessionResponse | null>(null);
  const loc = useLocation();
  const refresh = useCallback(async () => {
    try {
      const s = await api<SessionResponse>('/api/auth/session');
      setCsrf(s.csrfToken ?? null);
      if (s.authenticated) setExpired(false);
      setSession(s);
    } catch {
      setSession({ authenticated: false });
    }
  }, []);
  useEffect(() => {
    void refresh();
    const onUnauth = () => { setExpired(true); setSession({ authenticated: false }); };
    window.addEventListener('xps:unauthenticated', onUnauth);
    return () => window.removeEventListener('xps:unauthenticated', onUnauth);
  }, [refresh]);

  if (!session) return <p className="container section">…</p>;
  if (!session.authenticated) {
    if (loc.pathname !== '/login') return <Navigate to={loc.pathname === '/admin' ? '/login?workspace=admin' : '/login'} replace state={{ from: loc.pathname, expired }} />;
    return <LoginPage onDone={refresh} />;
  }
  if (loc.pathname === '/login') return <Navigate to={session.user?.role === 'admin' ? '/admin' : '/dashboard'} replace />;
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
      {loc.pathname === '/admin'
        ? session.user?.role === 'admin' ? <Suspense fallback={<p role="status">Loading…</p>}><AdminConsole /></Suspense> : <Navigate to="/dashboard" replace />
        : <DashboardShell key={session.store?.slug} />}
    </SessionCtx.Provider>
  );
}

function LoginPage({ onDone }: { onDone: () => Promise<void> }) {
  const { t, pick } = useI18n();
  const loc = useLocation();
  const nav = useNavigate();
  const [google, setGoogle] = useState(false);
  const [previewGoogle, setPreviewGoogle] = useState(false);
  const [store, setStore] = useState<PublicProfile | null>(null);
  const [email, setEmail] = useState(() => localStorage.getItem('xps:remember-email') ?? '');
  const [remember, setRemember] = useState(() => !!localStorage.getItem('xps:remember-email'));
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const googleResult = new URLSearchParams(loc.search).get('google');
  const adminWorkspace = new URLSearchParams(loc.search).get('workspace') === 'admin';

  useEffect(() => {
    document.title = t('login.title');
    api<{google:boolean}>('/api/auth/options').then(options => setGoogle(options.google)).catch(() => setGoogle(false));
    api<{defaultStoreSlug:string;mode:string}>('/api/public/config')
      .then(config => {
        setPreviewGoogle(config.mode !== 'production' && new URLSearchParams(loc.search).get('preview') === 'providers');
        return api<{profile:PublicProfile}>('/api/public/pharmacy/' + config.defaultStoreSlug);
      })
      .then(result => setStore(result.profile))
      .catch(() => undefined);
  }, [t, loc.search]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api('/api/auth/login', { method: 'POST', json: { email: email.trim(), password, remember } });
      if (remember) localStorage.setItem('xps:remember-email', email.trim());
      else localStorage.removeItem('xps:remember-email');
      await onDone();
      const signedIn = await api<SessionResponse>('/api/auth/session');
      nav((loc.state as { from?: string } | null)?.from ?? (signedIn.user?.role === 'admin' ? '/admin' : '/dashboard'), { replace: true });
    } catch (error) {
      setErr(errorText(error, t));
      setBusy(false);
    }
  };

  return (
    <main className="login-wrap">
      <div className="login-form-side">
        <div className="login-topline">
          <div className="owner-wordmark"><IconStore size={20} /> Xalveriq</div>
          <LanguageToggle />
        </div>
        <div className="login-form-inner">
          <Link to="/" className="login-back">← {pick('Back to pharmacy','फ़ार्मेसी पर वापस जाएँ')}</Link>
          {adminWorkspace ? <div className="login-store"><span className="brand-mark" aria-hidden="true" style={{width:38,height:38}}>X</span><span>{pick('Xalveriq administration','Xalveriq प्रशासन')}</span></div>
            : store && <div className="login-store"><BrandMark p={store} size={38} /><span>{pick(store.business_name,store.business_name_hi)}</span></div>}
          <h1>{t('login.title')}</h1>
          <p className="login-lead">{adminWorkspace ? pick('Sign in to manage the pharmacies assigned to your Xalveriq account.','अपने Xalveriq खाते को सौंपी गई फ़ार्मेसियों को प्रबंधित करने के लिए साइन इन करें।') : t('login.lead')}</p>
          {(loc.state as { expired?: boolean } | null)?.expired && <div className="notice" role="status">{t('err.unauthenticated')}</div>}
          {err && <div className="notice notice-error" role="alert">{err}</div>}
          {googleResult && <div className="notice notice-error" role="alert">{pick('Google sign-in could not finish. Try your email or contact support.','Google साइन इन पूरा नहीं हुआ। ईमेल से प्रयास करें या सहायता लें।')}</div>}
          {google && <a className="google-entry" href="/api/auth/google"><img src={googleMark} alt="" />{pick('Continue with Google','Google से जारी रखें')}</a>}
          {!google && previewGoogle && <><p className="login-preview-label">{pick('Local design preview · Google sign-in is unavailable','स्थानीय डिज़ाइन पूर्वावलोकन · Google साइन इन उपलब्ध नहीं है')}</p><button className="google-entry" type="button" disabled><img src={googleMark} alt="" />{pick('Continue with Google','Google से जारी रखें')}</button></>}
          {(google || previewGoogle) && <div className="access-divider">{pick('or sign in with email','या ईमेल से साइन इन करें')}</div>}
          <form onSubmit={submit} aria-busy={busy}>
            <div className="field">
              <label htmlFor="email">{t('login.email')}</label>
              <input id="email" type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} />
            </div>
            <div className="field">
              <div className="login-label-row"><label htmlFor="password">{t('login.password')}</label><a href="https://xalveriq.vercel.app/#contact">{pick('Forgot password?','पासवर्ड भूल गए?')}</a></div>
              <div className="login-password">
                <input id="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} />
                <button type="button" aria-label={showPassword ? pick('Hide entered text','दर्ज पाठ छिपाएँ') : pick('Show entered text','दर्ज पाठ दिखाएँ')} aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)}>{showPassword ? pick('Hide','छिपाएँ') : pick('Show','दिखाएँ')}</button>
              </div>
            </div>
            <label className="login-remember"><input type="checkbox" checked={remember} onChange={event => setRemember(event.target.checked)} />{pick('Remember me','मुझे याद रखें')}</label>
            <button className="btn btn-primary login-submit" type="submit" disabled={busy}>{busy ? t('login.signingIn') : t('login.submit')}</button>
          </form>
          <Link className="login-workspace-link" to={adminWorkspace ? '/login' : '/login?workspace=admin'}>{adminWorkspace ? pick('Pharmacy owner sign in','फ़ार्मेसी मालिक साइन इन') : pick('Xalveriq administrator sign in','Xalveriq व्यवस्थापक साइन इन')}</Link>
        </div>
        <div className="login-footer"><Link to="/privacy">{t('nav.privacy')}</Link><a href="https://xalveriq.vercel.app/#contact">{pick('Support','सहायता')}</a><span>Powered by Xalveriq</span></div>
      </div>
      <aside className="login-visual">
        <img src={pharmacistPhoto} alt={pick('Pharmacist working among medicine shelves','दवा की अलमारियों के पास काम करता फार्मासिस्ट')} />
        <div className="login-visual-panel"><strong>{pick('Your pharmacy, always up to date.','आपकी फ़ार्मेसी, हमेशा अपडेट।')}</strong><p>{pick('Manage inventory, publish availability and keep customers informed.','स्टॉक संभालें, उपलब्धता प्रकाशित करें और ग्राहकों को जानकारी दें।')}</p></div>
      </aside>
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
      ['/dashboard/staff', 'dash.staff', <IconUser key="i" />],
      ['/dashboard/settings', 'dash.settings', <IconSettings key="i" />],
    ],
  },
];

function DashboardShell() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [adminStores, setAdminStores] = useState<{slug:string;businessName:string}[]>([]);
  const [switchError, setSwitchError] = useState('');
  const loc = useLocation();
  const nav = useNavigate();
  useEffect(() => setOpen(false), [loc.pathname]);
  const ctx = useSession();
  useEffect(() => {
    if (ctx.user.role === 'admin') api<{stores:{slug:string;businessName:string}[]}>('/api/auth/stores')
      .then(result => setAdminStores(result.stores)).catch(() => setSwitchError('Could not load authorised pharmacies.'));
  }, [ctx.user.role]);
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
          {ctx.user.role === 'admin' && <select aria-label="Authorised pharmacy" value={ctx.store.slug} onChange={async event => {
            try { setSwitchError(''); await api('/api/auth/switch',{method:'POST',json:{store:event.target.value}}); await ctx.refresh(); nav('/dashboard'); }
            catch (error) { setSwitchError(errorText(error,t)); }
          }}>{adminStores.map(store => <option key={store.slug} value={store.slug}>{store.businessName}</option>)}</select>}
          <a className="btn btn-small" href="/" target="_blank" rel="noopener">
            <IconExternal size={16} />
            <span className="hide-sm">{t('dash.viewSite')}</span>
          </a>
          <LanguageToggle />
        </div>
      </header>
      {switchError && <div className="notice notice-error" role="alert">{switchError}</div>}
      <div className="dash-body">
        <nav id="dash-side" className={`dash-side${open ? ' open' : ''}`} aria-label="Dashboard">
          <p className="who">{t('dash.signedInAs', { name: ctx.user.displayName, role: t(`dash.role.${ctx.user.role}`) })}</p>
          {ctx.user.role === 'admin' && <NavLink className="side-link" to="/admin"><IconHome/><span>{t('dash.admin')}</span></NavLink>}
          {MENU.map((g) => (
            <div key={g.group}>
              <p className="group-label">{t(g.group)}</p>
              <ul>
                {g.items.filter(([to]) => to !== '/dashboard/staff' || ctx.user.role !== 'staff').map(([to, key, icon]) => (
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
              <Route path="staff" element={<StaffPage />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </Suspense>
        </main>
      </div>
    </div>
  );
}

