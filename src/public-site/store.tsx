import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from '../lib/api.ts';

export interface Hours {
  days: string;
  open: string;
  close: string;
  note?: string;
}
export interface PublicProfile {
  is_demo: boolean;
  business_name: string;
  business_name_hi: string | null;
  tagline: string | null;
  tagline_hi: string | null;
  address_line: string | null;
  address_line_hi: string | null;
  city: string | null;
  district: string | null;
  state: string | null;
  pincode: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  contact_links_enabled: boolean;
  directions_url: string | null;
  hours: Hours[];
  services: string[];
  about: string | null;
  about_hi: string | null;
  public_url: string | null;
  show_xalveriq_credit: boolean;
  accent_color: string | null;
  default_language: 'en' | 'hi';
  site_title: string | null;
  site_description: string | null;
  map_url: string | null;
  sections: Record<SectionKey, boolean>;
  logo_url: string | null;
  storefront_url: string | null;
}
export type SectionKey = 'quick_access' | 'medicines_preview' | 'about' | 'services' | 'licence_pharmacist' | 'contact';
export interface PublicStore {
  slug: string;
  profile: PublicProfile;
  showPrices: boolean;
  reviewDue?: string | null;
  reviewedAt?: string | null;
  bilingual?: boolean;
  counter?: string | null;
  sampleTypes?: boolean;
  publication: { version: number; publishedAt: string; itemCount: number } | null;
}
interface StoreState {
  store: PublicStore | null;
  error: string | null;
  status: number | null;
  reload: () => void;
}
const Ctx = createContext<StoreState>({ store: null, error: null, status: null, reload: () => undefined });

let slugPromise: Promise<string> | null = null;
export function defaultSlug(): Promise<string> {
  slugPromise ??= api<{ defaultStoreSlug: string }>('/api/public/config').then((c) => c.defaultStoreSlug);
  return slugPromise;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [store, setStore] = useState<PublicStore | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<number | null>(null);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') setNonce(n => n+1); };
    document.addEventListener('visibilitychange', refresh);
    const timer = window.setInterval(refresh, 60_000);
    return () => { document.removeEventListener('visibilitychange', refresh); window.clearInterval(timer); };
  }, []);
  useEffect(() => {
    let live = true;
    setError(null);
    defaultSlug()
      .then(async (slug) => {
        const initial = await api<PublicStore>('/api/public/pharmacy/' + slug);
        if (!initial.sampleTypes || !initial.profile.is_demo) return initial;
        try {
          if (sessionStorage.getItem('xq-sample') === 'hospital') return api<PublicStore>('/api/public/pharmacy/sample-hospital');
        } catch { /* Storage is optional */ }
        return initial;
      })
      .then((s) => live && setStore(normalise(s)))
      .catch((e: { status?: number; message?: string }) => {
        if (!live) return;
        slugPromise = null;
        setStatus(e.status ?? 0);
        setError(e.message ?? 'error');
      });
    return () => {
      live = false;
    };
  }, [nonce]);
  return <Ctx.Provider value={{ store, error, status, reload: () => setNonce((n) => n + 1) }}>{children}</Ctx.Provider>;
}
export const useStore = () => useContext(Ctx);

const SECTION_DEFAULTS: Record<SectionKey, boolean> = { quick_access: true, medicines_preview: true, about: true, services: true, licence_pharmacist: true, contact: true };
/** Fills fields added in later versions so an older API response can never break rendering. */
function normalise(s: PublicStore): PublicStore {
  const p = s.profile;
  return {
    ...s,
    profile: {
      ...p,
      hours: p.hours ?? [],
      services: p.services ?? [],
      sections: { ...SECTION_DEFAULTS, ...(p.sections ?? {}) },
      logo_url: p.logo_url ?? null,
      storefront_url: p.storefront_url ?? null,
      map_url: p.map_url ?? null,
      site_title: p.site_title ?? null,
      site_description: p.site_description ?? null,
    },
  };
}

export function addressLine(p: PublicProfile, pick: (e: string | null, h: string | null) => string): string {
  return [pick(p.address_line, p.address_line_hi), p.city, p.district, p.state, p.pincode].filter(Boolean).join(', ');
}
export const telHref = (n: string) => `tel:${n.replace(/[^+0-9]/g, '')}`;
export const waHref = (n: string) => `https://wa.me/${n.replace(/[^0-9]/g, '')}`;
