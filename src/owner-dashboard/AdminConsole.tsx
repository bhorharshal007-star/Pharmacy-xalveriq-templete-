import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useI18n } from '../i18n/i18n.tsx';
import { api, errorText } from '../lib/api.ts';
import { formatDateTime } from '../lib/format.ts';
import { LanguageToggle } from '../i18n/i18n.tsx';
import { IconLogout, IconStore } from '../ui/icons.tsx';
import { LoadState, useLoad, useSession } from './ui.tsx';

interface AdminStore {
  slug:string;businessName:string;kind:string|null;plan:string|null;
  counts:{total:number;available:number;lowStock:number;outOfStock:number};
  pending:{added:number;changed:number;removed:number};
  hasPendingChanges:boolean;
  publication:{publishedAt:string|null;itemCount:number|null}|null;
}

export default function AdminConsole() {
  const {t,pick,lang}=useI18n();
  const {refresh,logout,user,store:current}=useSession();
  const nav=useNavigate();
  const {data,error,loading,reload}=useLoad<{stores:AdminStore[];currentStore:string}>('/api/admin/overview');
  const [opening,setOpening]=useState<string|null>(null);
  const [actionError,setActionError]=useState<string|null>(null);
  const stores=data?.stores??[];
  const totalMedicines=stores.reduce((n,store)=>n+store.counts.total,0);
  const pendingStores=stores.filter(store=>store.hasPendingChanges).length;
  const open=async (slug:string) => {
    setActionError(null);setOpening(slug);
    try {
      if (slug!==current.slug) await api('/api/auth/switch',{method:'POST',json:{store:slug}});
      await refresh();
      nav('/dashboard');
    } catch(err) {setActionError(errorText(err,t));setOpening(null);}
  };
  return <main className="admin-console">
    <header className="admin-header">
      <div className="admin-brand"><IconStore size={21}/><span>Xalveriq</span><span className="admin-brand-divider"/><span>{pick('Administration','प्रशासन')}</span></div>
      <div className="admin-header-actions"><LanguageToggle/><button className="admin-signout" onClick={async()=>{await logout();nav('/login');}}><IconLogout size={17}/>{pick('Sign out','साइन आउट')}</button></div>
    </header>
    <div className="admin-content">
      <div className="admin-heading"><div><p className="admin-eyebrow">{pick('PLATFORM WORKSPACE','प्लेटफ़ॉर्म कार्यक्षेत्र')}</p><h1>{pick('Pharmacy operations','फ़ार्मेसी संचालन')}</h1><p>{pick('Manage only the pharmacies assigned to your Xalveriq account.','अपने Xalveriq खाते को सौंपी गई फ़ार्मेसियों को ही प्रबंधित करें।')}</p></div><span className="admin-identity">{user.displayName}</span></div>
      <LoadState loading={loading&&!data} error={error} onRetry={reload}/>
      {actionError&&<div className="notice notice-error" role="alert">{actionError}</div>}
      {data&&<>
        <details className="card"><summary>Add a pharmacy</summary>
          <form className="stack" onSubmit={async e=>{
            e.preventDefault();const values=Object.fromEntries(new FormData(e.currentTarget));
            try{await api('/api/admin/pharmacies',{method:'POST',json:values});await open(String(values.slug));}
            catch(err){setActionError(errorText(err,t));}
          }}>
            <label>Pharmacy name<input name="name" required/></label>
            <label>Website address after /p/<input name="slug" pattern="[a-z0-9\-]{3,48}" required/></label>
            <label>Licensed address<input name="address" required/></label>
            <label>Template<select name="kind"><option value="retail">Retail · Sharma</option><option value="hospital">Hospital · pharmacy counter</option></select></label>
            <button className="btn btn-primary">Create private draft</button>
          </form>
        </details>
        <AccessForm slug={current.slug}/>
        <section className="admin-summary" aria-label={pick('Account summary','खाते का सारांश')}>
          <div><strong>{stores.length}</strong><span>{pick('Assigned pharmacies','सौंपी गई फ़ार्मेसियाँ')}</span></div>
          <div><strong>{totalMedicines}</strong><span>{pick('Draft medicines','ड्राफ़्ट दवाएँ')}</span></div>
          <div><strong>{pendingStores}</strong><span>{pick('Stores with pending changes','लंबित बदलाव वाले स्टोर')}</span></div>
        </section>
        <div className="admin-section-title"><div><h2>{pick('Your pharmacies','आपकी फ़ार्मेसियाँ')}</h2><p>{pick('Each store has separate staff, drafts and publications.','हर स्टोर के कर्मचारी, ड्राफ़्ट और प्रकाशन अलग हैं।')}</p></div><button className="admin-refresh" onClick={reload}>{pick('Refresh','ताज़ा करें')}</button></div>
        {stores.length===0&&<p className="notice">{pick('No pharmacies have been assigned to this account. Contact the Xalveriq operator.','इस खाते को कोई फ़ार्मेसी नहीं सौंपी गई है। Xalveriq संचालक से संपर्क करें।')}</p>}
        <div className="admin-store-grid">{stores.map(store=><article className="admin-store" key={store.slug}>
          <div className="admin-store-top"><div className="admin-store-mark" aria-hidden="true">{store.businessName.slice(0,1).toUpperCase()}</div><div><h3>{store.businessName}</h3><p>{store.slug}</p></div></div>
          <div className="admin-tags">{store.kind&&<span>{store.kind}</span>}{store.plan&&<span>{store.plan}</span>}{store.slug===current.slug&&<span className="admin-current">{pick('Current workspace','वर्तमान कार्यक्षेत्र')}</span>}</div>
          <div className="admin-store-stats"><div><strong>{store.counts.total}</strong><span>{pick('Medicines','दवाएँ')}</span></div><div><strong>{store.counts.available}</strong><span>{pick('Available','उपलब्ध')}</span></div><div><strong>{store.counts.lowStock}</strong><span>{pick('Low stock','कम स्टॉक')}</span></div><div><strong>{store.counts.outOfStock}</strong><span>{pick('Out of stock','स्टॉक नहीं')}</span></div></div>
          <p className="admin-pending">{store.hasPendingChanges ? pick(`${store.pending.added} added · ${store.pending.changed} changed · ${store.pending.removed} removed pending`,`${store.pending.added} जोड़े · ${store.pending.changed} बदले · ${store.pending.removed} हटाए लंबित`) : pick('No pending medicine changes','कोई लंबित दवा बदलाव नहीं')}</p>
          <p className="admin-published">{store.publication?.publishedAt?pick('Last published','अंतिम प्रकाशन')+' · '+formatDateTime(store.publication.publishedAt,lang):pick('No publication yet','अभी कोई प्रकाशन नहीं')}</p>
          <button className="admin-open" onClick={()=>open(store.slug)} disabled={opening!==null}>{opening===store.slug?pick('Opening…','खुल रहा है…'):pick('Manage pharmacy','फ़ार्मेसी प्रबंधित करें')} <span aria-hidden="true">→</span></button>
        </article>)}</div>
      </>}
      <footer className="admin-footer">{pick('Access is limited to explicitly authorised pharmacies.','पहुँच केवल स्पष्ट रूप से अधिकृत फ़ार्मेसियों तक सीमित है।')} · Powered by Xalveriq</footer>
    </div>
  </main>;
}

function AccessForm({slug}:{slug:string}){
  const [message,setMessage]=useState('');
  return <details className="card"><summary>Manage access for {slug}</summary>
    <form className="stack" onSubmit={async e=>{
      e.preventDefault();setMessage('');
      const json=Object.fromEntries(new FormData(e.currentTarget));
      if(!window.confirm('Confirm '+json.action+' for '+json.email+' at '+slug+'?'))return;
      try{
        const r=await api<{token?:string}>('/api/admin/access',{method:'POST',json});
        setMessage(r.token?'Share privately with the verified recipient within one hour. '+location.origin+'/login#activate='+r.token:'Access updated.');
      }catch{setMessage('Check the email and current pharmacy. Only individual accounts can be managed here.');}
    }}>
      <p>Verify the recipient’s identity before issuing an invitation or recovery link.</p>
      <label>Action<select name="action"><option value="invite">Invite new owner</option><option value="recover">Reset access</option><option value="suspend">Suspend</option><option value="restore">Restore access</option></select></label>
      <label>Owner name for invitation<input name="name"/></label>
      <label>Account email<input name="email" type="email" required/></label>
      <button className="btn">Confirm action</button>
      <p role="status" style={{overflowWrap:'anywhere'}}>{message}</p>
    </form>
  </details>;
}
