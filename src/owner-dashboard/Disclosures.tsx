import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/i18n.tsx';
import { api, download, errorText } from '../lib/api.ts';
import { can, LoadState, Message, PageTitle, useLoad, useSession } from './ui.tsx';

const STATUSES = ['complete', 'missing', 'review', 'due', 'not_applicable'] as const;
interface Item {
  id: string;
  item_key: string;
  label: string;
  status: string;
  notes: string | null;
  due_at: string | null;
}
interface Resp {
  items: Item[];
  reminder: { interval_days: number; enabled: number } | null;
  missingDetails: string[];
}

export default function DisclosuresPage() {
  const { t } = useI18n();
  const { user } = useSession();
  const editable = can(user, 'profile_edit');
  const { data, error, loading, reload } = useLoad<Resp>('/api/owner/disclosures');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [interval, setInterval_] = useState('7');
  const [enabled, setEnabled] = useState(true);
  useEffect(() => {
    if (data?.reminder) {
      setInterval_(String(data.reminder.interval_days));
      setEnabled(!!data.reminder.enabled);
    }
  }, [data]);
  const patch = async (id: string, body: Record<string, unknown>) => {
    setMsg(null);
    try {
      await api(`/api/owner/disclosures/${id}`, { method: 'PATCH', json: body });
      setMsg({ kind: 'ok', text: t('common.saved') });
      void reload();
    } catch (e) {
      setMsg({ kind: 'error', text: errorText(e, t) });
    }
  };
  return (
    <>
      <PageTitle title={t('disc.title')} />
      <p className="muted">{t('disc.help')}</p>
      {msg && <Message kind={msg.kind}>{msg.text}</Message>}
      <LoadState loading={loading && !data} error={error} onRetry={reload} />
      {data && (
        <div className="stack">
          {data.missingDetails.length > 0 && (
            <div className="notice notice-warn">
              <strong style={{ fontWeight: 500 }}>{t('disc.autoMissing')}:</strong> {data.missingDetails.join(', ')}
            </div>
          )}
          <div className="table-wrap">
            <table className="checklist-table">
              <thead>
                <tr>
                  <th>{t('dash.disclosures')}</th>
                  <th>{t('imp.status')}</th>
                  <th>{t('disc.dueDate')}</th>
                  <th>{t('disc.notes')}</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((i) => (
                  <tr key={i.id}>
                    <td>
                      {i.label}
                      <span className="sub">
                        <span className={`chip chip-${i.status}`}>{t(`disc.status.${i.status}` as 'disc.status.complete')}</span>
                      </span>
                    </td>
                    <td>
                      <label className="visually-hidden" htmlFor={`st-${i.id}`}>
                        {i.label}
                      </label>
                      <select id={`st-${i.id}`} value={i.status} disabled={!editable} onChange={(e) => patch(i.id, { status: e.target.value })}>
                        {STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {t(`disc.status.${s}`)}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <label className="visually-hidden" htmlFor={`due-${i.id}`}>
                        {t('disc.dueDate')}
                      </label>
                      <input id={`due-${i.id}`} type="date" defaultValue={i.due_at ?? ''} disabled={!editable} onBlur={(e) => e.target.value !== (i.due_at ?? '') && patch(i.id, { due_at: e.target.value })} />
                    </td>
                    <td>
                      <label className="visually-hidden" htmlFor={`n-${i.id}`}>
                        {t('disc.notes')}
                      </label>
                      <input id={`n-${i.id}`} type="text" maxLength={500} defaultValue={i.notes ?? ''} disabled={!editable} onBlur={(e) => e.target.value !== (i.notes ?? '') && patch(i.id, { notes: e.target.value })} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <form
            className="card"
            style={{ maxWidth: 560 }}
            onSubmit={async (e) => {
              e.preventDefault();
              setMsg(null);
              try {
                await api('/api/owner/reminder', { method: 'PUT', json: { interval_days: Number(interval), enabled } });
                setMsg({ kind: 'ok', text: t('common.saved') });
              } catch (e2) {
                setMsg({ kind: 'error', text: errorText(e2, t) });
              }
            }}
          >
            <h2>{t('disc.reminder')}</h2>
            <fieldset disabled={!editable} style={{ border: 'none', padding: 0, margin: 0 }}>
              <div className="field">
                <label htmlFor="rem-int">{t('disc.interval')}</label>
                <input id="rem-int" type="number" min={1} max={90} value={interval} onChange={(e) => setInterval_(e.target.value)} />
                <span className="help">{t('disc.defaultNote')}</span>
              </div>
              <label className="checkbox">
                <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
                {t('disc.enabled')}
              </label>
              <div className="row">
                <button className="btn btn-primary" type="submit">
                  {t('common.save')}
                </button>
                <button type="button" className="btn" onClick={() => download('/api/owner/reminder.ics', 'stock-update-reminder.ics').catch((e) => setMsg({ kind: 'error', text: errorText(e, t) }))}>
                  {t('disc.ics')}
                </button>
              </div>
            </fieldset>
          </form>
        </div>
      )}
    </>
  );
}
