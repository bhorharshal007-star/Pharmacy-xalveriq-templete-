import { useEffect, useId, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useI18n } from '../i18n/i18n.tsx';
import { api } from '../lib/api.ts';
import { AVAILABILITIES, formatDateTime, rupees } from '../lib/format.ts';
import { useStore } from './store.tsx';
import { PageHeader } from './PageHeader.tsx';
import { IconSearch } from '../ui/icons.tsx';

interface Item {
  name: string;
  generic_name?:string;category?:string;
  composition: string | null;
  strength: string | null;
  pack: string | null;
  form: string | null;
  manufacturer: string | null;
  disclosure?: {ptc:number;basis:string;effective:string};
  availability: string;
  selling_paise: number | null;
  mrp_paise: number | null;
}
interface Result {
  items: Item[];
  total: number;
  page: number;
  pageSize: number;
  forms: string[];
}

export function StatusChip({ value }: { value: string }) {
  const { t } = useI18n();
  return <span className={`chip chip-${value}`}>{t(`status.${value}` as 'status.unknown')}</span>;
}

/** Full medicine directory. Search state lives in the URL, so results are shareable and Back works. */
export function MedicinesPage() {
  const { t, lang } = useI18n();
  const { store } = useStore();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const availability = params.get('availability') ?? '';
  const form = params.get('form') ?? '';
  const sort = params.get('sort') ?? 'name';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [draft, setDraft] = useState(q);
  const [data, setData] = useState<Result | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [nonce, setNonce] = useState(0);
  const ids = useId();
  useEffect(() => setDraft(q), [q]);

  useEffect(() => {
    if (!store) return;
    const ctrl = new AbortController();
    const sp = new URLSearchParams({ page: String(page), pageSize: '20', sort });
    if (q) sp.set('q', q);
    if (availability) sp.set('availability', availability);
    if (form) sp.set('form', form);
    setLoading(true);
    setError(false);
    api<Result>(`/api/public/pharmacy/${store.slug}/inventory?${sp}`, { signal: ctrl.signal })
      .then((r) => setData(r))
      .catch((e: Error) => {
        if (e.name !== 'AbortError' && !ctrl.signal.aborted) setError(true);
      })
      .finally(() => !ctrl.signal.aborted && setLoading(false));
    return () => ctrl.abort();
  }, [store, q, availability, form, sort, page, nonce]);

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!('page' in patch)) next.delete('page');
    setParams(next);
  };
  if (!store) return null;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const showPrices = store.showPrices;

  return (
    <>
    <PageHeader title={t('med.title')} lead={t('med.lead')}>
      {store.counter && <p className="counter">{store.counter}</p>}
      <p className="small muted updated-line">
        {store.publication ? t('med.lastUpdated', { date: formatDateTime(store.publication.publishedAt, lang), tz: t('common.ist') }) : t('med.emptyAll')}
        {store.profile.is_demo && <span className="sample-note"> · {t('avail.sample')}</span>}
      </p>
      {store.reviewDue && Date.parse(store.reviewDue) < Date.now() && <strong className="late">{t('med.stale')}</strong>}
    </PageHeader>
    <div className="container section page-body">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          update({ q: draft.trim() });
        }}
      >
        <label htmlFor={`${ids}-q`} className="query-label">
          {t('med.searchLabel')}
        </label>
        <div className="search-box search-lg">
          <IconSearch size={22} />
          <input id={`${ids}-q`} type="search" value={draft} maxLength={80} placeholder={t('med.searchPlaceholder')} onChange={(e) => setDraft(e.target.value)} />
          <button className="btn btn-primary" type="submit">
            {t('med.search')}
          </button>
        </div>
      </form>
      <div className="filters">
        <div className="field">
          <label htmlFor={`${ids}-a`}>{t('med.filterAvailability')}</label>
          <select id={`${ids}-a`} value={availability} onChange={(e) => update({ availability: e.target.value })}>
            <option value="">{t('med.all')}</option>
            {AVAILABILITIES.map((a) => (
              <option key={a} value={a}>
                {t(`status.${a}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${ids}-f`}>{t('med.filterForm')}</label>
          <select id={`${ids}-f`} value={form} onChange={(e) => update({ form: e.target.value })}>
            <option value="">{t('med.all')}</option>
            {(data?.forms ?? []).map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${ids}-s`}>{t('med.sort')}</label>
          <select id={`${ids}-s`} value={sort} onChange={(e) => update({ sort: e.target.value })}>
            {(['name', 'name_desc', 'availability', ...(showPrices ? ['mrp', 'mrp_desc'] : [])] as const).map((s) => (
              <option key={s} value={s}>
                {t(`med.sort.${s}` as 'med.sort.name')}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <span aria-hidden="true" className="small">
            &nbsp;
          </span>
          <button type="button" className="btn" onClick={() => setParams(new URLSearchParams())}>
            {t('med.reset')}
          </button>
        </div>
      </div>

      <div aria-live="polite" className="small muted" style={{ marginBottom: 8 }}>
        {loading ? t('common.loading') : data ? t('common.results', { count: data.total }) : ''}
      </div>
      {error ? (
        <div className="notice notice-error" role="alert">
          {t('common.error')}{' '}
          <button className="btn btn-small" onClick={() => setNonce((n) => n + 1)}>
            {t('common.retry')}
          </button>
        </div>
      ) : data && data.items.length === 0 && !loading ? (
        <div className="notice">{store.publication ? t('med.empty') : t('med.emptyAll')}</div>
      ) : (
        data && (
          <div className="table-wrap cards-wrap" aria-busy={loading}>
            <table className="cards-mobile med-table">
              <caption className="visually-hidden">{t('med.title')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('med.colName')}</th>
                  <th scope="col">{t('med.colManufacturer')}</th>
                    <th scope="col">{t('med.colStrength')}</th>
                  <th scope="col">{t('med.colPack')}</th>

                  <th scope="col">{t('med.colStatus')}</th>
                  {store.counter && <th scope="col">PTC (₹)</th>}
                  {showPrices && (
                    <th scope="col" className="num">
                      {t('med.prices')}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {data.items.map((i, n) => (
                  <tr key={`${i.name}-${i.strength}-${i.pack}-${n}`}>
                    <td>
                      <span className="med-name">{i.name}</span>
                      {i.generic_name&&<span className="sub">{i.generic_name}</span>}
                      <span className="sub composition"><b>{t('med.ingredient')}</b> {i.composition || '—'}</span>
                      {i.form && <span className="sub">{i.form}</span>}
                    </td>
                    <td data-label={t('med.colManufacturer')}>{i.manufacturer ?? '—'}</td>
                    <td data-label={t('med.colStrength')}>{i.strength ?? '—'}</td>
                    <td data-label={t('med.colPack')}>{i.pack ?? '—'}</td>

                    <td className="status-cell">
                      <StatusChip value={i.availability} />
                    </td>
                    {store.counter && <td className="price-basis" data-label="PTC (₹)">
                      {i.disclosure ? <>{rupees(i.disclosure.ptc)}
                        <span className="sub">Per {i.disclosure.basis} · {i.disclosure.effective}</span></> : '—'}
                    </td>}
                    {showPrices && (
                      <td className="num" data-label={t('med.prices')}>
                        <span className="pack-price">{t('med.colMrp')} <b>{rupees(i.mrp_paise)}</b></span>
                        <span className="pack-price">{t('med.sale')} <b>{rupees(i.disclosure?.basis === 'pack' ? i.disclosure.ptc : i.selling_paise)}</b></span>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}
      {data && data.total > 0 && (
        <nav className="pager" aria-label="Pagination">
          <button className="btn btn-small" disabled={page <= 1} onClick={() => update({ page: String(page - 1) })}>
            {t('common.previous')}
          </button>
          <span className="small">{t('common.page', { page, pages })}</span>
          <button className="btn btn-small" disabled={page >= pages} onClick={() => update({ page: String(page + 1) })}>
            {t('common.next')}
          </button>
        </nav>
      )}
      <p className="notice small" style={{ marginTop: 16 }}>
        {t('med.note')}
      </p>
      <p className="small">
        <Link to="/contact">{t('nav.contact')}</Link>
      </p>
    </div>
    </>
  );
}
