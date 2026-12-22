import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useI18n } from '../i18n/i18n.tsx';
import { api, errorText } from '../lib/api.ts';
import { AVAILABILITIES, formatDateTime, rupees, toPaise } from '../lib/format.ts';
import { StatusChip } from '../public-site/MedicineSearch.tsx';
import { can, LoadState, Message, Modal, PageTitle, TextField, useConfirm, useLoad, useSession } from './ui.tsx';

export interface Item {
  id: string;
  sku: string;
  name: string;
  composition: string | null;
  strength: string | null;
  pack: string | null;
  form: string | null;
  generic_name:string|null;category:string|null;internal_notes:string|null;purchase_paise:number|null;
  manufacturer: string | null;
  quantity: number | null;
  availability: string;
  selling_paise: number | null;
  mrp_paise: number | null;
  active: number;
  created_at: string;
  updated_at: string;
}
interface ListResponse {
  items: Item[];
  total: number;
  page: number;
  pageSize: number;
}
const SORTS = ['name', 'name_desc', 'quantity', 'quantity_desc', 'updated', 'mrp', 'mrp_desc'] as const;

export function InventoryPage({ startNew = false }: { startNew?: boolean }) {
  const { t, lang, pick } = useI18n();
  const { user } = useSession();
  const nav = useNavigate();
  const editable = can(user, 'inventory_edit');
  const [maker,setMaker]=useState(''),[category,setCategory]=useState('');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'active' | 'archived' | 'all'>('active');
  const [availability, setAvailability] = useState('');
  const [sort, setSort] = useState<(typeof SORTS)[number]>('name');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Item | 'new' | null>(startNew ? 'new' : null);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const { confirm, dialog } = useConfirm();
  useEffect(() => {
    if (startNew) setEditing('new');
  }, [startNew]);
  const sp = new URLSearchParams({ status, page: String(page), pageSize: '25', sort });
  if(maker) sp.set('manufacturer',maker);
  if(category) sp.set('category',category);
  if (query) sp.set('q', query);
  if (availability) sp.set('availability', availability);
  const { data, error, loading, reload } = useLoad<ListResponse>(`/api/owner/inventory?${sp}`);
  useEffect(() => setSelected(new Set()), [data]);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  const bulk = async (action: 'archive' | 'restore' | 'mark_out_of_stock') => {
    const ids = [...selected];
    if (action === 'archive' && !(await confirm(t('inv.confirmArchive', { count: ids.length }), true))) return;
    try {
      const r = await api<{ affected: number }>('/api/owner/inventory/bulk', { method: 'POST', json: { ids, action } });
      setMsg({ kind: 'ok', text: `${t('common.saved')} (${r.affected})` });
      void reload();
    } catch (e) {
      setMsg({ kind: 'error', text: errorText(e, t) });
    }
  };
  const archiveOne = async (i: Item, active: boolean) => {
    if (!active && !(await confirm(t('inv.confirmArchive', { count: 1 }), true))) return;
    try {
      await api(`/api/owner/inventory/${i.id}`, { method: 'PATCH', json: { active, updated_at: i.updated_at } });
      setMsg({ kind: 'ok', text: t('common.saved') });
      void reload();
    } catch (e) {
      setMsg({ kind: 'error', text: errorText(e, t) });
    }
  };
  const deleteOne = async (i: Item) => {
    if (!(await confirm(t('inv.confirmDelete', { name: i.name }), true))) return;
    try {
      await api(`/api/owner/inventory/${i.id}`, { method: 'DELETE' });
      setMsg({ kind: 'ok', text: t('common.saved') });
      void reload();
    } catch (e) {
      setMsg({ kind: 'error', text: errorText(e, t) });
    }
  };
  const allOnPage = data?.items.length ? data.items.every((i) => selected.has(i.id)) : false;

  return (
    <>
      <PageTitle title={t('inv.title')}>
        {editable && (
          <button className="btn btn-primary" onClick={() => setEditing('new')}>
            {t('inv.add')}
          </button>
        )}
      </PageTitle>
      <p className="muted small">{t('inv.help')}</p>
      {msg && <Message kind={msg.kind}>{msg.text}</Message>}
      <form
        className="toolbar"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setQuery(q.trim());
        }}
      >
        <div className="field" style={{ flex: '2 1 240px' }}>
          <label htmlFor="inv-q">{t('inv.search')}</label>
          <input id="inv-q" type="search" value={q} maxLength={80} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="field">
          <label>Manufacturer<input value={maker} onChange={e=>{setMaker(e.target.value);setPage(1)}} maxLength={120}/></label>
        </div>
        <div className="field"><label>Category<input value={category} onChange={e=>{setCategory(e.target.value);setPage(1)}} maxLength={100}/></label></div>
        <div className="field">
          <label htmlFor="inv-status">{t('inv.showing')}</label>
          <select id="inv-status" value={status} onChange={(e) => (setStatus(e.target.value as typeof status), setPage(1))}>
            <option value="active">{t('inv.active')}</option>
            <option value="archived">{t('inv.archived')}</option>
            <option value="all">{t('inv.allItems')}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="inv-av">{t('inv.availability')}</label>
          <select id="inv-av" value={availability} onChange={(e) => (setAvailability(e.target.value), setPage(1))}>
            <option value="">{t('med.all')}</option>
            {AVAILABILITIES.map((a) => (
              <option key={a} value={a}>
                {t(`status.${a}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="inv-sort">{t('inv.sort')}</label>
          <select id="inv-sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
            {SORTS.map((s) => (
              <option key={s} value={s}>
                {t(`inv.sort.${s}`)}
              </option>
            ))}
          </select>
        </div>
        <button className="btn" type="submit">
          {t('med.search')}
        </button>
      </form>
      {editable && selected.size > 0 && (
        <div className="row notice" style={{ padding: 8 }}>
          <span className="small">{t('inv.selected', { count: selected.size })}</span>
          {status !== 'archived' && (
            <>
              <button className="btn btn-small" onClick={() => bulk('mark_out_of_stock')}>
                {t('inv.markOut')}
              </button>
              <button className="btn btn-small btn-danger" onClick={() => bulk('archive')}>
                {t('inv.archiveSelected')}
              </button>
            </>
          )}
          {status !== 'active' && (
            <button className="btn btn-small" onClick={() => bulk('restore')}>
              {t('inv.restoreSelected')}
            </button>
          )}
        </div>
      )}
      <LoadState loading={loading && !data} error={error} onRetry={reload} />
      {data && data.items.length === 0 && <p className="notice">{t('inv.empty')}</p>}
      {data && data.items.length > 0 && (
        <div className="table-wrap" aria-busy={loading}>
          <table>
            <thead>
              <tr>
                {editable && (
                  <th scope="col">
                    <input
                      type="checkbox"
                      aria-label={t('inv.selectAll')}
                      checked={allOnPage}
                      onChange={(e) => setSelected(e.target.checked ? new Set(data.items.map((i) => i.id)) : new Set())}
                    />
                  </th>
                )}
                <th scope="col">{t('inv.name')}</th>
                <th scope="col">{t('inv.sku')}</th>
                <th scope="col" className="num">
                  {t('inv.quantity')}
                </th>
                <th scope="col">{t('inv.availability')}</th>
                <th scope="col" className="num">
                  {t('inv.mrp')}
                </th>
                <th scope="col">{t('pub.when', { tz: t('common.ist') })}</th>
                {editable && <th scope="col">{t('imp.status')}</th>}
              </tr>
            </thead>
            <tbody>
              {data.items.map((i) => (
                <tr key={i.id} style={i.active ? undefined : { color: 'var(--muted)' }}>
                  {editable && (
                    <td>
                      <input
                        type="checkbox"
                        aria-label={t('inv.select', { name: i.name })}
                        checked={selected.has(i.id)}
                        onChange={(e) => {
                          const s = new Set(selected);
                          if (e.target.checked) s.add(i.id);
                          else s.delete(i.id);
                          setSelected(s);
                        }}
                      />
                    </td>
                  )}
                  <td>
                    {i.name}
                    <span className="sub">{[i.strength, i.pack, i.form, i.manufacturer].filter(Boolean).join(' · ')}</span>
                  </td>
                  <td className="small">{i.sku}</td>
                  <td className="num">{i.quantity ?? '—'}</td>
                  <td>
                    <StatusChip value={i.availability} />
                    {!i.active && <span className="sub">{t('inv.archived')}</span>}
                  </td>
                  <td className="num">{rupees(i.mrp_paise)}</td>
                  <td className="small">{formatDateTime(i.updated_at, lang)}</td>
                  {editable && (
                    <td>
                      <div className="row" style={{ flexWrap: 'nowrap' }}>
                        <button className="btn btn-small" onClick={() => setEditing(i)}>
                          {t('common.edit')}
                        </button>
                        {i.active ? (
                          <button className="btn btn-small btn-danger" onClick={() => archiveOne(i, false)}>
                            {t('inv.archive')}
                          </button>
                        ) : (
                          <>
                            <button className="btn btn-small" onClick={() => archiveOne(i, true)}>
                              {t('inv.restore')}
                            </button>
                            <button className="btn btn-small btn-danger" onClick={() => deleteOne(i)}>
                              {t('inv.deleteForever')}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && data.total > 0 && (
        <nav className="pager" aria-label="Pagination">
          <button className="btn btn-small" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            {t('common.previous')}
          </button>
          <span className="small">
            {t('common.page', { page, pages })} · {t('common.results', { count: data.total })}
          </span>
          <button className="btn btn-small" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            {t('common.next')}
          </button>
        </nav>
      )}
      {editing && (
        <ItemDialog
          item={editing === 'new' ? null : editing}
          onClose={(saved, published) => {
            setEditing(null);
            if (published) return nav('/dashboard/history');
            if (startNew) nav('/dashboard/inventory', { replace: true });
            if (saved) {
              setMsg({ kind: 'ok', text: published ? pick('Published to website','वेबसाइट पर प्रकाशित') : t('common.saved') });
              void reload();
            }
          }}
        />
      )}
      {dialog}
    </>
  );
}

function ItemDialog({ item, onClose }: { item: Item | null; onClose: (saved: boolean, published?: boolean) => void }) {
  const { t, pick } = useI18n();
  const { user } = useSession();
  const publishable = can(user, 'publish');
  const [f, setF] = useState({
    generic_name:item?.generic_name??'',category:item?.category??'',internal_notes:item?.internal_notes??'',
    purchase:item?.purchase_paise==null?'':(item.purchase_paise/100).toFixed(2),
    name: item?.name ?? '',
    sku: item?.sku ?? '',
    composition: item?.composition ?? '',
    strength: item?.strength ?? '',
    pack: item?.pack ?? '',
    form: item?.form ?? '',
    manufacturer: item?.manufacturer ?? '',
    quantity: item?.quantity === null || item?.quantity === undefined ? '' : String(item.quantity),
    availability: item?.availability ?? 'unknown',
    selling: item?.selling_paise == null ? '' : (item.selling_paise / 100).toFixed(2),
    mrp: item?.mrp_paise === null || item?.mrp_paise === undefined ? '' : (item.mrp_paise / 100).toFixed(2),
  });
  const [busy, setBusy] = useState(false);
  const [savedDraft, setSavedDraft] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const submit = async (publish = false, e?: FormEvent) => {
    e?.preventDefault();
    setErr(null);
    const qty = f.quantity.trim() === '' ? null : Number(f.quantity);
    if (qty !== null && (!Number.isInteger(qty) || qty < 0)) return setErr(`${t('inv.quantity')}: 0, 1, 2…`);
    const purchase=toPaise(f.purchase); if(purchase==='invalid')return setErr('Enter a purchase amount in rupees.');
    const selling = toPaise(f.selling);
    if (selling === 'invalid') return setErr(t('med.sale'));
    const mrp = toPaise(f.mrp);
    if (mrp === 'invalid') return setErr(`${t('inv.mrp')}: 0.00`);
    const body: Record<string, unknown> = {
      generic_name:f.generic_name,category:f.category,internal_notes:f.internal_notes,purchase_paise:purchase,
      name: f.name,
      composition: f.composition,
      strength: f.strength,
      pack: f.pack,
      form: f.form,
      manufacturer: f.manufacturer,
      quantity: qty,
      selling_paise: selling,
      mrp_paise: mrp,
    };
    if (qty === null) body.availability = f.availability;
    if (f.sku.trim()) body.sku = f.sku.trim();
    setBusy(true);
    let wrote = false;
    try {
      if (item) await api(`/api/owner/inventory/${item.id}`, { method: 'PATCH', json: { ...body, updated_at: item.updated_at } });
      else await api('/api/owner/inventory', { method: 'POST', json: body });
      wrote = true;
      onClose(true, publish);
    } catch (e2) {
      if (wrote) setSavedDraft(true);
      setErr(wrote ? `${pick('Draft saved, but publication failed. Review Publish Changes.','ड्राफ़्ट सहेजा गया, लेकिन प्रकाशन विफल रहा। प्रकाशन बदलाव देखें।')} ${errorText(e2, t)}` : errorText(e2, t));
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      title={item ? t('inv.editTitle') : t('inv.addTitle')}
      onClose={() => onClose(savedDraft)}
      footer={
        <>
          <button className="btn" onClick={() => onClose(savedDraft)}>
            {savedDraft ? t('common.close') : t('common.cancel')}
          </button>
          <button className="btn" onClick={() => submit()} disabled={busy || savedDraft || !f.name.trim()}>
            {busy ? t('common.saving') : pick('Save Draft','ड्राफ़्ट सहेजें')}
          </button>
          {publishable && <button className="btn btn-primary" onClick={() => submit(true)} disabled={busy || savedDraft || !f.name.trim()}>{busy ? t('common.saving') : pick('Save & review','सहेजें और समीक्षा करें')}</button>}
        </>
      }
    >
      <form onSubmit={(e) => submit(false, e)}>
        {err && <Message kind="error">{err}</Message>}
        {savedDraft && <Link to="/dashboard/history" onClick={() => onClose(true)}>{pick('Review Publish Changes','प्रकाशन बदलाव देखें')}</Link>}
        {publishable && <p className="small muted">{pick('Review pending changes before publishing.','प्रकाशन से पहले बदलाव देखें।')}</p>}
        <TextField id="it-name" label={t('inv.name')} value={f.name} onChange={set('name')} required maxLength={200} />
        <TextField id="it-generic" label="Generic name" value={f.generic_name} onChange={set('generic_name')} maxLength={160}/>
        <TextField id="it-category" label="Category" value={f.category} onChange={set('category')} maxLength={100}/>
        <TextField id="it-cost" label="Private purchase price (₹)" value={f.purchase} onChange={set('purchase')}/>
        <TextField id="it-notes" label="Internal notes" value={f.internal_notes} onChange={set('internal_notes')} maxLength={500}/>
        <TextField id="it-comp" label={t('inv.composition')} value={f.composition} onChange={set('composition')} maxLength={300} />
        <div className="grid-2">
          <TextField id="it-str" label={t('inv.strength')} value={f.strength} onChange={set('strength')} maxLength={80} />
          <TextField id="it-pack" label={t('inv.pack')} value={f.pack} onChange={set('pack')} maxLength={80} />
          <TextField id="it-form" label={t('inv.form')} value={f.form} onChange={set('form')} maxLength={60} />
          <TextField id="it-mfr" label={t('inv.manufacturer')} value={f.manufacturer} onChange={set('manufacturer')} maxLength={120} />
          <TextField id="it-qty" label={t('inv.quantity')} value={f.quantity} onChange={set('quantity')} inputMode="numeric" help={t('inv.quantityHelp')} />
          <div className="field">
            <label htmlFor="it-av">{t('inv.availability')}</label>
            <select id="it-av" value={f.availability} disabled={f.quantity.trim() !== ''} onChange={(e) => set('availability')(e.target.value)} aria-describedby="it-av-help">
              {AVAILABILITIES.map((a) => (
                <option key={a} value={a}>
                  {t(`status.${a}`)}
                </option>
              ))}
            </select>
            <span className="help" id="it-av-help">
              {t('inv.availabilityHelp')}
            </span>
          </div>
          <TextField id="it-selling" label={t('med.sale')} value={f.selling} onChange={set('selling')} inputMode="decimal" />
          <TextField id="it-mrp"  label={t('inv.mrp')} value={f.mrp} onChange={set('mrp')} inputMode="decimal" />
          <TextField id="it-sku" label={t('inv.sku')} value={f.sku} onChange={set('sku')} maxLength={64} help={t('inv.skuHelp')} />
        </div>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
