import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useI18n } from '../i18n/i18n.tsx';
import { api } from '../lib/api.ts';
import { formatDate, formatDateTime, localiseDays, rupees } from '../lib/format.ts';
import { IconArrowRight, IconBadge, IconCheck, IconChat, IconClock, IconPill, IconPin, IconSearch, IconStore, IconUser } from '../ui/icons.tsx';
import { ContactAction, contactMode } from './contact.tsx';
import { OpenStatus, TodayHours } from './PublicLayout.tsx';
import { StatusChip } from './MedicineSearch.tsx';
import { addressLine, useStore, type PublicProfile } from './store.tsx';
import { PageHeader } from './PageHeader.tsx';
import { Reveal, useTypedText } from './motion.tsx';
import { StorePhotos } from './StorePhotos.tsx';

interface Licence {
  licence_number: string;
  licence_type: string | null;
  holder_name: string | null;
  premises: string | null;
  authority: string | null;
  valid_until: string | null;
  status_note: string | null;
}
interface Pharmacist {
  name: string;
  registration_number: string | null;
  registration_authority: string | null;
  qualification: string | null;
  photo_url: string | null;
}
interface Disclosures {
  licences: Licence[];
  pharmacists: Pharmacist[];
}
function useDisclosures() {
  const { store } = useStore();
  const [d, setD] = useState<Disclosures | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    if (!store) return;
    api<Disclosures>(`/api/public/pharmacy/${store.slug}/disclosures`)
      .then(setD)
      .catch(() => setErr(true));
  }, [store]);
  return { d, err };
}

function SectionHead({ title, lead, action }: { title: string; lead?: string; action?: ReactNode }) {
  return (
    <div className="section-head">
      <div>
        <h2>{title}</h2>
        {lead && <p className="muted">{lead}</p>}
      </div>
      {action}
    </div>
  );
}

function HoursList({ p }: { p: PublicProfile }) {
  const { t, lang } = useI18n();
  if (!p.hours.length) return <p className="muted">{t('common.notProvided')}</p>;
  return (
    <dl className="hours">
      {p.hours.map((h, i) => (
        <div key={i}>
          <dt>{localiseDays(h.days, lang)}</dt>
          <dd>
            {h.open} – {h.close}
            {h.note ? ` (${h.note})` : ''}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ContactButtons({ p }: { p: PublicProfile }) {
  return (
    <div className="row">
      <ContactAction kind="call" p={p} variant="primary" />
      <ContactAction kind="whatsapp" p={p} />
      <ContactAction kind="directions" p={p} />
      {p.map_url && <ContactAction kind="map" p={p} />}
    </div>
  );
}

function PublishedLine({ className = 'small muted' }: { className?: string }) {
  const { t, lang } = useI18n();
  const { store } = useStore();
  if (!store) return null;
  return (
    <p className={className}>
      {store.publication ? `${t('home.lastPublished')}: ${formatDateTime(store.publication.publishedAt, lang)} (${t('common.ist')})` : t('home.notPublished')}
      {store.reviewedAt && <span className="sub">{t('med.checked')} · {formatDateTime(store.reviewedAt, lang)}</span>}
      {store.reviewDue && Date.parse(store.reviewDue) < Date.now() && <strong className="late">{t('med.stale')}</strong>}
    </p>
  );
}

// ---------------------------------------------------------------- Home

interface PreviewItem {
  name: string;
  generic_name?:string;category?:string;
  composition: string | null;
  strength: string | null;
  pack: string | null;
  manufacturer: string | null;
  form: string | null;
  disclosure?: {ptc:number;basis:string;effective:string};
  availability: string;
  selling_paise: number | null;
  mrp_paise: number | null;
}

function MedicinePreview() {
  const { t } = useI18n();
  const { store } = useStore();
  const [items, setItems] = useState<PreviewItem[] | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    if (!store?.publication) return;
    api<{ items: PreviewItem[] }>(`/api/public/pharmacy/${store.slug}/inventory?pageSize=6&sort=availability`)
      .then((r) => setItems(r.items))
      .catch(() => setErr(true));
  }, [store]);
  if (!store) return null;
  const showPrices = store.showPrices;
  return (
    <section className="section">
      <Reveal className="container">
        <SectionHead
          title={t('avail.title')}
          lead={t('avail.lead')}
          action={
            <Link className="btn" to="/medicines">
              {t('home.viewAll')} <IconArrowRight size={18} />
            </Link>
          }
        />
        {!store.publication ? (
          <p className="notice">{t('avail.empty')}</p>
        ) : err ? (
          <p className="notice notice-error">{t('common.error')}</p>
        ) : !items ? (
          <div className="skeleton skeleton-block" role="status" aria-label={t('common.loading')} />
        ) : (
          <div className="table-wrap cards-wrap">
            <table className="cards-mobile med-table">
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
                {items.map((i, n) => (
                  <tr key={`${i.name}-${i.strength}-${n}`}>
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
        )}
        <div className="spread" style={{ marginTop: 10 }}>
          <PublishedLine />
          {store.profile.is_demo && <p className="small sample-note">{t('avail.sample')}</p>}
        </div>
      </Reveal>
    </section>
  );
}

function QuickAccess({ p }: { p: PublicProfile }) {
  const { t } = useI18n();
  const items: { to: string; icon: ReactNode; title: string; desc: ReactNode }[] = [
    { to: '/medicines', icon: <IconSearch />, title: t('quick.search'), desc: t('quick.searchDesc') },
    { to: '/licence#licence', icon: <IconBadge />, title: t('quick.licence'), desc: t('quick.licenceDesc') },
    { to: '/licence#pharmacist', icon: <IconUser />, title: t('quick.pharmacist'), desc: t('quick.pharmacistDesc') },
    { to: '/contact#location', icon: <IconPin />, title: t('quick.location'), desc: p.city ?? t('quick.locationDesc') },
    { to: '/contact#hours', icon: <IconClock />, title: t('quick.hours'), desc: <TodayHours p={p} /> },
    { to: '/contact', icon: <IconChat />, title: t('quick.contact'), desc: t('quick.contactDesc') },
  ];
  return (
    <section className="quick" aria-label={t('quick.title')}>
      <div className="container">
        <ul className="quick-grid">
          {items.map((i) => (
            <li key={i.to}>
              <Link to={i.to} className="quick-item">
                <span className="quick-icon">{i.icon}</span>
                <span>
                  <span className="quick-title">{i.title}</span>
                  <span className="quick-desc">{i.desc}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Glass strip under the hero: licence, pharmacist, location, hours — facts the store itself provided. */
function TrustStrip({ p, d }: { p: PublicProfile; d: Disclosures | null }) {
  const { t, pick } = useI18n();
  const lic = d?.licences[0];
  const ph = d?.pharmacists[0];
  const items: { to: string; icon: ReactNode; title: string; value: ReactNode }[] = [
    { to: '/licence#licence', icon: <IconBadge />, title: t('lic.number'), value: lic?.licence_number ?? (d ? t('common.notProvided') : '…') },
    {
      to: '/licence#pharmacist',
      icon: <IconUser />,
      title: t('lp.pharmacistTitle'),
      value: ph ? `${ph.name}${ph.registration_number ? ` · ${ph.registration_number}` : ''}` : d ? t('common.notProvided') : '…',
    },
    { to: '/contact#location', icon: <IconPin />, title: t('quick.location'), value: [p.city, p.state].filter(Boolean).join(', ') || addressLine(p, pick) || t('common.notProvided') },
    { to: '/contact#hours', icon: <IconClock />, title: t('home.hours'), value: <TodayHours p={p} /> },
  ];
  return (
    <div className="container">
      <ul className="trust-strip" aria-label={t('home.licencePharmacist')}>
        {items.map((i) => (
          <li key={i.to}>
            <Link to={i.to} className="trust-item">
              <span className="trust-icon">{i.icon}</span>
              <span className="trust-text">
                <span className="trust-title">{i.title}</span>
                <span className="trust-value">{i.value}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

const SEARCH_EXAMPLES = ['Paracetamol 500', 'Cetirizine 10 mg', 'Amoxicillin 250', 'ORS sachet', 'Vitamin D3'];

/** Hero search with a gently typed example in the placeholder. */
function HeroSearch() {
  const { t } = useI18n();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [focused, setFocused] = useState(false);
  const typed = useTypedText(SEARCH_EXAMPLES, !q && !focused);
  return (
    <form
      role="search"
      className="hero-search"
      onSubmit={(e) => {
        e.preventDefault();
        nav(q.trim() ? `/medicines?q=${encodeURIComponent(q.trim())}` : '/medicines');
      }}
    >
      <label htmlFor="home-q" className="query-label">
        {t('med.searchLabel')}
      </label>
      <div className="search-box search-lg">
        <IconSearch size={22} />
        <input
          id="home-q"
          type="search"
          maxLength={80}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={`${t('med.eg')} ${typed}`}
        />
        <button className="btn btn-primary" type="submit">
          {t('med.search')}
        </button>
      </div>
    </form>
  );
}

/** Three plain steps for visitors, joined by a flowing curve. */
function HowItWorks() {
  const { t } = useI18n();
  const steps = [
    { icon: <IconSearch size={22} />, title: t('steps.1t'), desc: t('steps.1d') },
    { icon: <IconCheck size={22} />, title: t('steps.2t'), desc: t('steps.2d') },
    { icon: <IconPin size={22} />, title: t('steps.3t'), desc: t('steps.3d') },
  ];
  return (
    <section className="section steps-section" aria-labelledby="steps-h">
      <div className="container">
        <Reveal>
          <h2 id="steps-h" className="steps-title">
            {t('steps.title')}
          </h2>
        </Reveal>
        <div className="steps-wrap">
          <svg className="steps-curve" viewBox="0 0 1000 120" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="steps-grad" x1="0" x2="1">
                <stop offset="0" stopColor="#14b37d" stopOpacity="0.15" />
                <stop offset="0.5" stopColor="#0a8a5c" stopOpacity="0.9" />
                <stop offset="1" stopColor="#38bdf8" stopOpacity="0.2" />
              </linearGradient>
            </defs>
            <path d="M0 70 C 160 10, 330 120, 500 60 S 840 0, 1000 60" />
          </svg>
          <ol className="steps">
            {steps.map((st, n) => (
              <Reveal as="li" key={st.title} delay={n * 140} className="step">
                <span className="step-num">{n + 1}</span>
                <span className="step-icon">{st.icon}</span>
                <h3>{st.title}</h3>
                <p>{st.desc}</p>
              </Reveal>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

export function HomePage() {
  const { t, pick } = useI18n();
  const { store } = useStore();
  const { d } = useDisclosures();
  if (!store) return null;
  const p = store.profile;
  const s = p.sections;
  const name = pick(p.business_name, p.business_name_hi);
  const about = pick(p.about, p.about_hi);
  // A store's own photo wins; the illustrative photo is only used on the fictional demo store.
  const heroImg = p.cover_url || p.storefront_url;
  const isUp = /^(uttar pradesh|उत्तर प्रदेश|up)$/i.test(p.state?.trim() ?? '');
  return (
    <>
      {isUp && <aside className="guidance-strip"><div className="container"><strong>UP FSDA</strong><span>{pick('Weekly stock and pharmacy disclosures','साप्ताहिक स्टॉक और फ़ार्मेसी विवरण')}</span><a href="#store-guidance">{pick('Read guidance','निर्देश पढ़ें')} ↓</a></div></aside>}
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-main">
            <p className="eyebrow">
              <IconPill size={16} />
              {name}
            </p>
            <h1>
              {t('home.headingA')} <span className="accent-text">{t('home.headingB')}</span>
            </h1>
            <p className="lead">{t('home.lead')}</p>
            {store.counter && <p className="counter">{store.counter}</p>}
            <HeroSearch />
            <PublishedLine className="small muted hero-updated" />
            <div className="hero-actions">
              <ContactAction kind="whatsapp" p={p} />
              <ContactAction kind="directions" p={p} />
              <Link to="/medicines" className="btn">
                <IconPill size={18} />
                {t('home.browse')}
              </Link>
            </div>
          </div>
          <aside className="hero-side" aria-label={t('home.storeInfo')}>
            {heroImg && (
              <div className="hero-orbit" aria-hidden="true">
                <span className="orbit-ring" />
                <span className="orbit-arc">
                  <i />
                </span>
              </div>
            )}
            {!heroImg && p.is_demo && <StorePhotos />}
            {heroImg && (
              <figure className="hero-photo">
                <img src={heroImg} alt={p.storefront_url ? t('home.storefrontAlt', { name }) : t('home.heroPhotoAlt')} width={440} height={400} loading="eager" />
              </figure>
            )}
            <div className={`info-panel${heroImg ? ' info-float' : ''}`}>
              <div className="info-row info-address">
                <IconPin size={20} />
                <div>
                  <div className="info-label">{t('home.address')}</div>
                  <div>{addressLine(p, pick) || t('common.notProvided')}</div>
                </div>
              </div>
              <div className="info-row">
                <IconClock size={20} />
                <div>
                  <div className="info-label">
                    {t('home.hours')} <OpenStatus p={p} />
                  </div>
                  <div>
                    <TodayHours p={p} />
                  </div>
                </div>
              </div>
              <div className="info-actions">
                <ContactAction kind="call" p={p} variant="primary" />
              </div>
            </div>
          </aside>
        </div>
        {s.licence_pharmacist && <TrustStrip p={p} d={d} />}
      </section>

      {isUp && <section className="store-guide container section" id="store-guidance">
        <div><h2>{pick('UP FSDA pharmacy guidance','यूपी एफएसडीए के फ़ार्मेसी निर्देश')}</h2>
        <p>{pick('The UP government’s 24 November 2026 release describes the FSDA order of 1 October 2026.', '24 नवंबर 2026 की सरकारी विज्ञप्ति में 1 अक्टूबर 2026 के एफएसडीए आदेश का विवरण है।')}</p>
        <a href="https://information.up.gov.in/admin/UploadDocument/OtherPress/compressed_3c9436ef-2fba-4503-9d72-81340ec9eba5.pdf#page=2" target="_blank" rel="noopener">{pick('Read the government release','सरकारी विज्ञप्ति पढ़ें')} ↗</a></div>
        <div><h3>{pick('At the counter','काउंटर पर')}</h3>
        <p>{pick('Scan the counter QR to open the catalogue. Check the publication date for the weekly stock list. Licence details and the registered pharmacist’s information are available on the store profile.', 'काउंटर का QR स्कैन करके सूची खोलें। साप्ताहिक स्टॉक की प्रकाशन तारीख देखें। प्रोफ़ाइल पर लाइसेंस और पंजीकृत फ़ार्मासिस्ट का विवरण उपलब्ध है।')}</p>
        <Link to="/licence">{pick('View licence and pharmacist','लाइसेंस और फ़ार्मासिस्ट देखें')} →</Link>
        <h3>{pick('Hospital counters','अस्पताल काउंटर')}</h3><p>{pick('The release covers purchase and consumer price disclosures at hospital pharmacies serving inpatients with limited buying options. The hospital sample shows approved consumer prices with their price basis and effective date.', 'विज्ञप्ति में सीमित खरीद विकल्प वाले भर्ती मरीजों की अस्पताल फ़ार्मेसियों के खरीद और उपभोक्ता मूल्य का उल्लेख है। अस्पताल के नमूने में PTC का आधार और लागू तारीख देखें।')}</p></div>
      </section>}
      <HowItWorks />
      {/* The trust strip already covers licence, pharmacist, location and hours. */}
      {s.quick_access && !s.licence_pharmacist && <QuickAccess p={p} />}
      {s.medicines_preview && <MedicinePreview />}

      {((s.about && about) || (s.services && p.services.length > 0)) && (
        <section className="section section-alt">
          <Reveal className="container two-col">
            {s.about && about && (
              <div>
                <h2>{t('about.heading')}</h2>
                <p className="prose">{about}</p>
                <Link to="/about" className="text-link">
                  {t('nav.about')} <IconArrowRight size={16} />
                </Link>
              </div>
            )}
            {s.services && p.services.length > 0 && (
              <div>
                <h2>{t('services.title')}</h2>
                <ul className="check-list">
                  {p.services.map((sv) => (
                    <li key={sv}>
                      <IconCheck size={18} />
                      <span>{sv}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Reveal>
        </section>
      )}

      {s.licence_pharmacist && (
        <section className="section">
          <Reveal className="container">
            <SectionHead
              title={t('lp.title')}
              lead={t('lp.lead')}
              action={
                <Link className="btn" to="/licence">
                  {t('nav.licencePharmacist')} <IconArrowRight size={18} />
                </Link>
              }
            />
            <div className="two-col">
              <div className="panel">
                <h3 className="panel-title">
                  <IconBadge size={20} /> {t('lp.licenceTitle')}
                </h3>
                {d?.licences[0] ? <LicenceFacts l={d.licences[0]} compact /> : <p className="muted">{d ? t('lic.empty') : t('common.loading')}</p>}
              </div>
              <div className="panel">
                <h3 className="panel-title">
                  <IconUser size={20} /> {t('lp.pharmacistTitle')}
                </h3>
                {d?.pharmacists[0] ? <PharmacistCard ph={d.pharmacists[0]} compact /> : <p className="muted">{d ? t('ph.empty') : t('common.loading')}</p>}
              </div>
            </div>
          </Reveal>
        </section>
      )}

      {s.contact && (
        <section className="section section-alt" id="visit">
          <Reveal className="container two-col">
            <div>
              <h2>{t('contact.heading')}</h2>
              <p className="muted">{t('contact.lead')}</p>
              <dl className="contact-facts">
                <div>
                  <dt>{t('home.address')}</dt>
                  <dd>{addressLine(p, pick) || t('common.notProvided')}</dd>
                </div>
                {p.phone && (
                  <div>
                    <dt>{t('contact.phone')}</dt>
                    <dd>{p.phone}</dd>
                  </div>
                )}
                {p.email && (
                  <div>
                    <dt>{t('contact.email')}</dt>
                    <dd>{p.email}</dd>
                  </div>
                )}
              </dl>
              <ContactButtons p={p} />
            </div>
            <div>
              <h2>{t('home.hours')}</h2>
              <HoursList p={p} />
            </div>
          </Reveal>
        </section>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Licence & pharmacist

function LicenceFacts({ l, compact = false }: { l: Licence; compact?: boolean }) {
  const { t, lang } = useI18n();
  const rows: [string, string | null][] = [
    [t('lic.number'), l.licence_number],
    [t('lic.type'), l.licence_type],
    [t('lic.holder'), l.holder_name],
    ...(compact
      ? []
      : ([
          [t('lic.premises'), l.premises],
          [t('lic.authority'), l.authority],
        ] as [string, string | null][])),
    [t('lic.validUntil'), l.valid_until ? formatDate(l.valid_until, lang) : null],
    ...(compact ? [] : ([[t('lic.note'), l.status_note]] as [string, string | null][])),
  ];
  return (
    <dl className="facts">
      {rows
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <div key={k} className="fact">
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
    </dl>
  );
}

function PharmacistCard({ ph, compact = false }: { ph: Pharmacist; compact?: boolean }) {
  const { t } = useI18n();
  return (
    <div className="pharmacist">
      {ph.photo_url ? (
        <img className="avatar" src={ph.photo_url} alt={ph.name} width={compact ? 72 : 112} height={compact ? 72 : 112} loading="lazy" />
      ) : (
        <div className={`avatar avatar-empty${compact ? ' sm' : ''}`} role="img" aria-label={t('ph.photoAlt')}>
          <IconUser size={compact ? 32 : 48} />
        </div>
      )}
      <div className="pharmacist-body">
        <div className="pharmacist-name">{ph.name}</div>
        <dl className="facts">
          <div className="fact">
            <dt>{t('ph.reg')}</dt>
            <dd>{ph.registration_number ?? t('common.notProvided')}</dd>
          </div>
          {!compact && (
            <div className="fact">
              <dt>{t('ph.authority')}</dt>
              <dd>{ph.registration_authority ?? t('common.notProvided')}</dd>
            </div>
          )}
          <div className="fact">
            <dt>{t('ph.qualification')}</dt>
            <dd>{ph.qualification ?? t('common.notProvided')}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

function useHashScroll(ready: boolean) {
  const loc = useLocation();
  useEffect(() => {
    if (!ready || !loc.hash) return;
    document.getElementById(loc.hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [ready, loc.hash]);
}

export function LicencePharmacistPage() {
  const { t } = useI18n();
  const { d, err } = useDisclosures();
  useHashScroll(!!d);
  return (
    <>
      <PageHeader title={t('lp.title')} lead={t('lp.lead')} />
      <div className="container section page-body">
        {err && <div className="notice notice-error">{t('common.error')}</div>}
        {!d && !err && <div className="skeleton skeleton-block" role="status" aria-label={t('common.loading')} />}
        {d && (
          <div className="two-col">
            <section id="licence" aria-labelledby="lic-h">
              <h2 id="lic-h" className="panel-title">
                <IconBadge size={20} /> {t('lp.licenceTitle')}
              </h2>
              {d.licences.length === 0 && <p className="notice">{t('lic.empty')}</p>}
              <div className="stack">
                {d.licences.map((l) => (
                  <div className="panel" key={l.licence_number}>
                    <LicenceFacts l={l} />
                  </div>
                ))}
              </div>
              <p className="small muted" style={{ marginTop: 12 }}>
                {t('lic.disclaimer')}
              </p>
            </section>
            <section id="pharmacist" aria-labelledby="ph-h">
              <h2 id="ph-h" className="panel-title">
                <IconUser size={20} /> {t('lp.pharmacistTitle')}
              </h2>
              {d.pharmacists.length === 0 && <p className="notice">{t('ph.empty')}</p>}
              <div className="stack">
                {d.pharmacists.map((ph) => (
                  <div className="panel" key={ph.name + ph.registration_number}>
                    <PharmacistCard ph={ph} />
                  </div>
                ))}
              </div>
              <p className="small muted" style={{ marginTop: 12 }}>
                {t('ph.disclaimer')}
              </p>
            </section>
          </div>
        )}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- About / Contact / Privacy

export function AboutPage() {
  const { t, pick } = useI18n();
  const { store } = useStore();
  if (!store) return null;
  const p = store.profile;
  return (
    <>
      <PageHeader title={t('about.heading')} lead={t('about.lead')} />
      <div className="container section page-body">
        <div className="two-col">
          <div>
            {p.storefront_url && <img className="storefront" src={p.storefront_url} alt={t('home.storefrontAlt', { name: pick(p.business_name, p.business_name_hi) })} loading="lazy" />}
            <p className="prose">{pick(p.about, p.about_hi) || t('common.notProvided')}</p>
          </div>
          <div className="stack">
            {p.services.length > 0 && (
              <div className="panel">
                <h2 className="panel-title">
                  <IconStore size={20} /> {t('services.title')}
                </h2>
                <ul className="check-list">
                  {p.services.map((s) => (
                    <li key={s}>
                      <IconCheck size={18} />
                      <span>{s}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="panel">
              <h2 className="panel-title">
                <IconClock size={20} /> {t('home.hours')}
              </h2>
              <HoursList p={p} />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

export function ContactPage() {
  const { t, pick } = useI18n();
  const { store } = useStore();
  useHashScroll(!!store);
  if (!store) return null;
  const p = store.profile;
  const mode = contactMode(p);
  return (
    <>
      <PageHeader title={t('contact.heading')} lead={t('contact.lead')} />
      <div className="container section page-body">
        <div className="two-col">
          <div className="stack">
            <div className="panel" id="location">
              <h2 className="panel-title">
                <IconPin size={20} /> {t('home.address')}
              </h2>
              <p>{addressLine(p, pick) || t('common.notProvided')}</p>
              <div className="row">
                <ContactAction kind="directions" p={p} />
                {(p.map_url || mode === 'preview') && <ContactAction kind="map" p={p} />}
              </div>
            </div>
            <div className="panel">
              <h2 className="panel-title">
                <IconChat size={20} /> {t('footer.contact')}
              </h2>
              <dl className="facts">
                <div className="fact">
                  <dt>{t('contact.phone')}</dt>
                  <dd>{p.phone ?? t('common.notProvided')}</dd>
                </div>
                <div className="fact">
                  <dt>{t('home.whatsapp')}</dt>
                  <dd>{p.whatsapp ?? t('common.notProvided')}</dd>
                </div>
                <div className="fact">
                  <dt>{t('contact.email')}</dt>
                  <dd>{p.email ?? t('common.notProvided')}</dd>
                </div>
              </dl>
              <div className="row" style={{ marginTop: 12 }}>
                <ContactAction kind="call" p={p} variant="primary" />
                <ContactAction kind="whatsapp" p={p} />
                <ContactAction kind="email" p={p} />
              </div>
            </div>
          </div>
          <div className="stack">
            <div className="panel" id="hours">
              <h2 className="panel-title">
                <IconClock size={20} /> {t('home.hours')} <OpenStatus p={p} />
              </h2>
              <HoursList p={p} />
            </div>
            <p className="notice small">{t('contact.noForms')}</p>
          </div>
        </div>
      </div>
    </>
  );
}

export function PrivacyPage() {
  const { t } = useI18n();
  return (
    <>
      <PageHeader title={t('privacy.title')} />
      <div className="container section page-body">
        <div className="prose-block">
          <p>{t('privacy.p1')}</p>
          <p>{t('privacy.p2')}</p>
          <p>{t('privacy.p3')}</p>
          <p className="small muted">{t('footer.notice')}</p>
        </div>
      </div>
    </>
  );
}

export function NotFoundPage() {
  const { t } = useI18n();
  return (
    <div className="container section page-body">
      <h1>{t('notFound.title')}</h1>
      <Link to="/" className="btn">
        {t('notFound.home')}
      </Link>
    </div>
  );
}
