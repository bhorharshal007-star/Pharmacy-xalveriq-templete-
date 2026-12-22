import {setup} from '../tests/helpers.ts';
import {hashPassword,newId,randomToken} from '../worker/lib/crypto.ts';
import {mkdirSync,existsSync,writeFileSync} from 'node:fs';
mkdirSync('.data',{recursive:true});if(existsSync('.data/qa.json'))throw Error('QA identities already exist. Use an empty test workspace.');
const t=await setup();
const {db,raw}=t;
const account:Record<string,object>={};
const users=await db.all<{id:string;role:string;slug:string;platform_admin:number}>('SELECT u.id,m.role,p.slug,u.platform_admin FROM users u JOIN memberships m ON m.user_id=u.id JOIN pharmacies p ON p.id=m.pharmacy_id');
for(const row of users){
 const key=row.platform_admin?'admin':row.slug==='isolation-fixture-store'?'second':row.role;
 if(account[key])continue;
 const password=randomToken(),email=newId()+'@example.invalid';
 account[key]={password,email};
 await db.run('UPDATE users SET email=?,password_hash=?,is_demo=0 WHERE id=?',[email,await hashPassword(password),row.id]);
}
const parts:string[]=[];
for(const table of ['pharmacies','users','memberships','profiles','pharmacists','licences','store_policy','reminder_settings','inventory_items','inventory_publications','published_inventory_items','site_versions','disclosure_drafts','disclosure_snapshots','disclosure_items','activity_logs']){
 const cols=raw.prepare('PRAGMA table_info('+table+')').all().map(c=>c.name);
 const rows=raw.prepare('SELECT '+cols.map(c=>'quote('+c+') AS '+c).join(',')+' FROM '+table).all();
 for(let i=0;i<rows.length;i+=65)parts.push('INSERT INTO '+table+'('+cols.join(',')+') VALUES '+rows.slice(i,i+65).map(r=>'('+cols.map(c=>r[String(c)]).join(',')+')').join(',')+';');
}
writeFileSync('.data/qa.json',JSON.stringify(account));
writeFileSync('.data/qa.sql',parts.join('\n'));
console.log(parts.length,Object.keys(account));

