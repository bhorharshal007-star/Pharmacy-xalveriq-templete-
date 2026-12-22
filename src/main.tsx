import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import '@fontsource-variable/plus-jakarta-sans/wght.css';
import '@fontsource/google-sans-flex/latin-400.css';
import '@fontsource/google-sans-flex/latin-500.css';
import '@fontsource/google-sans-flex/latin-600.css';
import '@fontsource/noto-sans-devanagari/devanagari-400.css';
import '@fontsource/noto-sans-devanagari/devanagari-500.css';
import './styles.css';
import { I18nProvider } from './i18n/i18n.tsx';
import { PublicLayout } from './public-site/PublicLayout.tsx';
import { AboutPage, ContactPage, HomePage, LicencePharmacistPage, NotFoundPage, PrivacyPage } from './public-site/pages.tsx';
import { MedicinesPage } from './public-site/MedicineSearch.tsx';

// The owner dashboard is a separate lazily loaded bundle; public visitors never download it.
const DashboardApp = import.meta.env.VITE_PUBLIC_DEMO === '1'
  ? function Locked() { return <main className="container section"><h1>Fictional store preview</h1><p>Owner sign-in is disabled in this demo.</p><a className="btn" href="/">Return to the store</a></main>; }
  : lazy(() => import('./owner-dashboard/DashboardApp.tsx'));

function Loading() {
  return <p className="container section" role="status">…</p>;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <BrowserRouter basename={location.pathname.match(/^\/p\/[a-z0-9-]{3,48}(?=\/|$)/)?.[0]??'/'}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route index element={<HomePage />} />
            <Route path="medicines" element={<MedicinesPage />} />
            <Route path="licence" element={<LicencePharmacistPage />} />
            <Route path="pharmacist" element={<Navigate to="/licence#pharmacist" replace />} />
            <Route path="about" element={<AboutPage />} />
            <Route path="contact" element={<ContactPage />} />
            <Route path="privacy" element={<PrivacyPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
          <Route
            path="/login"
            element={
              <Suspense fallback={<Loading />}>
                <DashboardApp />
              </Suspense>
            }
          />
          <Route
            path="/dashboard/*"
            element={
              <Suspense fallback={<Loading />}>
                <DashboardApp />
              </Suspense>
            }
          />
          <Route path="/admin" element={<Suspense fallback={<Loading />}><DashboardApp /></Suspense>} />
        </Routes>
      </BrowserRouter>
    </I18nProvider>
  </StrictMode>,
);
