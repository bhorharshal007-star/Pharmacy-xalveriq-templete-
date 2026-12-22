import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useI18n, type MessageKey } from '../i18n/i18n.tsx';
import { api, download, errorText } from '../lib/api.ts';
import { formatDateTime, rupees } from '../lib/format.ts';
import { can, Message, PageTitle, useLoad, useSession } from './ui.tsx';

const FIELDS = ['name', 'composition', 'strength', 'pack', 'form', 'manufacturer', 'sku', 'quantity', 'mrp'] as const;
type Mapping = Partial<Record<(typeof FIELDS)[number], string | null>>;
interface Row {
  rowNumber: number;
  sku: string;
  name: string;
  strength: string | null;
  pack: string | null;
  quantity: number | null;
  mrp_paise: number | null;
}
interface Preview {
  fileName: string;
  sheets: { name: string; rows: number }[];
  sheetName: string;
  headers: string[];
  mapping: Mapping;
  needsMapping: boolean;
  importId?: string;
  expiresInMinutes?: number;
  counts?: Record<string, number>;
  samples?: { previousQuantity:number|null;status: string; row: Row }[];
  missingSample?: { sku: string; name: string; strength: string | null }[];
  errors?: { rowNumber: number; field: string | null; code: string; message: string }[];
}
interface Hist {
  imports: { id: string; file_name: string; mode: string | null; status: string; counts: Record<string, number>; created_at: string; user_name: string | null }[];
}

export default function ImportPage() {
  const { t, lang } = useI18n();
  const { user } = useSession();
  const [file, setFile] = useState<File | null>(null);
  const [sheet, setSheet] = useState('');
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [mode, setMode] = useState<'add' | 'merge' | 'replace'>('merge');
  const [replaceOk, setReplaceOk] = useState(false);
  const [done, setDone] = useState(false);
  const [mapName, setMapName] = useState('');
  const hist = useLoad<Hist>('/api/owner/imports');
  const saved = useLoad<{ fixed?:boolean; mappings: { id: string; name: string; mapping: Mapping }[] }>('/api/owner/import/mappings');
  if (!can(user, 'import')) return <Message kind="error">{t('err.forbidden')}</Message>;

  const runPreview = async (opts: { sheet?: string; mapping?: Mapping | null } = {}) => {
    if (!file) return;
    setBusy(true);
    setErr(null);
    setDone(false);
    const fd = new FormData();
    fd.append('file', file);
    const s = opts.sheet ?? sheet;
    if (s) fd.append('sheet', s);
    const m = opts.mapping === undefined ? mapping : opts.mapping;
    if (m) fd.append('mapping', JSON.stringify(m));
    try {
      const p = await api<Preview>('/api/owner/import/preview', { method: 'POST', body: fd });
      setPreview(p);
      setSheet(p.sheetName);
      setMapping(p.mapping);
      setReplaceOk(false);
      void hist.reload();
    } catch (e) {
      setErr(errorText(e, t));
      setPreview(null);
    } finally {
      setBusy(false);
    }
  };
  const confirmImport = async () => {
    if (!preview?.importId) return;
    setBusy(true);
    setErr(null);
    try {
      await api(`/api/owner/import/${preview.importId}/confirm`, { method: 'POST', json: { mode, confirmReplace: mode === 'replace' ? replaceOk : undefined } });
      setDone(true);
      setPreview(null);
      setFile(null);
      void hist.reload();
    } catch (e) {
      setErr(errorText(e, t));
    } finally {
      setBusy(false);
    }
  };
  const c = preview?.counts;

  return (
    <>
      <PageTitle title={t('imp.title')} />
      <p className="muted">{t('imp.help')}</p>
      <p className="small">
        {t('imp.samples')} <a href="/samples/sample-inventory.csv" download>{t('imp.sampleCsv')}</a> ·{' '}
        <a href="/samples/sample-inventory.xlsx" download>
          {t('imp.sampleXlsx')}
        </a>
      </p>
      <p className="small muted">{t('imp.notIntegrated')}</p>
      {done && (
        <Message kind="ok">
          {t('imp.confirmed')} <Link to="/dashboard/history">{t('imp.goPublish')}</Link>
        </Message>
      )}
      {err && <Message kind="error">{err}</Message>}
      <form
        className="card"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          setSheet('');
          setMapping(null);
          void runPreview({ sheet: '', mapping: null });
        }}
      >
        <div className="field">
          <label htmlFor="imp-file">{t('imp.file')}</label>
          <input
            id="imp-file"
            type="file"
            accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setPreview(null);
              setDone(false);
            }}
          />
          <span className="help">.csv / .xlsx · max 5 MB · max 10,000 rows</span>
        </div>
        <button className="btn btn-primary" type="submit" disabled={!file || busy}>
          {busy ? t('imp.uploading') : t('imp.preview')}
        </button>
      </form>

      {preview && (
        <div className="stack" style={{ marginTop: 16 }}>
          {preview.sheets.length > 1 && (
            <div className="field" style={{ maxWidth: 320 }}>
              <label htmlFor="imp-sheet">{t('imp.sheet')}</label>
              <select
                id="imp-sheet"
                value={sheet}
                onChange={(e) => {
                  setSheet(e.target.value);
                  void runPreview({ sheet: e.target.value, mapping: null });
                }}
              >
                {preview.sheets.map((s) => (
                  <option key={s.name} value={s.name}>
                    {s.name} ({s.rows})
                  </option>
                ))}
              </select>
            </div>
          )}
          <details hidden={saved.data?.fixed} className="card" open={preview.needsMapping}>
            <summary>
              <strong style={{ fontWeight: 500 }}>{t('imp.mapping')}</strong>
            </summary>
            <p className="small muted">{t('imp.mappingHelp')}</p>
            {saved.data && saved.data.mappings.length > 0 && (
              <p className="row small">
                {t('imp.savedMappings')}:
                {saved.data.mappings.map((m) => (
                  <button
                    key={m.id}
                    className="btn btn-small"
                    type="button"
                    onClick={() => {
                      setMapping(m.mapping);
                      void runPreview({ mapping: m.mapping });
                    }}
                  >
                    {t('imp.useMapping')}: {m.name}
                  </button>
                ))}
              </p>
            )}
            <div className="grid-2">
              {FIELDS.map((f) => (
                <div className="field" key={f}>
                  <label htmlFor={`map-${f}`}>
                    {t(`imp.field.${f}` as MessageKey)}
                    {f === 'name' && ' *'}
                  </label>
                  <select id={`map-${f}`} value={mapping?.[f] ?? ''} onChange={(e) => setMapping({ ...(mapping ?? {}), [f]: e.target.value || null })}>
                    <option value="">{t('imp.notMapped')}</option>
                    {preview.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
            <div className="row">
              <button className="btn" type="button" disabled={busy || !mapping?.name} onClick={() => runPreview()}>
                {t('imp.applyMapping')}
              </button>
              <label htmlFor="map-name" className="visually-hidden">
                {t('imp.saveMapping')}
              </label>
              <input id="map-name" type="text" placeholder={t('imp.saveMapping')} value={mapName} maxLength={60} onChange={(e) => setMapName(e.target.value)} style={{ maxWidth: 240 }} />
              <button
                className="btn"
                type="button"
                disabled={!mapName.trim() || !mapping?.name}
                onClick={async () => {
                  try {
                    await api('/api/owner/import/mappings', { method: 'POST', json: { name: mapName.trim(), mapping } });
                    setMapName('');
                    void saved.reload();
                  } catch (e) {
                    setErr(errorText(e, t));
                  }
                }}
              >
                {t('common.save')}
              </button>
            </div>
          </details>

          {c && (
            <>
              <div className="card">
                <h2>
                  {t('imp.counts')}: {preview.fileName} {preview.sheets.length > 1 && `(${preview.sheetName})`}
                </h2>
                <div className="stats">
                  {(
                    [
                      ['imp.total', c.totalRows],
                      ['imp.valid', c.valid],
                      ['imp.new', c.new],
                      ['imp.updated', c.updated],
                      ['imp.unchanged', c.unchanged],
                      ['imp.invalid', c.invalidRows],
                      ['imp.duplicates', c.duplicateRows],
                      ['imp.missing', c.missingFromFile],
                    ] as const
                  ).map(([k, v]) => (
                    <div className="stat" key={k}>
                      <div className="value">{v}</div>
                      <div className="label">{t(k)}</div>
                    </div>
                  ))}
                </div>
                <p className="small muted" style={{ marginTop: 8 }}>
                  {t('imp.expires', { minutes: preview.expiresInMinutes ?? 30 })}
                </p>
              </div>

              {preview.errors && preview.errors.length > 0 && (
                <div className="card">
                  <div className="spread">
                    <h2>{t('imp.errors')}</h2>
                    <button className="btn btn-small" onClick={() => download(`/api/owner/export/import-errors/${preview.importId}`, 'import-errors.csv').catch((e) => setErr(errorText(e, t)))}>
                      {t('imp.downloadErrors')}
                    </button>
                  </div>
                  <div className="table-wrap" style={{ maxHeight: 320, overflowY: 'auto' }}>
                    <table>
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>{t('imp.field.name')}</th>
                          <th>{t('imp.status')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.errors.map((e, i) => (
                          <tr key={i}>
                            <td>{e.rowNumber}</td>
                            <td>{e.field ?? '—'}</td>
                            <td>{e.message}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {preview.samples && preview.samples.length > 0 && (
                <details className="card">
                  <summary>
                    <strong style={{ fontWeight: 500 }}>
                      {t('imp.valid')} ({Math.min(100, preview.samples.length)})
                    </strong>
                  </summary>
                  <div className="table-wrap" style={{ maxHeight: 360, overflowY: 'auto', marginTop: 8 }}>
                    <table>
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>{t('imp.status')}</th>
                          <th>{t('inv.name')}</th>
                          <th>{t('inv.sku')}</th>
                          <th className="num">{t('inv.quantity')}</th>
                          <th className="num">{t('inv.mrp')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.samples.map(({ previousQuantity,status, row }) => (
                          <tr key={row.sku}>
                            <td>{row.rowNumber}</td>
                            <td>
                              <span className={`chip ${status === 'new' ? 'chip-in_stock' : status === 'updated' ? 'chip-low_stock' : 'chip-unknown'}`}>
                                {t(status === 'new' ? 'imp.new' : status === 'updated' ? 'imp.updated' : 'imp.unchanged')}
                              </span>
                            </td>
                            <td>
                              {row.name}
                              <span className="sub">{[row.strength, row.pack].filter(Boolean).join(' · ')}</span>
                            </td>
                            <td className="small">{row.sku}</td>
                            <td className="num">{status!=='new'&&preview.mapping?.quantity?(previousQuantity??'—')+' → ':''}{preview.mapping?.quantity?(row.quantity ?? '—'):(previousQuantity??'—')}</td>
                            <td className="num">{rupees(row.mrp_paise)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              )}

              <fieldset className="card">
                <legend>
                  <strong style={{ fontWeight: 500 }}>{t('imp.mode')}</strong>
                </legend>
                {(['merge', 'add', 'replace'] as const).map((m) => (
                  <label className="checkbox" key={m}>
                    <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => setMode(m)} />
                    {t(`imp.mode.${m}`)}
                  </label>
                ))}
                {mode === 'replace' && (
                  <label className="checkbox notice notice-warn">
                    <input type="checkbox" checked={replaceOk} onChange={(e) => setReplaceOk(e.target.checked)} />
                    {t('imp.replaceWarn', { count: c.missingFromFile })}
                  </label>
                )}
                <div className="row">
                  {(!!c.invalidRows||!!c.duplicateRows)&&<p role="alert">Correct invalid or duplicate rows and upload again.</p>}
                  <button className="btn btn-primary" onClick={confirmImport} disabled={busy || !!c.invalidRows || !!c.duplicateRows || c.valid === 0 || (mode === 'replace' && !replaceOk)}>
                    {t('imp.confirm')}
                  </button>
                  <button
                    className="btn"
                    onClick={async () => {
                      await api(`/api/owner/import/${preview.importId}/cancel`, { method: 'POST' }).catch(() => undefined);
                      setPreview(null);
                      void hist.reload();
                    }}
                  >
                    {t('imp.cancel')}
                  </button>
                </div>
              </fieldset>
            </>
          )}
        </div>
      )}

      <h2 style={{ marginTop: 24 }}>{t('imp.history')}</h2>
      {hist.data && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t('pub.when', { tz: t('common.ist') })}</th>
                <th>{t('imp.file')}</th>
                <th>{t('imp.status')}</th>
                <th>{t('imp.mode')}</th>
                <th className="num">{t('imp.valid')}</th>
                <th className="num">{t('imp.invalid')}</th>
                <th>{t('pub.by')}</th>
              </tr>
            </thead>
            <tbody>
              {hist.data.imports.map((h) => (
                <tr key={h.id}>
                  <td className="small">{formatDateTime(h.created_at, lang)}</td>
                  <td>{h.file_name}</td>
                  <td>{h.status}</td>
                  <td>{h.mode ?? '—'}</td>
                  <td className="num">{h.counts.valid ?? '—'}</td>
                  <td className="num">{h.counts.invalidRows ?? '—'}</td>
                  <td>{h.user_name ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
