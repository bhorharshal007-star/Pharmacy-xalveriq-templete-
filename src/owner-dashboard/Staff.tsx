import { useState, type FormEvent } from 'react';
import { useI18n } from '../i18n/i18n.tsx';
import { api, errorText } from '../lib/api.ts';
import { LoadState, Message, PageTitle, useLoad } from './ui.tsx';

type Permission = 'inventory_edit' | 'import' | 'profile_edit';
type Member = {id:string;email:string;displayName:string;permissions:Permission[]};
const permissions: {key:Permission;en:string;hi:string}[] = [
  {key:'inventory_edit',en:'Edit medicines and stock',hi:'दवाएँ और स्टॉक संपादित करें'},
  {key:'import',en:'Import Excel and CSV files',hi:'Excel और CSV आयात करें'},
  {key:'profile_edit',en:'Edit website details',hi:'वेबसाइट विवरण संपादित करें'},
];

export default function StaffPage() {
  const {t,pick} = useI18n();
  const {data,error,loading,reload} = useLoad<{members:Member[]}>('/api/owner/staff');
  const [email,setEmail] = useState('');
  const [name,setName] = useState('');
  const [selected,setSelected] = useState<Permission[]>(['inventory_edit']);
  const [temporary,setTemporary] = useState<string|null>(null);
  const [message,setMessage] = useState<{kind:'ok'|'error';text:string}|null>(null);
  const [busy,setBusy] = useState(false);
  const create = async (event:FormEvent) => {
    event.preventDefault(); setBusy(true); setMessage(null); setTemporary(null);
    try {
      const result = await api<{temporaryPassword:string}>('/api/owner/staff',{method:'POST',json:{email,displayName:name,permissions:selected}});
      setTemporary(result.temporaryPassword); setEmail(''); setName(''); await reload();
      setMessage({kind:'ok',text:pick('Staff account created. Share the temporary password securely and ask them to change it after signing in.','स्टाफ़ खाता बन गया। अस्थायी पासवर्ड सुरक्षित रूप से साझा करें और साइन इन के बाद इसे बदलने को कहें।')});
    } catch(e) {setMessage({kind:'error',text:errorText(e,t)});} finally {setBusy(false);}
  };
  return <>
    <PageTitle title={pick('Staff management','स्टाफ़ प्रबंधन')} />
    <p className="muted small">{pick('Each staff member has their own sign-in. Only the owner can publish changes and manage access.','हर कर्मचारी का अपना साइन इन है। केवल मालिक बदलाव प्रकाशित कर सकते हैं और पहुँच प्रबंधित कर सकते हैं।')}</p>
    <LoadState loading={loading&&!data} error={error} onRetry={reload}/>
    {message&&<Message kind={message.kind}>{message.text}</Message>}
    {temporary&&<div className="notice" role="status"><strong>{pick('Temporary password (shown once):','अस्थायी पासवर्ड (केवल एक बार दिखाया गया):')}</strong> <code>{temporary}</code></div>}
    <div className="grid-2">
      <form className="card stack" onSubmit={create}>
        <h2>{pick('Add staff member','कर्मचारी जोड़ें')}</h2>
        <div className="field"><label htmlFor="staff-name">{pick('Full name','पूरा नाम')}</label><input id="staff-name" type="text" required minLength={2} maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></div>
        <div className="field"><label htmlFor="staff-email">{t('login.email')}</label><input id="staff-email" type="email" required maxLength={200} autoComplete="off" value={email} onChange={e=>setEmail(e.target.value)}/></div>
        <fieldset className="staff-permissions"><legend>{pick('Permissions','अनुमतियाँ')}</legend>{permissions.map(p=><label key={p.key} className="checkbox"><input type="checkbox" checked={selected.includes(p.key)} onChange={e=>setSelected(v=>e.target.checked?[...v,p.key]:v.filter(x=>x!==p.key))}/>{pick(p.en,p.hi)}</label>)}</fieldset>
        <button className="btn btn-primary" disabled={busy}>{busy?t('common.saving'):pick('Create staff account','स्टाफ़ खाता बनाएँ')}</button>
      </form>
      <div className="card stack">
        <h2>{pick('Current staff','वर्तमान स्टाफ़')}</h2>
        {data?.members.length===0&&<p className="muted">{pick('No staff members yet.','अभी कोई कर्मचारी नहीं है।')}</p>}
        {data?.members.map(m=><StaffRow key={m.id} member={m} reload={reload}/>)}
      </div>
    </div>
  </>;
}

function StaffRow({member,reload}:{member:Member;reload:()=>Promise<void>}) {
  const {t,pick}=useI18n();
  const [selected,setSelected]=useState<Permission[]>(member.permissions);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState<string|null>(null);
  const update=async()=>{setBusy(true);setMessage(null);try{await api(`/api/owner/staff/${member.id}`,{method:'PATCH',json:{permissions:selected}});await reload();setMessage(t('common.saved'));}catch(e){setMessage(errorText(e,t));}finally{setBusy(false);}};
  const remove=async()=>{if(!window.confirm(pick('Remove this staff member and end their sessions?','इस कर्मचारी को हटाकर उसके सत्र समाप्त करें?')))return;setBusy(true);setMessage(null);try{await api(`/api/owner/staff/${member.id}`,{method:'DELETE'});await reload();}catch(e){setMessage(errorText(e,t));setBusy(false);}};
  return <div className="notice stack staff-member"><strong>{member.displayName}</strong><span className="small muted">{member.email}</span>
    {permissions.map(p=><label key={p.key} className="checkbox"><input type="checkbox" checked={selected.includes(p.key)} onChange={e=>setSelected(v=>e.target.checked?[...v,p.key]:v.filter(x=>x!==p.key))}/>{pick(p.en,p.hi)}</label>)}
    {message&&<p role="status">{message}</p>}
    <div className="row"><button className="btn btn-small" disabled={busy} onClick={update}>{pick('Save access','पहुँच सहेजें')}</button><button className="btn btn-small btn-danger" disabled={busy} onClick={remove}>{pick('Remove','हटाएँ')}</button></div>
  </div>;
}
