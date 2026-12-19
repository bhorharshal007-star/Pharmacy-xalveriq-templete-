import { useState } from 'react';
import { useI18n } from '../i18n/i18n.tsx';
import { download, errorText } from '../lib/api.ts';
import { formatDateTime } from '../lib/format.ts';
import { can, LoadState, Message, PageTitle, useLoad, useSession } from './ui.tsx';

interface Overview {
  store: { slug: string };
  counts: { active: number; archived: number; inStock: number; lowStock: number; outOfStock: number; unknown: number };
  lastPublication: { version: number; publishedAt: string; itemCount: number } | null;
  missingDetails: string[];
  checklist: { total: number; complete: number; attention: number };
}
interface Activity {
  activity: { id: string; action: string; created_at: string; user_name: string | null; detail_json: string }[];
}

export default function ReportsPage({ section }: { section: 'reports' | 'backup' }) {
  const { t, lang } = useI18n();
  const { user } = useSession();
  const ov = useLoad<Overview>('/api/owner/overview');
  const act = useLoad<Activity>(section === 'reports' ? '/api/owner/activity' : null);
  const [err, setErr] = useState<string | null>(null);
  const dl = (path: string, name: string) => download(path, name).catch((e) => setErr(errorText(e, t)));
  const canExport = can(user, 'export');

  if (section === 'backup')
    return (
      <>
        <PageTitle title={t('dash.backup')} />
        <p className="muted">{t('rep.help')}</p>
        {err && <Message kind="error">{err}</Message>}
        <div className="row">
          {canExport && (
            <>
              <button className="btn" onClick={() => dl('/api/owner/export/inventory.csv', 'inventory.csv')}>
                {t('rep.inventoryCsv')}
              </button>
              <button className="btn" onClick={() => dl('/api/owner/export/publications.csv', 'publications.csv')}>
                {t('rep.publicationsCsv')}
              </button>
              <button className="btn" onClick={() => dl('/api/owner/export/activity.csv', 'activity.csv')}>
                {t('rep.activityCsv')}
              </button>
            </>
          )}
          {user.role !== 'staff' && (
            <button className="btn btn-primary" onClick={() => dl('/api/owner/export/backup.json', 'backup.json')}>
              {t('rep.backup')}
            </button>
          )}
        </div>
        <p className="small muted" style={{ marginTop: 16 }}>
          Server-level backup and restore (whole database) are run by the support person with <code>npm run db:backup</code> and <code>npm run db:restore</code>. See docs/DEPLOYMENT.md.
        </p>
      </>
    );

  const o = ov.data;
  return (
    <>
      <PageTitle title={t('rep.title')}>
        <button className="btn no-print" onClick={() => window.print()}>
          {t('rep.printSummary')}
        </button>
      </PageTitle>
      <p className="muted">{t('rep.help')}</p>
      {err && <Message kind="error">{err}</Message>}
      <LoadState loading={ov.loading && !o} error={ov.error} onRetry={ov.reload} />
      {o && (
        <div className="print-area stack">
          <div className="card">
            <h2>{t('rep.summary')}</h2>
            <p className="small muted">{t('rep.generated', { date: formatDateTime(new Date().toISOString(), lang), tz: t('common.ist'), name: user.displayName })}</p>
            <dl className="facts">
              <dt>{t('ov.active')}</dt>
              <dd>{o.counts.active}</dd>
              <dt>{t('ov.inStock')}</dt>
              <dd>{o.counts.inStock}</dd>
              <dt>{t('ov.low')}</dt>
              <dd>{o.counts.lowStock}</dd>
              <dt>{t('ov.out')}</dt>
              <dd>{o.counts.outOfStock}</dd>
              <dt>{t('ov.unknown')}</dt>
              <dd>{o.counts.unknown}</dd>
              <dt>{t('ov.archived')}</dt>
              <dd>{o.counts.archived}</dd>
              <dt>{t('ov.lastPublish')}</dt>
              <dd>{o.lastPublication ? `v${o.lastPublication.version} · ${formatDateTime(o.lastPublication.publishedAt, lang)} · ${o.lastPublication.itemCount}` : t('ov.never')}</dd>
              <dt>{t('dash.disclosures')}</dt>
              <dd>
                {o.checklist.complete}/{o.checklist.total}
              </dd>
              <dt>{t('ov.missing')}</dt>
              <dd>{o.missingDetails.length ? o.missingDetails.join(', ') : '—'}</dd>
            </dl>
            <p className="small muted" style={{ marginTop: 8 }}>
              {t('rep.help')}
            </p>
          </div>
          <div className="row no-print">
            {canExport && (
              <>
                <button className="btn" onClick={() => dl('/api/owner/export/inventory.csv', 'inventory.csv')}>
                  {t('rep.inventoryCsv')}
                </button>
                <button className="btn" onClick={() => dl('/api/owner/export/publications.csv', 'publications.csv')}>
                  {t('rep.publicationsCsv')}
                </button>
                <button className="btn" onClick={() => dl('/api/owner/export/activity.csv', 'activity.csv')}>
                  {t('rep.activityCsv')}
                </button>
              </>
            )}
          </div>
          <h2>{t('rep.activity')}</h2>
          <LoadState loading={act.loading && !act.data} error={act.error} onRetry={act.reload} />
          {act.data && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('pub.when', { tz: t('common.ist') })}</th>
                    <th>{t('pub.action')}</th>
                    <th>{t('pub.by')}</th>
                    <th>{t('pub.note')}</th>
                  </tr>
                </thead>
                <tbody>
                  {act.data.activity.map((a) => (
                    <tr key={a.id}>
                      <td className="small">{formatDateTime(a.created_at, lang)}</td>
                      <td>
                        <code>{a.action}</code>
                      </td>
                      <td>{a.user_name ?? '—'}</td>
                      <td><AuditDetail raw={a.detail_json}/></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </>
  );
}

function AuditDetail({raw}:{raw:string}) {
  let detail: Record<string,unknown>;
  try { detail=JSON.parse(raw) as Record<string,unknown>; }
  catch { return <span>—</span>; }
  const before=detail.before as Record<string,unknown>|null|undefined;
  const after=detail.after as Record<string,unknown>|null|undefined;
  if (!before && !after) return <span>{Object.entries(detail).map(([key,value])=>`${key}: ${String(value)}`).join(' · ') || '—'}</span>;
  const fields=[...new Set([...Object.keys(before??{}),...Object.keys(after??{})])];
  return <details><summary>{fields.length} {fields.length===1?'field':'fields'}</summary>
    <dl>{fields.map(field=><div key={field}><dt>{field}</dt><dd>{String(before?.[field]??'—')} → {String(after?.[field]??'—')}</dd></div>)}</dl>
  </details>;
}
