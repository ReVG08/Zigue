import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {once} from 'node:events';
import {createApp} from '../server.js';
import {makePNG} from './helpers.js';
const assets=resolve('public/brand');
const root=resolve('.artifacts/brand-tests');mkdirSync(root,{recursive:true});
const dimensions=file=>{const bytes=readFileSync(join(assets,file));assert.equal(bytes.subarray(1,4).toString(),'PNG');return [bytes.readUInt32BE(16),bytes.readUInt32BE(20)];};
test('kit contém vetores locais sem código ativo, transparências e ícones no tamanho declarado',()=>{
  for(const file of readdirSync(assets).filter(file=>file.endsWith('.svg'))){const text=readFileSync(join(assets,file),'utf8');assert(!/<(?:script|foreignObject|image|text)\b/i.test(text));assert(!/\b(?:href|onload|onclick)=/i.test(text));assert(text.includes('viewBox='));}
  for(const variant of ['light','dark','mono','mono-reverse']){assert.deepEqual(dimensions('symbol-'+variant+'.png'),[512,512]);assert.deepEqual(dimensions('lockup-'+variant+'.png'),[1040,400]);}
  for(const size of [16,32])assert.deepEqual(dimensions('favicon-'+size+'.png'),[size,size]);
  for(const size of [192,512])assert.deepEqual(dimensions('app-icon-'+size+'.png'),[size,size]);
  for(const variant of ['light','dark','mono','mono-reverse']){const svg=readFileSync(join(assets,'lockup-'+variant+'.svg'),'utf8');assert.match(svg,/<title id="title">Zigue<\/title>/);assert.deepEqual([...svg.matchAll(/data-letter="([a-z])"/g)].map(m=>m[1]),['z','i','g','u','e']);assert.match(svg,/viewBox="-2 -2 208 80"/);assert(!svg.includes('M0 0H40V9L12 43'));}
  const ico=readFileSync(join(assets,'favicon.ico'));assert.equal(ico.readUInt16LE(2),1);assert.equal(ico.readUInt16LE(4),2);
  assert.equal(readFileSync('public/logo.svg','utf8'),readFileSync(join(assets,'symbol-light.svg'),'utf8'));
});
test('assets públicos são limitados e manifest acompanha identidade da instância sem expor dados',async()=>{
  const dataDir=mkdtempSync(join(root,'instance-'));const app=createApp({dataDir,provider:'mock'});app.server.listen(0,'127.0.0.1');await once(app.server,'listening');const base='http://127.0.0.1:'+app.server.address().port;
  const api=async(path,method='GET',body,cookie)=>fetch(base+path,{method,headers:{...(body?{'Content-Type':'application/json','X-Zigue':'1'}:{}),...(cookie?{Cookie:cookie}:{})},body:body?JSON.stringify(body):undefined});
  try{
    for(const [path,mime]of [['/brand/lockup-light.svg','image/svg+xml'],['/brand/favicon-16.png','image/png'],['/brand/favicon.ico','image/vnd.microsoft.icon']]){const r=await api(path);assert.equal(r.status,200);assert.equal(r.headers.get('content-type'),mime);assert.equal(r.headers.get('x-content-type-options'),'nosniff');}
    for(const path of ['/brand/palette.json','/brand/.env','/brand/private/logo.png','/brand/%2e%2e%2fserver.js','/data/state.sqlite','/api/media/ficticio']){const r=await api(path);assert([401,404].includes(r.status),path);}
    let r=await api('/manifest.webmanifest');assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/^application\/manifest\+json/);assert.equal(r.headers.get('cache-control'),'no-store');let m=await r.json();assert.equal(m.name,'Zigue');assert(m.icons.some(i=>i.sizes==='512x512'&&i.purpose.includes('maskable')));assert(!JSON.stringify(m).includes('sqlite'));
    r=await api('/manifest.webmanifest','HEAD');assert.equal(r.status,200);assert.equal(await r.text(),'');
    r=await api('/api/setup','POST',{username:'marca-ficticia',password:'Senha ficticia brand 2026!'});assert.equal(r.status,201);const cookie=r.headers.get('set-cookie').split(';')[0];
    r=await api('/api/appearance','PATCH',{name:'Marca fictícia própria',theme:'classic',font:'georgia',palette:{blue:'#243d52'}},cookie);assert.equal(r.status,200);
    r=await api('/api/appearance/logo','POST',{name:'marca-ficticia.png',mime:'image/png',data:makePNG({width:512,height:512}).toString('base64')},cookie);assert.equal(r.status,201);const config=await r.json();
    m=await(await api('/manifest.webmanifest')).json();assert.equal(m.name,'Marca fictícia própria');assert.equal(m.theme_color,'#243d52');assert.equal(m.icons.length,1);assert.equal(m.icons[0].src,config.logoUrl);assert.equal(m.icons[0].purpose,'any');assert(!JSON.stringify(m).includes('/brand/app-icon'));
    await api('/api/appearance/reset','POST',{},cookie);m=await(await api('/manifest.webmanifest')).json();assert.equal(m.name,'Zigue');assert(m.icons.every(i=>i.src.startsWith('/brand/')));
  }finally{await app.close();rmSync(dataDir,{recursive:true,force:true});}
});
