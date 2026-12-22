import { useEffect, useState, type FormEvent } from 'react';
import { useI18n, type MessageKey } from '../i18n/i18n.tsx';
import { api, errorText } from '../lib/api.ts';
import { can, LoadState, Message, PageTitle, TextField, useConfirm, useLoad, useSession } from './ui.tsx';

interface Hours {
  note?:string;
  days: string;
  open: string;
  close: string;
}
type Sections = Record<SectionKey, boolean>;
type Profile = {
  [k: string]: string | boolean | null | Hours[] | string[] | Sections;
  hours: Hours[];
  services: string[];
  sections: Sections;
};
const SECTION_KEYS = ['quick_access', 'medicines_preview', 'about', 'services', 'licence_pharmacist', 'contact'] as const;
type SectionKey = (typeof SECTION_KEYS)[number];
// Only decoded RGBA pixels cross the network. Files, EXIF and embedded scripts stay local.
async function raster(file:File){
  const image=await createImageBitmap(file);
  try{
    const scale=Math.min(1,380/Math.max(image.width,image.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
    const ctx=canvas.getContext('2d')!;
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const header=new DataView(new ArrayBuffer(8));
    header.setUint32(0,canvas.width);header.setUint32(4,canvas.height);
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    return new Blob([header.buffer,pixels.buffer],{type:'application/x-xalveriq-rgba'});
  }finally{image.close();}
}

/** Upload / replace / remove one image. Uploads happen immediately, outside the main form. */
function ImageField({ label, url, endpoint, editable, wide = false, onChange }: { label: string; url: string | null; endpoint: string; editable: boolean; wide?: boolean; onChange: () => void }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const id = 'img-' + endpoint.replace(/[^a-z0-9]/gi, '-');
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setMsg(null);
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return setMsg({ kind: 'error', text: t('prof.imageType') });
    if (file.size > 10*1024*1024) return setMsg({ kind: 'error', text: t('prof.imageSize') });
    setBusy(true);
    const fd = new FormData();
    try {
      fd.append('file',await raster(file),'image.rgba');
      await api(endpoint, { method: 'POST', body: fd });
      setMsg({ kind: 'ok', text: t('common.saved') });
      onChange();
    } catch (e) {
      setMsg({ kind: 'error', text: errorText(e, t) });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await api(endpoint, { method: 'DELETE' });
      onChange();
    } catch (e) {
      setMsg({ kind: 'error', text: errorText(e, t) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <div className="media-field">
        <div className={`media-preview${wide ? ' wide' : ''}`}>{url ? <img src={url} alt="" /> : <span>{t('prof.noImage')}</span>}</div>
        <div>
          <label htmlFor={id} style={{ display: 'block', marginBottom: 6 }}>
            {label}
          </label>
          {editable && (
            <div className="row">
              <input
                id={id}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={busy}
                onChange={(e) => {
                  void upload(e.target.files?.[0]);
                  e.target.value = '';
                }}
                className="small"
                style={{ maxWidth: 240 }}
              />
              {url && (
                <button type="button" className="btn btn-small btn-danger" disabled={busy} onClick={remove}>
                  {t('prof.removeImage')}
                </button>
              )}
            </div>
          )}
          <p className="small muted" style={{ margin: '6px 0 0' }}>
            {t('prof.imageHelp')}
          </p>
        </div>
      </div>
      {msg && <Message kind={msg.kind}>{msg.text}</Message>}
    </div>
  );
}
const TEXT_FIELDS: [string, MessageKey, number, string?][] = [
  ['business_name', 'prof.businessName', 120],
  ['business_name_hi', 'prof.businessNameHi', 120, 'hi'],
  ['tagline', 'prof.tagline', 160],
  ['tagline_hi', 'prof.taglineHi', 160, 'hi'],
  ['address_line', 'prof.addressLine', 250],
  ['address_line_hi', 'prof.addressLineHi', 250, 'hi'],
  ['city', 'prof.city', 80],
  ['district', 'prof.district', 80],
  ['state', 'prof.state', 80],
  ['pincode', 'prof.pincode', 6],
];
const CONTACT_FIELDS: [string, MessageKey, number, string][] = [
  ['phone', 'prof.phone', 20, 'tel'],
  ['whatsapp', 'prof.whatsapp', 20, 'tel'],
  ['email', 'prof.email', 160, 'email'],
  ['directions_url', 'prof.directions', 300, 'url'],
  ['public_url', 'prof.publicUrl', 300, 'url'],
];

export default function ProfilePage({ section,appearance=false }: { appearance?:boolean;section: 'profile' | 'licences' | 'pharmacists' }) {
  const { t } = useI18n();
  const title = section === 'profile' ? t('prof.title') : section === 'licences' ? t('prof.licences') : t('prof.pharmacists');
  return (
    <>
      <p className="notice">Saved changes are private until reviewed in Publication History.</p>
      <PageTitle title={appearance?t('dash.appearance'):title} />
      {section === 'profile' && <ProfileForm appearance={appearance}/>}
      {section === 'licences' && (
        <RecordList
          kind="licences"
          addLabel={t('prof.addLicence')}
          fields={[
            ['licence_number', 'lic.number', true],
            ['licence_type', 'lic.type'],
            ['holder_name', 'lic.holder'],
            ['premises', 'lic.premises'],
            ['authority', 'lic.authority'],
            ['valid_until', 'lic.validUntil', false, 'date'],
            ['status_note', 'lic.note'],
          ]}
        />
      )}
      {section === 'pharmacists' && (
        <RecordList
          kind="pharmacists"
          addLabel={t('prof.addPharmacist')}
          fields={[
            ['name', 'inv.name', true],
            ['registration_number', 'ph.reg'],
            ['registration_authority', 'ph.authority'],
            ['qualification', 'ph.qualification'],
          ]}
        />
      )}
    </>
  );
}

function ProfileForm({appearance}:{appearance:boolean}) {
  const { t } = useI18n();
  const { user } = useSession();
  const { data, error, loading, reload } = useLoad<{ profile: Profile }>('/api/owner/profile');
  const [p, setP] = useState<Profile | null>(null);
  const ready=!!p;
  useEffect(()=>{if(appearance&&ready)document.getElementById('appearance')?.scrollIntoView({block:'start'});},[appearance,ready]);
  const [services, setServices] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  useEffect(() => {
    if (data) {
      setP(data.profile);
      setServices(data.profile.services.join('\n'));
    }
  }, [data]);
  const editable = can(user, 'profile_edit');
  if (!p) return <LoadState loading={loading} error={error} onRetry={reload} />;
  const str = (k: string) => (p[k] as string | null) ?? '';
  const set = (k: string) => (v: string | boolean) => setP({ ...p, [k]: v });
  const setHours = (i: number, k: keyof Hours, v: string) => setP({ ...p, hours: p.hours.map((h, j) => (j === i ? { ...h, [k]: v } : h)) });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const body: Record<string, unknown> = {};
    for (const [k] of [...TEXT_FIELDS, ...CONTACT_FIELDS]) body[k] = str(k).trim();
    for (const k of ['about', 'about_hi', 'private_notes', 'accent_color']) body[k] = str(k).trim();
    body.default_language = p.default_language || 'en';
    body.contact_links_enabled = !!p.contact_links_enabled;
    body.show_xalveriq_credit = !!p.show_xalveriq_credit;
    for (const k of ['site_title', 'site_description', 'map_url','social_url']) body[k] = str(k).trim();
    body.expectedUpdate=p.updated_at;
    body.sections = p.sections;
    body.hours = p.hours.filter((h) => h.days.trim());
    body.services = services
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      await api('/api/owner/profile', { method: 'PATCH', json: body });
      setMsg({ kind: 'ok', text: t('common.saved') });
      void reload();
    } catch (e2) {
      setMsg({ kind: 'error', text: errorText(e2, t) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="stack" style={{ maxWidth: 880 }}>
      <p className="muted">{t('prof.help')}</p>
      {p.is_demo && <div className="notice notice-warn">{t('demo.banner')}</div>}
      {msg && <Message kind={msg.kind}>{msg.text}</Message>}
      <fieldset className="card" disabled={!editable}>
        <legend>{t('prof.identity')}</legend>
        <div className="grid-2">
          {TEXT_FIELDS.map(([k, label, max, lang]) => (
            <TextField key={k} id={`pf-${k}`} label={t(label)} value={str(k)} onChange={set(k)} maxLength={max} lang={lang} required={k === 'business_name'} />
          ))}
        </div>
      </fieldset>
      <fieldset className="card" disabled={!editable}>
        <legend>{t('prof.contact')}</legend>
        <div className="grid-2">
          {CONTACT_FIELDS.map(([k, label, max, type]) => (
            <TextField key={k} id={`pf-${k}`} label={t(label)} value={str(k)} onChange={set(k)} maxLength={max} type={type} />
          ))}
        </div>
        <label className="checkbox">
          <input type="checkbox" checked={!!p.contact_links_enabled} onChange={(e) => set('contact_links_enabled')(e.target.checked)} />
          {t('prof.contactEnabled')}
        </label>
      </fieldset>
      <fieldset className="card" disabled={!editable}>
        <legend>{t('prof.hours')}</legend>
        {p.hours.map((h, i) => (
          <div className="row" key={i} style={{ alignItems: 'end', marginBottom: 8 }}>
            <div className="field" style={{ flex: '2 1 180px', margin: 0 }}>
              <label htmlFor={`h-d-${i}`}>{t('prof.days')}</label>
              <input id={`h-d-${i}`} type="text" maxLength={60} value={h.days} onChange={(e) => setHours(i, 'days', e.target.value)} />
            </div>
            <div className="field" style={{ flex: '1 1 110px', margin: 0 }}>
              <label htmlFor={`h-o-${i}`}>{t('prof.open')}</label>
              <input id={`h-o-${i}`} type="time" value={h.open} onChange={(e) => setHours(i, 'open', e.target.value)} />
            </div>
            <div className="field" style={{ flex: '1 1 110px', margin: 0 }}>
              <label htmlFor={`h-c-${i}`}>{t('prof.close')}</label>
              <input id={`h-c-${i}`} type="time" value={h.close} onChange={(e) => setHours(i, 'close', e.target.value)} />
            </div>
            <label>Weekly holiday or note<input maxLength={80} value={h.note??''} onChange={e=>setHours(i,'note',e.target.value)}/></label>
            <button type="button" className="btn btn-small btn-danger" onClick={() => setP({ ...p, hours: p.hours.filter((_, j) => j !== i) })}>
              {t('prof.remove')}
            </button>
          </div>
        ))}
        <button type="button" className="btn btn-small" onClick={() => setP({ ...p, hours: [...p.hours, { days: '', open: '09:00', close: '21:00' }] })}>
          {t('prof.addHours')}
        </button>
      </fieldset>
      <fieldset className="card" disabled={!editable}>
        <legend>{t('about.title')}</legend>
        <div className="field">
          <label htmlFor="pf-services">{t('prof.services')}</label>
          <textarea id="pf-services" value={services} onChange={(e) => setServices(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="pf-about">{t('prof.about')}</label>
          <textarea id="pf-about" maxLength={1500} value={str('about')} onChange={(e) => set('about')(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="pf-about-hi">{t('prof.aboutHi')}</label>
          <textarea id="pf-about-hi" lang="hi" maxLength={1500} value={str('about_hi')} onChange={(e) => set('about_hi')(e.target.value)} />
        </div>
      </fieldset>
      <fieldset id="appearance" className="card" style={{scrollMarginTop:85}} disabled={!editable}>
        <legend>{t('prof.website')}</legend>
        <div className="grid-2">
          <TextField id="pf-site_title" label={t('prof.siteTitle')} value={str('site_title')} onChange={set('site_title')} maxLength={80} />
          <TextField id="pf-social" label="Social profile URL" value={str('social_url')} onChange={set('social_url')} maxLength={300} type="url" />
          <TextField id="pf-map_url" label={t('prof.mapUrl')} value={str('map_url')} onChange={set('map_url')} maxLength={300} type="url" />
        </div>
        <div className="field">
          <label htmlFor="pf-site_description">{t('prof.siteDescription')}</label>
          <textarea id="pf-site_description" maxLength={200} value={str('site_description')} onChange={(e) => set('site_description')(e.target.value)} />
        </div>
        <p style={{ fontWeight: 500, margin: '8px 0 0' }}>{t('prof.sections')}</p>
        <div className="grid-2">
          {SECTION_KEYS.map((k) => (
            <label className="checkbox" key={k}>
              <input type="checkbox" checked={p.sections?.[k] !== false} onChange={(e) => setP({ ...p, sections: { ...p.sections, [k]: e.target.checked } })} />
              {t(`section.${k}` as MessageKey)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="card">
        <h2 style={{ fontSize: '1rem' }}>{t('prof.images')}</h2>
        <ImageField label={t('prof.logo')} url={(p.logo_url as string | null) ?? null} endpoint="/api/owner/media/logo" editable={editable} onChange={reload} />
        {['cover','gallery1','gallery2'].map(slot=><ImageField key={slot} label={{cover:'Cover image',gallery1:'Gallery photo 1',gallery2:'Gallery photo 2'}[slot]??slot} url={p[slot+'_url'] as string|null} endpoint={'/api/owner/media/'+slot} editable={editable} wide onChange={reload}/>)}
        <ImageField label={t('prof.storefront')} url={(p.storefront_url as string | null) ?? null} endpoint="/api/owner/media/storefront" editable={editable} wide onChange={reload} />
        <p className="small muted" style={{ margin: 0 }}>{t('prof.imageConsent')}</p>
      </div>
      <fieldset className="card" disabled={!editable}>
        <legend>{t('prof.branding')}</legend>
        <div className="grid-2">
          <TextField id="pf-accent" label={t('prof.accent')} value={str('accent_color')} onChange={set('accent_color')} maxLength={7} />
          <div className="field">
            <label htmlFor="pf-lang">{t('prof.defaultLang')}</label>
            <select id="pf-lang" value={str('default_language') || 'en'} onChange={(e) => set('default_language')(e.target.value)}>
              <option value="en">English</option>
              <option value="hi">हिन्दी</option>
            </select>
          </div>
        </div>
        <label className="checkbox">
          <input type="checkbox" checked={!!p.show_xalveriq_credit} onChange={(e) => set('show_xalveriq_credit')(e.target.checked)} />
          {t('prof.credit')}
        </label>
        <div className="field">
          <label htmlFor="pf-notes">{t('prof.privateNotes')}</label>
          <textarea id="pf-notes" maxLength={2000} value={str('private_notes')} onChange={(e) => set('private_notes')(e.target.value)} />
        </div>
      </fieldset>
      {editable && (
        <div>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? t('common.saving') : t('common.save')}
          </button>
        </div>
      )}
    </form>
  );
}

type FieldDef = [string, MessageKey, boolean?, string?];
function RecordList({ kind, fields, addLabel }: { kind: 'licences' | 'pharmacists'; fields: FieldDef[]; addLabel: string }) {
  const { t } = useI18n();
  const { user } = useSession();
  const editable = can(user, 'profile_edit');
  const { data, error, loading, reload } = useLoad<{ items: (Record<string, string | null> & { id: string; is_public: boolean })[] }>(`/api/owner/${kind}`);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const { confirm, dialog } = useConfirm();
  const save = async (id: string | null, values: Record<string, unknown>) => {
    setMsg(null);
    try {
      await api(id ? `/api/owner/${kind}/${id}` : `/api/owner/${kind}`, { method: id ? 'PATCH' : 'POST', json: values });
      setMsg({ kind: 'ok', text: t('common.saved') });
      setAdding(false);
      void reload();
    } catch (e) {
      setMsg({ kind: 'error', text: errorText(e, t) });
    }
  };
  return (
    <div className="stack" style={{ maxWidth: 880 }}>
      <p className="notice small">{t('prof.ownerEntered')}</p>
      {msg && <Message kind={msg.kind}>{msg.text}</Message>}
      <LoadState loading={loading && !data} error={error} onRetry={reload} />
      {data?.items.map((r) => (
        <RecordForm
          key={r.id}
          fields={fields}
          initial={r}
          editable={editable}
          onSave={(v) => save(r.id, v)}
          photoEndpoint={kind === 'pharmacists' ? `/api/owner/pharmacists/${r.id}/photo` : undefined}
          onPhoto={reload}
          onDelete={async () => {
            if (!(await confirm(`${t('common.delete')}?`, true))) return;
            try {
              await api(`/api/owner/${kind}/${r.id}`, { method: 'DELETE' });
              void reload();
            } catch (e) {
              setMsg({ kind: 'error', text: errorText(e, t) });
            }
          }}
        />
      ))}
      {editable &&
        (adding ? (
          <RecordForm fields={fields} initial={{ is_public: true }} editable onSave={(v) => save(null, v)} onDelete={() => setAdding(false)} />
        ) : (
          <div>
            <button className="btn" onClick={() => setAdding(true)}>
              {addLabel}
            </button>
          </div>
        ))}
      {dialog}
    </div>
  );
}

function RecordForm({
  fields,
  initial,
  editable,
  onSave,
  onDelete,
  photoEndpoint,
  onPhoto,
}: {
  photoEndpoint?: string;
  onPhoto?: () => void;
  fields: FieldDef[];
  initial: Record<string, unknown>;
  editable: boolean;
  onSave: (v: Record<string, unknown>) => void;
  onDelete: () => void;
}) {
  const { t } = useI18n();
  const [v, setV] = useState<Record<string, unknown>>(() => Object.fromEntries([...fields.map(([k]) => [k, initial[k] ?? '']), ['is_public', initial.is_public ?? true]]));
  const idp = String(initial.id ?? 'new');
  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(v);
      }}
    >
      <fieldset disabled={!editable} style={{ border: 'none', padding: 0, margin: 0 }}>
        <div className="grid-2">
          {fields.map(([k, label, required, type]) => (
            <TextField key={k} id={`${idp}-${k}`} label={t(label)} type={type} required={required} value={String(v[k] ?? '')} onChange={(x) => setV({ ...v, [k]: x })} maxLength={250} />
          ))}
        </div>
        <label className="checkbox">
          <input type="checkbox" checked={!!v.is_public} onChange={(e) => setV({ ...v, is_public: e.target.checked })} />
          {t('prof.isPublic')}
        </label>
        {photoEndpoint && <ImageField label={t('prof.photo')} url={(initial.photo_url as string | null) ?? null} endpoint={photoEndpoint} editable={editable} onChange={onPhoto ?? (() => undefined)} />}
        {editable && (
          <div className="row">
            <button className="btn btn-primary btn-small" type="submit">
              {t('common.save')}
            </button>
            <button className="btn btn-small btn-danger" type="button" onClick={onDelete}>
              {initial.id ? t('prof.remove') : t('common.cancel')}
            </button>
          </div>
        )}
      </fieldset>
    </form>
  );
}
