import {build} from 'vite';
import {mkdirSync,writeFileSync} from 'node:fs';
const [target,backend,storefront]=process.argv.slice(2);
if(!['portal','demo'].includes(target)||!backend?.startsWith('https://')||new URL(backend).origin!==backend)throw Error('Use demo or portal and the Worker HTTPS origin');
if(target==='portal'&&(!storefront?.startsWith('https://')||new URL(storefront).origin!==storefront))throw Error('Portal requires the storefront HTTPS origin');
const dir='deploy/live-'+target;
process.env.VITE_PUBLIC_DEMO=target==='demo'?'1':'0';
process.env.VITE_STOREFRONT_ORIGIN=storefront||'';
await build({build:{outDir:dir}});
mkdirSync(dir,{recursive:true});
const api=target==='demo'?'/api/public':'/api';
writeFileSync(dir+'/vercel.json',JSON.stringify({
  framework:null,buildCommand:null,installCommand:null,outputDirectory:'.',
  headers:[{source:'/(.*)',headers:[
    {key:'X-Content-Type-Options',value:'nosniff'},
    {key:'Referrer-Policy',value:'no-referrer'},
    {key:'X-Frame-Options',value:'DENY'},
    {key:'X-Robots-Tag',value:'noindex'},
    {key:'Content-Security-Policy',value:"default-src 'self'; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"}]}],
  rewrites:[{source:api+'/:path*',destination:backend+api+'/:path*'},
    {source:'/basic/:path*',destination:backend+'/basic/:path*'},{source:'/(.*)',destination:'/index.html'}]
},null,2));
