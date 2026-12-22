import {chromium} from 'playwright';
import {expect} from '@playwright/test';
import fs from 'node:fs';
import * as XLSX from 'xlsx';
import assert from 'node:assert/strict';
const remote=process.argv.includes('--preview');
const mode=remote?'preview':'local';
const load=name=>JSON.parse(fs.readFileSync('.data/'+name+'.json','utf8'));
const origin=n=>remote?new URL(load('links')[n]).origin:'http://127.0.0.1:8792';
const b=await chromium.launch({channel:'msedge'});
const owner=await b.newPage({viewport:{width:1380,height:920}});
const shop=await b.newPage({viewport:{width:390,height:844}});
const P=origin('portal'),S=origin('demo'),A='/api/owner/',pub='/api/public/pharmacy/sharma-medical-store-demo';
const tag=String(Date.now()).slice(-7), name='Fixture '+tag;
const screenshot=async (p,label)=>p.screenshot({fullPage:true,path:'.data/'+mode+'-'+label+'.png'});
const goto=async (p,path)=>p.goto((p===owner?P:S)+path,{waitUntil:'domcontentloaded',timeout:60000});
const login=async (page,n,role)=>{
 if(remote){
   const state=load(n);
   await page.context().addCookies(state.cookies.filter(c=>!c.name.includes('xps_session')));
 }
 if(!role)return;
 await goto(page,'/login');
 await page.locator('#email').fill(load('qa')[role].email);
 await page.locator('#password').fill(load('qa')[role].password);
 const wait=page.waitForResponse(r=>r.url().endsWith('/api/auth/login'));
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
 const resp=await wait; console.log('login',resp.status());assert.equal(resp.status(),200);
 await page.waitForURL('**/dashboard');
};
let csrf;
const request=async (path,method='GET',data,code=200,multipart)=>{
 const r=await owner.request.fetch(P+A+path,{method,data,multipart,headers:{Origin:P,'x-csrf-token':csrf},timeout:60000});
 let json=await r.json().catch(()=>({}));
 if(r.status()!==code)throw Error([path.split('/')[0],r.status(),json.error?.code].join(' '));
 return json;
};
const read=async path=> (await shop.request.get(S+pub+path)).json();
const publish=async(ui=false)=>{
 if(ui){
   await goto(owner,'/dashboard/history');
   await owner.getByRole('button',{name:'Publish to public website'}).click();
   await owner.getByRole('button',{name:'Confirm',exact:true}).click();
   await expect(owner.getByText(/Published version \d+/)).toBeVisible({timeout:25000});
 }else{
 const d=await request('draft');
 await request('publications','POST',{expectedRevision:d.draftRevision,expectedPublicationId:d.currentPublicationId,confirm:true},201);
 }
};
try{
 await Promise.all([login(owner,'portal','owner'),login(shop,'demo')]);
 csrf=(await (await owner.request.get(P+'/api/auth/session')).json()).csrfToken;
 assert(csrf);
 const create=await request('inventory','POST',{sku:'LAB'+tag,name,quantity:40,composition:'Example '+tag,manufacturer:'Fictional Works',generic_name:'Generic '+tag,category:'Sample',purchase_paise:1321,internal_notes:'Private '+tag},201);
 const item=create.item;
 assert.equal((await read('/inventory?q='+tag)).total,0);
 await publish(true);
 await goto(shop,'/medicines?q='+tag);
 const row=shop.locator('tr').filter({hasText:name}).first();
 await expect(row).toContainText('Available',{timeout:20000});
 console.log('PASS 2 draft hidden, new medicine found');
 const source=(await request('draft')).currentPublicationId;
 await goto(owner,'/dashboard/inventory');
 await owner.locator('#inv-q').fill(tag);
 await owner.locator('#inv-q').press('Enter');
 await owner.locator('tr').filter({hasText:name}).first().getByRole('button',{name:/Edit/}).first().click();
 await owner.locator('#it-qty').fill('0');
 await owner.locator('#it-comp').fill('Updated sample '+tag);
 await owner.locator('#it-mfr').fill('New sample maker');
 await owner.getByRole('button',{name:'Save & review'}).click();
 await owner.waitForURL('**/dashboard/history');
 await owner.getByRole('button',{name:'Publish to public website'}).click();
 await owner.getByRole('button',{name:'Confirm',exact:true}).click();
 await expect(owner.getByText(/Published version \d+/)).toBeVisible({timeout:25000});
 const start=Date.now();
 await expect(row).toContainText('Out of stock',{timeout:30000});
 await expect(row).toContainText('Updated sample');
 await expect(row).toContainText('New sample maker');
 console.log('PASS 1,3 stock and ingredients on active page in',Date.now()-start,'ms');
 if(remote)assert.equal(await shop.locator('footer a[href$="/login"]').first().getAttribute('href'),P+'/login');
 await screenshot(shop,'stock');
 const result=await read('/inventory?q='+tag);
 for(const k of ['internal_notes','purchase_paise','quantity'])assert(!(k in result.items[0]));
 await request('inventory/'+item.id,'PATCH',{updated_at:item.updated_at,quantity:10},409);
 console.log('PASS concurrent edit and public privacy');
 await goto(owner,'/dashboard/pharmacist');
 const file=owner.locator('input[type=file]').first();
 const photo=owner.waitForResponse(r=>r.url().endsWith('/photo')&&r.request().method()==='POST');
 await file.setInputFiles('demo-data/sample-logo.png');
 const upload=await photo;assert.equal(upload.status(),201);
 const photoId=(await upload.json()).id;
 assert.equal((await shop.request.get(S+pub+'/media/'+photoId)).status(),404);
 await request('profile','PATCH',{phone:'+91 00000 10000',hours:[{days:'QA weekdays',open:'08:00',close:'18:30'}]});
 await publish();
 await goto(shop,'/licence');
 const img=shop.locator('img.avatar').first();
 await img.scrollIntoViewIfNeeded();
 await expect(img).toHaveAttribute('src',new RegExp(photoId));
 await expect.poll(()=>img.evaluate(el=>el.naturalWidth),{timeout:18000}).toBeGreaterThan(0);
 await screenshot(shop,'photo');
 console.log('PASS 4 private upload then published photo decoded');
 await goto(shop,'/contact');
 await expect(shop.locator('body')).toContainText('QA weekdays',{timeout:15000});
 await expect(shop.locator('body')).toContainText('+91 00000 10000');
 console.log('PASS 5 hours and contact');
 async function excel(bad){
 const book=XLSX.utils.book_new();
 const lines=[['SKU','Medicine Name','Quantity'],['UPLOAD'+tag,'File '+tag,22],['WRONG'+tag,'File row '+tag,bad?-1:6]];
 XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(lines),'Stock');
 return request('import/preview','POST',undefined,200,{file:{name:'qa.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:XLSX.write(book,{type:'buffer',bookType:'xlsx'})}});
 }
 const bad=await excel(true);
 assert.equal(bad.counts.invalidRows,1);
 await request('import/'+bad.importId+'/confirm','POST',{mode:'merge'},400);
 const good=await excel(false);
 assert.equal(good.counts.valid,2);
 await request('import/'+good.importId+'/confirm','POST',{mode:'merge'});
 await request('import/'+good.importId+'/confirm','POST',{mode:'merge'},409);
 await publish();
 assert.equal((await read('/inventory?q=UPLOAD'+tag)).total,0);
 assert.equal((await read('/inventory?q=File%20'+tag)).total,2);
 console.log('PASS 6 bad workbook blocked, corrected workbook published, repeat rejected');
 await request('publications/'+source+'/restore','POST',{expectedPublicationId:(await request('draft')).currentPublicationId,confirm:true},201);
 await goto(shop,'/medicines?q='+tag);
 await expect(row).toContainText('Available',{timeout:18000});
 assert.equal((await shop.request.get(S+pub+'/media/'+photoId)).status(),404);
 console.log('PASS 10 rollback stock and photo');
 await goto(owner,'/dashboard/history');
 await owner.getByRole('button',{name:'Publish to public website'}).waitFor();
 await screenshot(owner,'owner');
}catch(e){
 console.log('FAILED',e.name,e.message.split('\n').slice(0,4).join(' ').replace(/https?:\S+/g,'url').slice(0,235),e.stack.split('\n').filter(l=>l.includes('live-check')).at(-1));
 await screenshot(owner,'failure').catch(()=>{});process.exitCode=1;
}finally{await b.close()}

