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
  const { t, pick } = useI18n();
  const { user } = useSession();
  const { data, error, loading, reload } = useLoad<Resp>('/api/owner/settings');
  const [showPrices, setShowPrices] = useState(true);
  const [threshold, setThreshold] = useState('10');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [pwMsg, setPwMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [providers, setProviders] = useState({ facebook: false, phone: false });
  const [identity, setIdentity] = useState<{facebookLinked:boolean;phone:string|null}|null>(null);
  const [linkPhone, setLinkPhone] = useState('');
  const [linkPassword, setLinkPassword] = useState('');
  const [linkOtp, setLinkOtp] = useState('');
  const [linkPending, setLinkPending] = useState(false);
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkMessage, setLinkMessage] = useState<{kind:'ok'|'error';text:string}|null>(null);
  useEffect(() => {
    api<{facebook:boolean;phone:boolean}>('/api/auth/options').then(setProviders).catch(()=>undefined);
    api<{facebookLinked:boolean;phone:string|null}>('/api/auth/identity').then(setIdentity).catch(()=>undefined);
  }, []);
  useEffect(() => {
    if (data) {
      setShowPrices(data.settings.show_prices);
      setThreshold(String(data.settings.low_stock_threshold));
    }
  }, [data]);
  const owner = user.role !== 'staff';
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
          {(providers.facebook || providers.phone) && <section className="card stack" aria-label={pick('Other sign-in methods','अन्य साइन इन तरीके')}>
            <h2>{pick('Other sign-in methods','अन्य साइन इन तरीके')}</h2>
            {linkMessage && <Message kind={linkMessage.kind}>{linkMessage.text}</Message>}
            {new URLSearchParams(window.location.search).get('facebook') === 'linked' && <Message kind="ok">{pick('Facebook linked. You can use it to sign in.','Facebook जुड़ गया। अब उससे साइन इन कर सकते हैं।')}</Message>}
            {new URLSearchParams(window.location.search).get('facebook') === 'error' && <Message kind="error">{pick('Facebook could not be linked. Please try again.','Facebook नहीं जुड़ सका। फिर प्रयास करें।')}</Message>}
            {providers.facebook && <div className="stack">
              <p className="small muted">{identity?.facebookLinked ? pick('Facebook is linked to this account.','Facebook इस खाते से जुड़ा है।') : pick('Link Facebook after signing in here to use it next time.','अगली बार उपयोग करने के लिए Facebook को यहाँ जोड़ें।')}</p>
              {!identity?.facebookLinked && <button className="btn" type="button" onClick={async()=>{
                setLinkMessage(null);setLinkBusy(true);
                try{const result=await api<{url:string}>('/api/auth/facebook/link',{method:'POST'});window.location.assign(result.url)}
                catch(error){setLinkMessage({kind:'error',text:errorText(error,t)});setLinkBusy(false)}
              }} disabled={linkBusy}>{pick('Link Facebook','Facebook जोड़ें')}</button>}
            </div>}
            {providers.phone && <div className="stack">
              <p className="small muted">{identity?.phone ? `${pick('Linked mobile:','जुड़ा मोबाइल:')} ${identity.phone}` : pick('Verify your mobile number to enable OTP sign-in.','OTP साइन इन के लिए अपना मोबाइल नंबर सत्यापित करें।')}</p>
              {linkPending ? <form className="stack" onSubmit={async event=>{
                event.preventDefault();setLinkBusy(true);setLinkMessage(null);
                try{await api('/api/auth/phone/verify',{method:'POST',json:{code:linkOtp.trim()}});setLinkPending(false);setLinkOtp('');setLinkPassword('');setLinkMessage({kind:'ok',text:pick('Mobile number verified and linked.','मोबाइल नंबर सत्यापित होकर जुड़ गया।')});setIdentity(await api('/api/auth/identity'))}
                catch(error){setLinkMessage({kind:'error',text:errorText(error,t)})}finally{setLinkBusy(false)}
              }}><div className="field"><label htmlFor="link-otp">{pick('SMS verification code','एसएमएस सत्यापन कोड')}</label><input id="link-otp" type="text" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{4,10}" value={linkOtp} onChange={event=>setLinkOtp(event.target.value)} /></div><button className="btn btn-primary" type="submit" disabled={linkBusy}>{pick('Verify mobile number','मोबाइल नंबर सत्यापित करें')}</button></form>
              : <form className="stack" onSubmit={async event=>{
                event.preventDefault();setLinkBusy(true);setLinkMessage(null);
                try{await api('/api/auth/phone/link/start',{method:'POST',json:{phone:'+91'+linkPhone.replace(/\D/g,''),password:linkPassword}});setLinkPending(true);setLinkMessage({kind:'ok',text:pick('A verification code was sent to your phone.','आपके फोन पर सत्यापन कोड भेजा गया।')})}
                catch(error){setLinkMessage({kind:'error',text:errorText(error,t)})}finally{setLinkBusy(false)}
              }}><div className="field"><label htmlFor="link-mobile">{pick('Indian mobile number','भारतीय मोबाइल नंबर')}</label><div className="login-phone-row"><span className="login-country-prefix">+91</span><input id="link-mobile" type="tel" inputMode="numeric" autoComplete="tel-national" required pattern="[0-9]{10}" value={linkPhone} onChange={event=>setLinkPhone(event.target.value)} /></div></div><div className="field"><label htmlFor="link-password">{pick('Current password','मौजूदा पासवर्ड')}</label><input id="link-password" type="password" autoComplete="current-password" required value={linkPassword} onChange={event=>setLinkPassword(event.target.value)} /></div><button className="btn" type="submit" disabled={linkBusy}>{pick('Send verification code','सत्यापन कोड भेजें')}</button></form>}
            </div>}
          </section>}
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
