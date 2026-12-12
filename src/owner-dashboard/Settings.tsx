import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/i18n.tsx';
import { api, errorText } from '../lib/api.ts';
import { LoadState, Message, PageTitle, TextField, useLoad, useSession } from './ui.tsx';

interface Resp {
  settings: { show_prices: boolean; low_stock_threshold: number; slug: string };
  members: { display_name: string; email: string; role: string; permissions: string }[];
  mode: string;
}

export default function SettingsPage() {
  const { t } = useI18n();
  const { user } = useSession();
  const { data, error, loading, reload } = useLoad<Resp>('/api/owner/settings');
  const [showPrices, setShowPrices] = useState(true);
  const [threshold, setThreshold] = useState('10');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [pwMsg, setPwMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  useEffect(() => {
    if (data) {
      setShowPrices(data.settings.show_prices);
      setThreshold(String(data.settings.low_stock_threshold));
    }
  }, [data]);
  const owner = user.role === 'owner';
  return (
    <>
      <PageTitle title={t('set.title')} />
      <LoadState loading={loading && !data} error={error} onRetry={reload} />
      {data && (
        <div className="stack" style={{ maxWidth: 640 }}>
          <p className="small muted">{t('set.mode', { mode: data.mode })}</p>
          <form
            className="card"
            onSubmit={async (e) => {
              e.preventDefault();
              setMsg(null);
              try {
                await api('/api/owner/settings', { method: 'PATCH', json: { show_prices: showPrices, low_stock_threshold: Number(threshold) } });
                setMsg({ kind: 'ok', text: t('common.saved') });
              } catch (e2) {
                setMsg({ kind: 'error', text: errorText(e2, t) });
              }
            }}
          >
            {msg && <Message kind={msg.kind}>{msg.text}</Message>}
            {!owner && <p className="notice">{t('set.ownerOnly')}</p>}
            <fieldset disabled={!owner} style={{ border: 'none', padding: 0, margin: 0 }}>
              <label className="checkbox">
                <input type="checkbox" checked={showPrices} onChange={(e) => setShowPrices(e.target.checked)} />
                {t('set.showPrices')}
              </label>
              <div className="field">
                <label htmlFor="thr">{t('set.lowStock')}</label>
                <input id="thr" type="number" min={0} max={100000} value={threshold} onChange={(e) => setThreshold(e.target.value)} aria-describedby="thr-help" />
                <span className="help" id="thr-help">
                  {t('set.lowStockHelp')}
                </span>
              </div>
              <button className="btn btn-primary" type="submit">
                {t('common.save')}
              </button>
            </fieldset>
          </form>
          <form
            className="card"
            onSubmit={async (e) => {
              e.preventDefault();
              setPwMsg(null);
              try {
                await api('/api/auth/password', { method: 'POST', json: { currentPassword: cur, newPassword: next } });
                setPwMsg({ kind: 'ok', text: t('set.passwordChanged') });
                setCur('');
                setNext('');
              } catch (e2) {
                setPwMsg({ kind: 'error', text: errorText(e2, t) });
              }
            }}
          >
            <h2>{t('set.password')}</h2>
            {pwMsg && <Message kind={pwMsg.kind}>{pwMsg.text}</Message>}
            <TextField id="pw-cur" type="password" label={t('set.currentPassword')} value={cur} onChange={setCur} autoComplete="current-password" required />
            <TextField id="pw-new" type="password" label={t('set.newPassword')} value={next} onChange={setNext} autoComplete="new-password" required />
            <button className="btn" type="submit" disabled={!cur || next.length < 10}>
              {t('set.changePassword')}
            </button>
          </form>
          {owner && (
            <div className="card">
              <h2>{t('set.members')}</h2>
              <ul>
                {data.members.map((m) => (
                  <li key={m.email}>
                    {m.display_name} — {m.email} ({t(`dash.role.${m.role as 'owner'}`)})
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </>
  );
}
