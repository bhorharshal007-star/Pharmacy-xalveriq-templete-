import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import en from './en.json';
import hi from './hi.json';

export type Lang = 'en' | 'hi';
export type MessageKey = keyof typeof en;
const DICTS: Record<Lang, Record<string, string>> = { en, hi };
const STORAGE_KEY = 'xps_lang';

interface I18nValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
  /** Picks the Hindi variant of an owner-supplied field when Hindi is selected and a translation exists. */
  pick: (en: string | null | undefined, hi: string | null | undefined) => string;
}
const Ctx = createContext<I18nValue | null>(null);

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'hi') return saved;
  } catch {
    /* storage may be blocked */
  }
  return 'en';
}
export function hasSavedLanguage(): boolean {
  try {
    return !!localStorage.getItem(STORAGE_KEY);
  } catch {
    return false;
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(STORAGE_KEY, l);
    } catch {
      /* ignore */
    }
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const value = useMemo<I18nValue>(
    () => ({
      lang,
      setLang,
      t: (key, vars) => {
        let s = DICTS[lang][key] ?? DICTS.en[key] ?? key;
        if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
        return s;
      },
      pick: (e, h) => (lang === 'hi' && h ? h : e ?? ''),
    }),
    [lang, setLang],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18nValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('I18nProvider missing');
  return v;
}

export function LanguageToggle() {
  const { lang, setLang, t } = useI18n();
  return (
    <button type="button" className="btn btn-small" lang={lang === 'en' ? 'hi' : 'en'} aria-label={t('lang.switchLabel')} onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}>
      {t('lang.switch')}
    </button>
  );
}
