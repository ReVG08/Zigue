import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {createAccountsStore} from '../src/accounts.js';
import {createApp} from '../server.js';
import {SUPPORTED_LOCALES,normalizeLocale,requestLocale,translate,formatLocalizedDate,formatLocalizedNumber,businessWallTimeToISOString,formatBusinessDateInput} from '../src/i18n.js';
const root=resolve('.artifacts/i18n-runtime-tests');mkdirSync(root,{recursive:true});
const password='Fictitious local password 2026!';
const hash=value=>createHash('sha256').update(value).digest('hex');
function fixture(){const dir=mkdtempSync(join(root,'accounts-'));return {dir,store:createAccountsStore(dir),done(){this.store.close();rmSync(dir,{recursive:true,force:true});}};}

test('locale negotiation keeps pt-BR default and account preference takes precedence over device headers',()=>{
  assert.deepEqual(SUPPORTED_LOCALES,['pt-BR','en','es','ru','id']);assert.equal(normalizeLocale('xx'),'pt-BR');assert.equal(normalizeLocale('en-GB'),'en');assert.equal(normalizeLocale('id-ID'),'id');assert.equal(normalizeLocale('pt_BR'),'pt-BR');
  assert.equal(requestLocale({}),'pt-BR');assert.equal(requestLocale({'accept-language':'fr;q=1,ru-RU;q=.7,en;q=.5'}),'ru');assert.equal(requestLocale({'x-zigue-locale':'id','accept-language':'en'}),'id');assert.equal(requestLocale({'x-zigue-locale':'id'},{locale:'es'}),'es');assert.equal(requestLocale({'accept-language':'en;q=0,ru;q=.3'}),'ru');
});

test('explicit messages interpolate values with selected number formats and Russian plural categories',()=>{
  const catalogs={'pt-BR':{'{count} pedido':{one:'{count} pedido',other:'{count} pedidos'}},en:{'{count} pedido':{one:'{count} order',other:'{count} orders'}},ru:{'{count} pedido':{one:'{count} заказ',few:'{count} заказа',many:'{count} заказов',other:'{count} заказа'}}};
  assert.equal(translate('Use {{empresa.nome}} and {name}',{name:'000123'},'en',catalogs),'Use {{empresa.nome}} and 000123');
  assert.equal(translate('{count} pedido',{count:1},'ru',catalogs),'1 заказ');assert.equal(translate('{count} pedido',{count:2},'ru',catalogs),'2 заказа');assert.equal(translate('{count} pedido',{count:5},'ru',catalogs),'5 заказов');assert.equal(translate('{count} pedido',{count:21},'ru',catalogs),'21 заказ');
  assert.equal(translate('{count} pedido',{count:2},'pt-BR',catalogs),'2 pedidos');assert.equal(translate('{name}',{name:'Mensagem customizada em português'},'ru',catalogs),'Mensagem customizada em português');assert.equal(translate('Unknown {missing}',{},'en',catalogs),'Unknown —');assert.equal(formatLocalizedNumber(1234.5,'en'),'1,234.5');assert.equal(formatLocalizedNumber(1234.5,'id'),'1.234,5');
});

test('business date conversion is independent from language, browser or server timezone',()=>{
  const instant='2026-12-18T02:55:00.000Z',zone='America/Sao_Paulo';assert.equal(businessWallTimeToISOString('2026-12-17T23:55',zone),instant);assert.equal(formatBusinessDateInput(instant,zone),'2026-12-17T23:55');
  for(const locale of SUPPORTED_LOCALES){const formatted=formatLocalizedDate(instant,locale,{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});assert.match(formatted,/23[:.]55/);assert.equal(formatBusinessDateInput(instant,zone),'2026-12-17T23:55');}
  assert.equal(formatBusinessDateInput(instant,'Asia/Jakarta'),'2026-12-18T09:55');assert.throws(()=>businessWallTimeToISOString('2026-02-30T12:00',zone),/válidas/);assert.throws(()=>businessWallTimeToISOString('2026-03-08T02:30','America/New_York'),/não existe/);assert.throws(()=>businessWallTimeToISOString('2026-11-01T01:30','America/New_York'),/duas vezes/);assert.throws(()=>businessWallTimeToISOString('2026-12-17T23:55','Bad/Zone'),/Fuso/);
});

test('individual locale persists across reopen and cannot be changed for a deactivated user',()=>{
  const f=fixture();try{const a=f.store.setup({username:'alpha',name:'Nome livre',password,locale:'ru'}),b=f.store.createUser({username:'bravo',name:'Custom label',password,locale:'en'});f.store.createSession(a.id,hash('a'),Date.now()+60000);f.store.createSession(b.id,hash('b'),Date.now()+60000);assert.equal(f.store.session(hash('a')).locale,'ru');assert.equal(f.store.setLocale(b.id,'id').locale,'id');assert.equal(f.store.getPublicUser(a.id).locale,'ru');assert.throws(()=>f.store.setLocale(a.id,'fr'),/Idioma/);f.store.close();f.store=createAccountsStore(f.dir);assert.equal(f.store.login({username:'alpha',password}).locale,'ru');assert.equal(f.store.getPublicUser(b.id).locale,'id');assert.equal(f.store.getPublicUser(a.id).name,'Nome livre');f.store.deactivateUser(a.id,b.id);assert.equal(f.store.session(hash('b')),null);assert.throws(()=>f.store.setLocale(b.id,'es'),/não está ativa/);}finally{f.done();}
});

test('existing user rows, password and sessions migrate to pt-BR without replacing identity',()=>{
  const f=fixture();try{const user=f.store.setup({username:'legacy-person',name:'Nome preservado',password});f.store.createSession(user.id,hash('legacy-session'),Date.now()+60000);f.store.close();const db=new DatabaseSync(join(f.dir,'auth.sqlite'));db.exec('ALTER TABLE users DROP COLUMN locale');db.close();f.store=createAccountsStore(f.dir);assert.equal(f.store.login({username:'legacy-person',password}).id,user.id);assert.equal(f.store.session(hash('legacy-session')).locale,'pt-BR');assert.equal(f.store.getPublicUser(user.id).name,'Nome preservado');}finally{f.done();}
});

test('HTTP locale endpoint is private, individual, validated and rejects revoked sessions',async()=>{
  const dir=mkdtempSync(join(root,'http-')),app=createApp({dataDir:dir,provider:'mock'});app.server.listen(0,'127.0.0.1');await once(app.server,'listening');const base='http://127.0.0.1:'+app.server.address().port;
  const request=(path,{method='GET',body,cookie,locale='en'}={})=>fetch(base+path,{method,headers:{'X-Zigue':'1','X-Zigue-Locale':locale,...(body?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})},body:body?JSON.stringify(body):undefined});
  try{let response=await request('/api/account/locale',{method:'PATCH',body:{locale:'ru'}});assert.equal(response.status,401);response=await request('/api/setup',{method:'POST',body:{username:'alpha',name:'Nome livre',password,locale:'ru'}});assert.equal(response.status,201);const cookieA=response.headers.get('set-cookie').split(';')[0],userA=(await response.json()).user;assert.equal(userA.locale,'ru');assert.equal(response.headers.get('content-language'),'ru');response=await request('/api/account/locale',{method:'PATCH',body:{locale:'id'},cookie:cookieA});assert.equal(response.status,200);assert.equal((await response.json()).user.locale,'id');response=await request('/api/account/locale',{method:'PATCH',body:{locale:'<script>'},cookie:cookieA});assert.equal(response.status,400);response=await request('/api/users',{method:'POST',body:{username:'bravo',name:'Second person',password,locale:'es'},cookie:cookieA});assert.equal(response.status,201);const userB=(await response.json()).user;response=await request('/api/login',{method:'POST',body:{username:'bravo',password}});const cookieB=response.headers.get('set-cookie').split(';')[0];assert.equal((await response.json()).user.locale,'es');response=await request('/api/account/locale',{method:'PATCH',body:{locale:'en'},cookie:cookieB});assert.equal(response.status,200);assert.equal((await response.json()).user.mustChangePassword,true);response=await request('/api/session',{cookie:cookieA,locale:'es'});assert.equal((await response.json()).user.locale,'id');response=await request('/api/users/'+userB.id+'/deactivate',{method:'POST',body:{},cookie:cookieA});assert.equal(response.status,200);response=await request('/api/account/locale',{method:'PATCH',body:{locale:'ru'},cookie:cookieB});assert.equal(response.status,401);}finally{await app.close();rmSync(dir,{recursive:true,force:true});}
});

test('browser runtime keeps device/account locale, serializes saves and uses business time independently',async()=>{
  const saved=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),values=new Map([['zigue.device.locale','id']]);Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value))}});
  try{const ui=await import('../public/i18n.js?runtime-persistence-test');assert.equal(ui.getLocale(),'id');const writes=[];ui.initLocale({user:{id:'person-a',locale:'es'},api:async(path,method,body)=>{assert.equal(path,'/api/account/locale');assert.equal(method,'PATCH');writes.push(body.locale);await new Promise(resolve=>setTimeout(resolve,body.locale==='en'?10:0));return {user:{id:'person-a',locale:body.locale}};}});assert.equal(ui.getLocale(),'es');await Promise.all([ui.setLocale('en'),ui.setLocale('ru')]);assert.deepEqual(writes,['en','ru']);assert.equal(ui.getLocale(),'ru');assert.equal(values.get('zigue.device.locale'),'ru');ui.applyUserLocale({id:'person-b',locale:'pt-BR'});assert.equal(ui.getLocale(),'pt-BR');ui.applyUserLocale(null);await ui.setLocale('id');assert.equal(writes.length,2);assert.equal(ui.getLocale(),'id');ui.setBusinessTimezone('America/Sao_Paulo');assert.equal(ui.formatBusinessDateInput('2026-12-18T02:55:00Z',ui.getBusinessTimezone()),'2026-12-17T23:55');assert.match(ui.formatDate('2026-12-18T02:55:00Z',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}),/23[:.]55/);assert.equal(ui.formatNumber(1234.5),'1.234,5');assert.equal((ui.languageSelector().match(/<option /g)||[]).length,5);assert.match(ui.languageSelector({id:'unsafe"value'}),/unsafe&quot;value/);await assert.rejects(ui.setLocale('fr'),/./);}finally{if(saved)Object.defineProperty(globalThis,'localStorage',saved);else delete globalThis.localStorage;}
});

test('HTTP shutdown is idempotent and bounds a client that never finishes its request body',async()=>{
  const {connect}=await import('node:net');const dir=mkdtempSync(join(root,'shutdown-')),app=createApp({dataDir:dir,provider:'mock'});app.server.listen(0,'127.0.0.1');await once(app.server,'listening');const port=app.server.address().port,socket=connect({port,host:'127.0.0.1'});socket.on('error',()=>{});await once(socket,'connect');socket.write('POST /api/login HTTP/1.1\r\nHost: 127.0.0.1:'+port+'\r\nContent-Type: application/json\r\nContent-Length: 100\r\n\r\n{');await new Promise(resolve=>setTimeout(resolve,30));const started=Date.now();try{const first=app.close();assert.equal(app.close(),first);await first;assert(Date.now()-started<3000,'shutdown must not wait for the 15-second request timeout');await app.close();}finally{socket.destroy();rmSync(dir,{recursive:true,force:true});}
});
