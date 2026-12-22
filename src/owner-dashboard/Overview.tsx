import { api } from '../lib/api.ts';
import { Link } from 'react-router-dom';
import { useI18n } from '../i18n/i18n.tsx';
import { formatDateTime } from '../lib/format.ts';
import { LoadState, PageTitle, useLoad } from './ui.tsx';

interface Overview {
  services?:{id:string;status:string;category:string;requested_at:string}[];
  invalidRows:number|null;
  reviewedAt:string|null;
  account?: {plan:string;kind:string;managed:boolean;analytics:string|null};
  counts: { active: number; archived: number; inStock: number; lowStock: number; outOfStock: number; unknown: number };
  draft: { website:string[]; revision: number; added: number; changed: number; removed: number; hasChanges: boolean };
  lastPublication: { version: number; publishedAt: string; itemCount: number; action: string; by: string | null } | null;
  reminder: { enabled: boolean; intervalDays: number; nextDueAt: string | null; overdue: boolean; daysRemaining: number | null };
  checklist: { total: number; complete: number; attention: number };
  missingDetails: string[];
  recentActivity: { action: string; created_at: string; user_name: string | null }[];
}

export function OverviewPage() {
  const { t, lang } = useI18n();
  const { data, error, loading, reload } = useLoad<Overview>('/api/owner/overview');
  async function request(json:object) {
    try {await api('/api/owner/service-request',{method:'POST',json}); await reload();}
    catch { window.alert('Request could not be saved. Refresh and try again.'); }
  }
  return (
    <>
      <PageTitle title={t('ov.title')} />
      <LoadState loading={loading && !data} error={error} onRetry={reload} />
      {data && (
        <div className="stack">
          <section className="card stack">
            <strong>Stock verification · {data.reviewedAt?formatDateTime(data.reviewedAt,lang):'Not confirmed for this version'}</strong>
            <span>{data.draft.added+data.draft.changed+data.draft.removed} pending medicines · {data.draft.website.length} website changes</span>
            <div className="row"><Link to="/dashboard/inventory">Update medicines</Link><Link to="/dashboard/import">Upload inventory</Link>
            <Link className="btn btn-primary" to="/dashboard/history">{data.draft.hasChanges?'Review changes':'Review or confirm unchanged stock'}</Link></div>
          </section>
          {data.reminder.enabled && data.reminder.overdue && (
            <div className="notice notice-warn" role="status">
              {t('ov.overdue')}{' '}
              <Link to="/dashboard/import">{t('dash.import')}</Link>
            </div>
          )}
          {data.account && <div className="notice">
            <strong style={{textTransform:'capitalize'}}>{data.account.plan} · {data.account.kind ?? 'Existing store'}</strong>
            <p><strong>{t('ov.revenue')}</strong> · {t('ov.salesMissing')}</p>
            <p>{t('ov.netSales')}</p>
            {data.account.analytics && <p>Recent activity · {data.recentActivity.length} events in the latest 10 entries
              {data.account.analytics==='advanced' && ' · '+data.recentActivity.filter(a=>a.action.startsWith('inventory.')).length+' inventory events'}</p>}
          </div>}
          {data.invalidRows!==null && <p>Rows needing attention in the latest import · {data.invalidRows}</p>}
          {data.reviewedAt && <p>Stock reviewed without changes · {formatDateTime(data.reviewedAt,lang)}</p>}
          {data.services && <section className="card stack"><h2>Managed edits</h2>
            <p>Request assistance here. Publishing requires a separate owner review.</p>
            <div className="row">{['stock','details'].map(category=><button className="btn" key={category} onClick={()=>request({category})}>Request {category} update</button>)}</div>
            {data.services.map(row=><div className="row" key={row.id}>{formatDateTime(row.requested_at,lang)} · {row.category} · {row.status}
              {row.status==='requested' && <><button className="btn" onClick={()=>request({id:row.id,status:'approved'})}>Approve request</button>
              <button className="btn" onClick={()=>request({id:row.id,status:'cancelled'})}>Cancel</button></>}</div>)}
          </section>}
          <div className="stats">
            {(
              [
                ['ov.active', data.counts.active],
                ['ov.inStock', data.counts.inStock],
                ['ov.low', data.counts.lowStock],
                ['ov.out', data.counts.outOfStock],
                ['ov.unknown', data.counts.unknown],
                ['ov.archived', data.counts.archived],
              ] as const
            ).map(([k, v]) => (
              <div className="stat" key={k}>
                <div className="value">{v}</div>
                <div className="label">{t(k)}</div>
              </div>
            ))}
          </div>
          <div className="grid-2" style={{ gap: 16 }}>
            <div className="card">
              <h2>{t('ov.draft')}</h2>
              <p>{data.draft.hasChanges ? t('ov.draftDetail', { added: data.draft.added, changed: data.draft.changed, removed: data.draft.removed }) : t('ov.noDraft')}</p>
              {data.draft.hasChanges && (
                <Link className="btn btn-primary" to="/dashboard/history">
                  {t('ov.publishNow')}
                </Link>
              )}
            </div>
            <div className="card">
              <h2>{t('ov.lastPublish')}</h2>
              {data.lastPublication ? (
                <p>
                  {formatDateTime(data.lastPublication.publishedAt, lang)} ({t('common.ist')})
                  <span className="sub">{t('ov.versionBy', { version: data.lastPublication.version, by: data.lastPublication.by ?? '—' })}</span>
                </p>
              ) : (
                <p>{t('ov.never')}</p>
              )}
              <h3>{t('ov.nextDue')}</h3>
              <p>
                {data.reminder.nextDueAt ? `${formatDateTime(data.reminder.nextDueAt, lang)} (${t('common.ist')})` : '—'}
                {data.reminder.daysRemaining !== null && (
                  <span className={`chip ${data.reminder.daysRemaining > 0 ? 'chip-in_stock' : 'chip-out_of_stock'}`} style={{ marginLeft: 8 }}>
                    {data.reminder.daysRemaining > 0
                      ? t('ov.daysRemaining', { days: data.reminder.daysRemaining })
                      : t('ov.daysOverdue', { days: Math.abs(data.reminder.daysRemaining) })}
                  </span>
                )}
              </p>
            </div>
          </div>
          <div className="grid-2" style={{ gap: 16 }}>
            <div className="card">
              <h2>{t('ov.missing')}</h2>
              {data.missingDetails.length === 0 ? (
                <p>{t('ov.noneMissing')}</p>
              ) : (
                <ul>
                  {data.missingDetails.map((m) => (
                    <li key={m}>
                      <code>{m}</code>
                    </li>
                  ))}
                </ul>
              )}
              <p className="small muted">
                {t('dash.disclosures')}: {data.checklist.complete}/{data.checklist.total} · <Link to="/dashboard/disclosures">{t('dash.disclosures')}</Link>
              </p>
            </div>
            <div className="card">
              <h2>{t('ov.quick')}</h2>
              <div className="row">
                <Link className="btn" to="/dashboard/import">
                  {t('dash.import')}
                </Link>
                <Link className="btn" to="/dashboard/inventory/new">
                  {t('dash.addMedicine')}
                </Link>
                <Link className="btn" to="/dashboard/history">
                  {t('dash.history')}
                </Link>
                <Link className="btn" to="/dashboard/qr">
                  {t('dash.qr')}
                </Link>
              </div>
            </div>
          </div>
          <div>
            <h2>{t('ov.recent')}</h2>
            <div className="table-wrap">
              <table>
                <tbody>
                  {data.recentActivity.map((a, i) => (
                    <tr key={i}>
                      <td>{formatDateTime(a.created_at, lang)}</td>
                      <td>
                        <code>{a.action}</code>
                      </td>
                      <td>{a.user_name ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
