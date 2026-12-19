import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../i18n/i18n.tsx';
import { api, errorText } from '../lib/api.ts';

export interface SessionUser {
  email: string;
  displayName: string;
  role: 'admin' | 'owner' | 'staff';
  permissions: string[];
  isDemo: boolean;
}
export interface SessionState {
  user: SessionUser;
  store: { slug: string };
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}
export const SessionCtx = createContext<SessionState | null>(null);
export function useSession(): SessionState {
  const s = useContext(SessionCtx);
  if (!s) throw new Error('no session');
  return s;
}
export const can = (u: SessionUser, p: string) => u.permissions.includes(p);

/** Loads data from an endpoint with loading/error state and a reload function. */
export function useLoad<T>(path: string | null) {
  const { t } = useI18n();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const tRef = useRef(t);
  tRef.current = t;
  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    setError(null);
    try {
      setData(await api<T>(path));
    } catch (e) {
      setError(errorText(e, tRef.current));
    } finally {
      setLoading(false);
    }
  }, [path]);
  useEffect(() => {
    void load();
  }, [load]);
  return { data, error, loading, reload: load, setData };
}

export function LoadState({ loading, error, onRetry }: { loading: boolean; error: string | null; onRetry: () => void }) {
  const { t } = useI18n();
  if (error)
    return (
      <div className="notice notice-error" role="alert">
        {error}{' '}
        <button className="btn btn-small" onClick={onRetry}>
          {t('common.retry')}
        </button>
      </div>
    );
  if (loading) return <p role="status">{t('common.loading')}</p>;
  return null;
}

export function Message({ kind, children }: { kind: 'ok' | 'error' | 'warn' | 'info'; children: ReactNode }) {
  if (!children) return null;
  const cls = kind === 'info' ? 'notice' : `notice notice-${kind}`;
  return (
    <div className={cls} role={kind === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}

/** Accessible modal built on the native <dialog> element (focus trap and Esc handled by the browser). */
export function Modal({ open, title, onClose, children, footer }: { open: boolean; title: string; onClose: () => void; children: ReactNode; footer: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="dlg-title">
      {open && (
        <>
          <div className="dlg-head">
            <h2 id="dlg-title">{title}</h2>
          </div>
          <div className="dlg-body">{children}</div>
          <div className="dlg-foot">{footer}</div>
        </>
      )}
    </dialog>
  );
}

export function useConfirm() {
  const { t } = useI18n();
  const [state, setState] = useState<{ text: string; danger?: boolean; resolve: (v: boolean) => void } | null>(null);
  const confirm = (text: string, danger = false) => new Promise<boolean>((resolve) => setState({ text, danger, resolve }));
  const close = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };
  const dialog = (
    <Modal
      open={!!state}
      title={t('common.confirm')}
      onClose={() => close(false)}
      footer={
        <>
          <button className="btn" onClick={() => close(false)}>
            {t('common.cancel')}
          </button>
          <button className={`btn ${state?.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => close(true)} autoFocus>
            {t('common.confirm')}
          </button>
        </>
      }
    >
      <p>{state?.text}</p>
    </Modal>
  );
  return { confirm, dialog };
}

export function TextField(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  help?: string;
  maxLength?: number;
  id: string;
  lang?: string;
  inputMode?: 'numeric' | 'decimal' | 'tel' | 'email' | 'url' | 'text';
  autoComplete?: string;
}) {
  return (
    <div className="field">
      <label htmlFor={props.id}>
        {props.label}
        {props.required && <span aria-hidden="true"> *</span>}
      </label>
      <input
        id={props.id}
        type={props.type ?? 'text'}
        value={props.value}
        required={props.required}
        maxLength={props.maxLength}
        lang={props.lang}
        inputMode={props.inputMode}
        autoComplete={props.autoComplete}
        aria-describedby={props.help ? `${props.id}-help` : undefined}
        onChange={(e) => props.onChange(e.target.value)}
      />
      {props.help && (
        <span className="help" id={`${props.id}-help`}>
          {props.help}
        </span>
      )}
    </div>
  );
}

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  useEffect(() => {
    document.title = title;
  }, [title]);
  return (
    <div className="spread" style={{ marginBottom: 12 }}>
      <h1 style={{ margin: 0 }}>{title}</h1>
      {children && <div className="row">{children}</div>}
    </div>
  );
}
