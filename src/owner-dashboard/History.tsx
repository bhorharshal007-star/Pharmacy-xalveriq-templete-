import { useState } from 'react';
import { useI18n } from '../i18n/i18n.tsx';
import { api, ApiFailure, errorText } from '../lib/api.ts';
import { formatDateTime, toPaise, rupees } from '../lib/format.ts';
import { StatusChip } from '../public-site/MedicineSearch.tsx';
import { can, LoadState, Message, PageTitle, useConfirm, useLoad, useSession } from './ui.tsx';

interface Draft {
  website:string[];
  websitePreview?:{profile:Record<string,string>;pharmacists:Record<string,string>[];licences:Record<string,string>[]};
  prices?:{sku:string;name:string;pack:string;strength:string;manufacturer:string;ptr:number|null;ptc:number|null;oldPtr:number|null;oldPtc:number|null;basis:string;effective:string}[];
  draftRevision: number;
  currentPublicationId: string | null;
  activeCount: number;
  hasChanges: boolean;
  counts: { added: number; removed: number; changed: number };
  added: { sku: string; name: string; strength: string | null }[];
  removed: { sku: string; name: string; strength: string | null }[];
  changed: { sku: string; name: string; strength: string | null; old_manufacturer:string; new_manufacturer:string;old_composition:string;new_composition:string;old_price:number|null;new_price:number|null;old_availability: string; new_availability: string; old_mrp_paise: number | null; new_mrp_paise: number | null }[];
}
interface Pubs {
  currentPublicationId: string | null;
  publications: { id: string; version_no: number; action: string; item_count: number; note: string | null; created_at: string; created_by_name: string | null; restored_from_id: string | null }[];
}

export default function HistoryPage() {
  const { t, lang } = useI18n();
  const { user } = useSession();
  const draft = useLoad<Draft>('/api/owner/draft');
  const pubs = useLoad<Pubs>('/api/owner/publications');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error' | 'warn'; text: string } | null>(null);
  const { confirm, dialog } = useConfirm();
  const canPublish = can(user, 'publish');
  const refresh = () => Promise.all([draft.reload(), pubs.reload()]);

  const publish = async () => {
    const d = draft.data;
    if (!d) return;
    if (!(await confirm(t('pub.confirm', { count: d.activeCount })))) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ publication: { version_no: number } }>('/api/owner/publications', {
        method: 'POST',
        json: { expectedRevision: d.draftRevision, expectedPublicationId: d.currentPublicationId, confirm: true, note: note.trim() || null },
      });
      setMsg({ kind: 'ok', text: t('pub.done', { version: r.publication.version_no }) });
      setNote('');
    } catch (e) {
      setMsg({ kind: e instanceof ApiFailure && e.status === 409 ? 'warn' : 'error', text: e instanceof ApiFailure && e.status === 409 ? t('pub.stale') : errorText(e, t) });
    } finally {
      setBusy(false);
      void refresh();
    }
  };
  const restore = async (id: string, version: number) => {
    if (!(await confirm(t('pub.confirmRestore', { version })))) return;
    setMsg(null);
    try {
      await api(`/api/owner/publications/${id}/restore`, { method: 'POST', json: { expectedPublicationId: pubs.data?.currentPublicationId ?? null, confirm: true } });
      setMsg({ kind: 'ok', text: t('pub.restored', { version }) });
    } catch (e) {
      setMsg({ kind: e instanceof ApiFailure && e.status === 409 ? 'warn' : 'error', text: e instanceof ApiFailure && e.status === 409 ? t('pub.stale') : errorText(e, t) });
    } finally {
      void refresh();
    }
  };
  const d = draft.data;

  return (
    <>
      <PageTitle title={t('pub.title')} />
      {msg && <Message kind={msg.kind}>{msg.text}</Message>}
      <section className="card stack">
        <h2>{t('pub.draftTitle')}</h2>
        <LoadState loading={draft.loading && !d} error={draft.error} onRetry={draft.reload} />
        {d?.websitePreview&&<details className="card"><summary>Preview website details and photographs</summary>
          <h3>{d.websitePreview.profile.business_name}</h3>
          <p>{[d.websitePreview.profile.address_line,d.websitePreview.profile.phone,d.websitePreview.profile.email].filter(Boolean).join(' · ')}</p>
          <p>{d.websitePreview.profile.about}</p>
          {(JSON.parse(d.websitePreview.profile.hours_json) as Record<string,string>[]).map((h,i)=><p key={i}>{h.days} · {h.open} – {h.close} {h.note}</p>)}
          {['logo','storefront','cover','gallery1','gallery2'].map(k=>d.websitePreview?.profile[k+'_media_id']&&<img key={k} src={'/api/owner/image/'+d.websitePreview.profile[k+'_media_id']} width={110} alt={k}/>)}
          {d.websitePreview.pharmacists.map((r,i)=><p key={i}>{r.photo_media_id&&<img width={90} src={'/api/owner/image/'+r.photo_media_id} alt={r.name}/>} {[r.name,r.registration_number,r.registration_authority,r.qualification].filter(Boolean).join(' · ')}</p>)}
          {d.websitePreview.licences.map((r,i)=><p key={i}>{Object.values(r).filter(Boolean).join(' · ')}</p>)}
        </details>}
        {d?.prices && <details><summary>Review counter prices ({d.prices.length})</summary>
          {d.prices.map(i=><form className="card stack" key={i.sku+'-'+d.draftRevision} onSubmit={async e=>{
            e.preventDefault();
            const fd=new FormData(e.currentTarget);
            const ptr=toPaise(String(fd.get('ptr'))),ptc=toPaise(String(fd.get('ptc')));
            if(typeof ptr!=='number'||typeof ptc!=='number') {setMsg({kind:'error',text:'Enter valid rupee amounts.'});return;}
            try{await api('/api/owner/disclosure-price',{method:'PUT',json:{sku:i.sku,ptr,ptc,basis:fd.get('basis'),effective:fd.get('effective'),revision:d.draftRevision}});await refresh();setMsg({kind:'ok',text:'Saved privately. Review and publish to share.'});}
            catch(e){setMsg({kind:'error',text:errorText(e,t)});}
          }}>
            <strong>{i.name} · {i.strength} · {i.manufacturer} · {i.pack}</strong>
            <p>Published PTR / PTC (₹) · {rupees(i.oldPtr)} / {rupees(i.oldPtc)}</p>
            <div className="row">{(['ptr','ptc'] as const).map(k=><label key={k}>{k.toUpperCase()} (₹)<input type="number" min="0" step=".01" name={k} required defaultValue={i[k]===null?'':i[k]/100}/></label>)}
            <label>Basis<select name="basis" defaultValue={i.basis??'pack'}><option value="pack">Pack</option><option value="unit">Unit</option></select></label>
            <label>Effective date<input type="date" required name="effective" defaultValue={i.effective??''}/></label></div>
            <button className="btn">Save price draft</button>
          </form>)}</details>}
        {d && !d.hasChanges && d.currentPublicationId && canPublish && <button className="btn" disabled={busy} onClick={async()=>{
          if(!await confirm('Confirm you have checked the published stock and it is unchanged?'))return;
          setBusy(true);
          try{await api('/api/owner/review',{method:'POST',json:{publication:d.currentPublicationId,revision:d.draftRevision,confirm:true}});setMsg({kind:'ok',text:'Stock review recorded. Publication unchanged.'});}
          catch(e){setMsg({kind:'error',text:errorText(e,t)});}
          finally{setBusy(false);void refresh();}
        }}>Confirm unchanged stock</button>}
        {d && !d.hasChanges && <p>{t('pub.none')}</p>}
        {d && d.hasChanges && (
          <>
            {!!d.website.length&&<p className="notice">Website changes for approval · {d.website.map(k=>k.replaceAll('_',' ')).join(', ')}</p>}
            <p>{t('ov.draftDetail', d.counts)}</p>
            <div className="grid-2" style={{ gap: 16 }}>
              <DiffList title={`${t('pub.added')} (${d.counts.added})`} rows={d.added.map((r) => `${r.name} ${r.strength ?? ''}`)} />
              <DiffList title={`${t('pub.removed')} (${d.counts.removed})`} rows={d.removed.map((r) => `${r.name} ${r.strength ?? ''}`)} />
            </div>
            {d.changed.length > 0 && (
              <details>
                <summary>
                  {t('pub.changed')} ({d.counts.changed})
                </summary>
                <div className="table-wrap" style={{ maxHeight: 320, overflowY: 'auto', marginTop: 8 }}>
                  <table>
                    <tbody>
                      {d.changed.map((c) => (
                        <tr key={c.sku}>
                          <td>
                            {c.name} <span className="sub">{c.strength}</span>
                            {c.old_composition!==c.new_composition&&<span className="sub">Composition · {c.old_composition||'—'} → {c.new_composition||'—'}</span>}
                            {c.old_manufacturer!==c.new_manufacturer&&<span className="sub">Manufacturer · {c.old_manufacturer||'—'} → {c.new_manufacturer||'—'}</span>}
                            {c.old_price!==c.new_price&&<span className="sub">Price · {rupees(c.old_price)} → {rupees(c.new_price)}</span>}
                          </td>
                          <td>
                            <StatusChip value={c.old_availability} /> → <StatusChip value={c.new_availability} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            )}
          </>
        )}
        {d && canPublish && (
          <div className="row" style={{ alignItems: 'end' }}>
            <div className="field" style={{ flex: '1 1 240px', margin: 0 }}>
              <label htmlFor="pub-note">{t('pub.note')}</label>
              <input id="pub-note" type="text" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
            </div>
            <button className="btn btn-primary" onClick={publish} disabled={busy || d.activeCount === 0}>
              {busy ? t('pub.publishing') : t('pub.publish')}
            </button>
          </div>
        )}
        {d && !canPublish && <p className="notice">{t('pub.noPermission')}</p>}
      </section>

      <h2 style={{ marginTop: 24 }}>{t('pub.history')}</h2>
      <LoadState loading={pubs.loading && !pubs.data} error={pubs.error} onRetry={pubs.reload} />
      {pubs.data && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t('pub.version')}</th>
                <th>{t('pub.action')}</th>
                <th className="num">{t('pub.items')}</th>
                <th>{t('pub.when', { tz: t('common.ist') })}</th>
                <th>{t('pub.by')}</th>
                <th>{t('pub.note')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {pubs.data.publications.map((p) => (
                <tr key={p.id}>
                  <td>
                    v{p.version_no} {p.id === pubs.data!.currentPublicationId && <span className="chip chip-in_stock">{t('pub.current')}</span>}
                  </td>
                  <td>{t(p.action === 'restore' ? 'pub.action.restore' : 'pub.action.publish')}</td>
                  <td className="num">{p.item_count}</td>
                  <td className="small">{formatDateTime(p.created_at, lang)}</td>
                  <td>{p.created_by_name ?? '—'}</td>
                  <td className="small">{p.note ?? ''}</td>
                  <td>
                    {canPublish && p.id !== pubs.data!.currentPublicationId && (
                      <button className="btn btn-small" onClick={() => restore(p.id, p.version_no)}>
                        {t('pub.restore')}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {dialog}
    </>
  );
}

function DiffList({ title, rows }: { title: string; rows: string[] }) {
  return (
    <div>
      <h3>{title}</h3>
      {rows.length === 0 ? (
        <p className="muted">—</p>
      ) : (
        <ul className="small" style={{ maxHeight: 220, overflowY: 'auto', paddingLeft: 18 }}>
          {rows.map((r, i) => (
            <li key={i}>{r}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
