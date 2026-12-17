import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,mkdirSync,rmSync,readdirSync } from 'node:fs';
import { resolve,join } from 'node:path';
import { once } from 'node:events';
import { createServer,request as nodeRequest } from 'node:http';
import { createHmac } from 'node:crypto';
import { createApp } from '../server.js';
import { makePNG } from './helpers.js';
import { validateMedia,createMediaStore,MAX_MEDIA } from '../src/media.js';
import { createWahaProvider } from '../src/providers.js';
const root=resolve('.artifacts/http-tests');mkdirSync(root,{recursive:true});
const password='Senha ficticia Zigue 2026!';
async function boot(options={}){const app=createApp(options);app.server.listen(0,'127.0.0.1');await once(app.server,'listening');return {...app,base:'http://127.0.0.1:'+app.server.address().port};}
async function request(app,path,{method='GET',body,cookie,headers={}}={}){const response=await fetch(app.base+path,{method,headers:{...(body!==undefined?{'Content-Type':'application/json','X-Zigue':'1'}:{}),...(cookie?{Cookie:cookie}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});const bytes=Buffer.from(await response.arrayBuffer());let value;try{value=JSON.parse(bytes.toString());}catch{value=bytes;}return {response,value,cookie:response.headers.get('set-cookie')?.split(';')[0]};}
async function login(app){const result=await request(app,'/api/setup',{method:'POST',body:{password}});assert.equal(result.response.status,201);return result.cookie;}

test('HTTP autenticação, CSRF, arquivos privados e limites de upload',async()=>{
  const dataDir=mkdtempSync(join(root,'auth-'));const app=await boot({dataDir});
  try{
    assert.equal((await request(app,'/health')).response.status,200);
    assert.equal((await request(app,'/api/state')).response.status,401);
    assert.equal((await request(app,'/api/setup',{method:'POST',body:{password:'curta'}})).response.status,400);
    const cookie=await login(app);assert.match(cookie,/^zigue=/);
    const session=await request(app,'/api/session',{cookie});assert.equal(session.value.authenticated,true);assert.equal(session.value.setupRequired,false);assert.equal(session.value.outboundEnabled,false);
    assert.equal((await request(app,'/api/setup',{method:'POST',body:{password}})).response.status,409);
    const invalidUtf8=await fetch(app.base+'/api/flows/import/preview',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json','X-Zigue':'1'},body:Buffer.concat([Buffer.from('{\"document\":\"'),Buffer.from([255]),Buffer.from('\"}')])});assert.equal(invalidUtf8.status,400);
    assert.equal((await request(app,'/api/settings',{method:'PATCH',cookie,body:{ordersEnabled:false},headers:{Origin:'https://externo.invalid'}})).response.status,403);
    assert.equal((await request(app,'/api/settings',{method:'PATCH',cookie,body:{ordersEnabled:false},headers:{'X-Zigue':''}})).response.status,403);
    const png=makePNG();const upload=await request(app,'/api/uploads',{method:'POST',cookie,body:{name:'imagem fictícia.png',mime:'image/png',data:png.toString('base64')}});
    assert.equal(upload.response.status,201);const media=upload.value;
    assert.equal((await request(app,media.url)).response.status,401);
    const image=await request(app,media.url,{cookie});assert.equal(image.response.status,200);assert.deepEqual(image.value,png);assert.match(image.response.headers.get('content-disposition'),/^inline/);
    const download=await request(app,media.url+'?download=1',{cookie});assert.match(download.response.headers.get('content-disposition'),/^attachment/);
    for(const [mime,buffer]of [['image/png',Buffer.from('fake')],['image/jpeg',Buffer.from([255,216,255,0,255,217])],['image/svg+xml',Buffer.from('<svg/>')]]){assert.equal((await request(app,'/api/uploads',{method:'POST',cookie,body:{name:'falso',mime,data:buffer.toString('base64')}})).response.status,400);}
    const large=makePNG({padding:MAX_MEDIA-200});assert(large.length<MAX_MEDIA);assert.equal((await request(app,'/api/uploads',{method:'POST',cookie,body:{name:'limite.png',mime:'image/png',data:large.toString('base64')}})).response.status,201);
    assert.equal((await request(app,'/api/uploads',{method:'POST',cookie,body:{name:'grande.png',mime:'image/png',data:Buffer.alloc(MAX_MEDIA+1).toString('base64')}})).response.status,400);
    assert.equal((await request(app,'/api/login',{method:'POST',body:{password:'incorreta'}})).response.status,401);
    await request(app,'/api/logout',{method:'POST',body:{},cookie});assert.equal((await request(app,'/api/state',{cookie})).response.status,401);
    assert.equal((await request(app,'/.env')).response.status,404);assert.equal((await request(app,'/src/engine.js')).response.status,404);
  }finally{await app.close();rmSync(dataDir,{recursive:true,force:true});}
});

test('mídia: PNG estrutural, dimensões e chave idempotente persistente',()=>{
  const dataDir=mkdtempSync(join(root,'media-'));let store;
  try{
    const image=makePNG();validateMedia(image,'image/png');const corrupt=Buffer.from(image);corrupt[corrupt.length-5]^=1;assert.throws(()=>validateMedia(corrupt,'image/png'));
    assert.throws(()=>validateMedia(Buffer.from([255,216,255,0,255,217]),'image/jpeg'));
    store=createMediaStore(dataDir);const a=store.save(image,'ficticio.png','image/png','event:1');store.close();store=createMediaStore(dataDir);const b=store.save(image,'renomeado.png','image/png','event:1');assert.equal(a.id,b.id);assert.equal(readdirSync(join(dataDir,'media')).length,1);
  }finally{store?.close();rmSync(dataDir,{recursive:true,force:true});}
});

test('WAHA HMAC bruto, SSRF e envio real bloqueado',async()=>{
  const secret='ficticio-para-teste-local-'.repeat(3);let called=0;const p=createWahaProvider({baseUrl:'http://waha:3000',apiKey:'chave-ficticia',secret,fetchImpl:async()=>{called++;throw Error('não deve chamar');}});const raw=Buffer.from('{"event":"message"}');const headers={'x-webhook-hmac-algorithm':'sha512','x-webhook-hmac':createHmac('sha512',secret).update(raw).digest('hex')};
  assert.equal(p.verifyWebhook(raw,headers),true);assert.equal(p.verifyWebhook(Buffer.from('{ "event":"message"}'),headers),false);assert.equal(p.verifyWebhook(raw,{...headers,'x-webhook-hmac-algorithm':'sha256'}),false);
  for(const url of ['http://externo.invalid/api/files/x','http://waha:3000/api/other','http://user@waha:3000/api/files/x','http://waha:3000/api/files/%2e%2e/admin'])await assert.rejects(()=>p.downloadMedia({url}));assert.equal(called,0);await assert.rejects(()=>p.sendText({}),/desativado/);
  const base={event:'message',session:'default',payload:{id:'ficticio',from:'5500000000001@c.us',fromMe:false,body:'Legenda mantida',hasMedia:true,media:null}};assert.equal(p.normalizeInbound(base).mediaUnavailable,true);assert.equal(p.normalizeInbound({...base,payload:{...base.payload,fromMe:true}}),null);assert.equal(p.normalizeInbound({...base,event:'message.any'}),null);
});

test('webhook: foto com legenda, concorrência e reentrega após restart criam um único anexo',async()=>{
  const dataDir=mkdtempSync(join(root,'webhook-'));const secret='segredo-ficticio-local-'.repeat(3);let downloads=0;const png=makePNG();const gateway=createServer((req,res)=>{if(req.headers['x-api-key']!=='chave-ficticia'){res.writeHead(401);return res.end();}if(req.url==='/api/sendText'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({id:'synthetic-outbound'}));}if(!req.url.startsWith('/api/files/')){res.writeHead(404);return res.end();}downloads++;res.writeHead(200,{'Content-Type':'image/png','Content-Length':png.length});res.end(png);});gateway.listen(0,'127.0.0.1');await once(gateway,'listening');const wahaUrl='http://127.0.0.1:'+gateway.address().port;const opts={dataDir,provider:'waha',wahaUrl,wahaApiKey:'chave-ficticia',webhookSecret:secret};let app=await boot(opts);let seq=0;
  const envelope=(body,extra={})=>({event:'message',session:'default',payload:{id:'msg-'+(++seq),from:'5500000000001@c.us',fromMe:false,body,timestamp:1,...extra}});
  const webhook=async event=>{const raw=JSON.stringify(event);const response=await fetch(app.base+'/api/webhooks/waha',{method:'POST',body:raw,headers:{'Content-Type':'application/json','X-Webhook-Hmac-Algorithm':'sha512','X-Webhook-Hmac':createHmac('sha512',secret).update(raw).digest('hex')}});return {status:response.status,body:await response.json()};};
  try{
    const cookie=await login(app);await webhook(envelope('oi'));await webhook(envelope('2'));await webhook(envelope('1'));
    const missing=await webhook(envelope('Legenda sem arquivo',{hasMedia:true,media:null}));assert.equal(missing.status,200);
    let state=(await request(app,'/api/state',{cookie})).value;assert.equal(state.orders.length,1);assert.notEqual(state.orders[0].status,'ready');assert(state.conversations[0].messages.some(m=>m.text.includes('Legenda sem arquivo')));assert(state.conversations[0].messages.some(m=>m.text==='Legenda sem arquivo'&&m.mediaUnavailable===true));
    const photo=envelope('Legenda da foto fictícia',{hasMedia:true,media:{url:wahaUrl+'/api/files/photo.png',mimetype:'image/png',filename:'pet-ficticio.png'}});
    const concurrent=await Promise.all([webhook(photo),webhook(photo)]);assert(concurrent.every(x=>x.status===200));assert.equal(concurrent.filter(x=>x.body.duplicate).length,1);
    state=(await request(app,'/api/state',{cookie})).value;assert.equal(state.orders.length,1);assert.equal(state.conversations[0].messages.filter(m=>m.media).length,1);assert(state.conversations[0].messages.some(m=>m.media&&m.text.includes('Legenda da foto fictícia')));
    await app.close();app=await boot(opts);const repeat=await webhook(photo);assert.equal(repeat.body.duplicate,true);assert.equal(downloads,1);assert.equal(readdirSync(join(dataDir,'media')).length,1);
    const persisted=(await request(app,'/api/state',{cookie})).value;assert.equal(persisted.orders.length,1);assert.equal(persisted.conversations[0].messages.filter(m=>m.media).length,1);
    assert.equal((await request(app,'/api/webhooks/waha',{method:'POST',body:{}})).response.status,401);
    assert.equal((await request(app,'/api/orders/'+persisted.orders[0].id+'/finalize',{method:'POST',cookie,body:{text:'Somente fictício',idempotencyKey:'bloqueado'}})).response.status,400);
  }finally{await app.close();await new Promise(ok=>gateway.close(ok));rmSync(dataDir,{recursive:true,force:true});}
});

test('HTTP aparência: identidade pública segura, edição autenticada, logo e restauração por tema',async()=>{
  const dataDir=mkdtempSync(join(root,'appearance-'));const app=await boot({dataDir});
  try{
    const initial=await request(app,'/api/appearance');assert.equal(initial.response.status,200);assert.equal(initial.value.name,'Zigue');assert.equal(initial.value.theme,'glass');
    assert.equal((await request(app,'/api/appearance',{method:'PATCH',body:{name:'Sem acesso'}})).response.status,401);
    const cookie=await login(app);const changed=await request(app,'/api/appearance',{method:'PATCH',cookie,body:{name:'Instância fictícia',theme:'classic',font:'arial'}});assert.equal(changed.response.status,200);assert.equal(changed.value.name,'Instância fictícia');
    for(const body of [{font:'url(https://externo.invalid)'},{palette:{blue:'red;display:none'}},{name:'<script>falso</script>'},{theme:'tema-inexistente'}])assert.equal((await request(app,'/api/appearance',{method:'PATCH',cookie,body})).response.status,400);
    const logo=await request(app,'/api/appearance/logo',{method:'POST',cookie,body:{name:'logo-ficticio.png',mime:'image/png',data:makePNG().toString('base64')}});assert.equal(logo.response.status,201);const file=await request(app,logo.value.logoUrl);assert.equal(file.response.status,200);assert.equal(file.response.headers.get('content-type'),'image/png');
    assert.equal((await request(app,'/api/appearance/logo',{method:'POST',cookie,body:{name:'falso.svg',mime:'image/svg+xml',data:Buffer.from('<svg/>').toString('base64')}})).response.status,400);
    const reset=await request(app,'/api/appearance/reset',{method:'POST',cookie,body:{}});assert.equal(reset.value.name,'Zigue');assert.equal(reset.value.theme,'classic');assert.equal(reset.value.logoUrl,'/logo.svg');assert.equal((await request(app,logo.value.logoUrl)).response.status,404);
  }finally{await app.close();rmSync(dataDir,{recursive:true,force:true});}
});

test('HTTP contas individuais: troca obrigatória, acesso completo, auditoria e revogação',async()=>{
  const dataDir=mkdtempSync(join(root,'users-'));const app=await boot({dataDir});
  try{
    const adminCookie=await login(app);let r=await request(app,'/api/users',{cookie:adminCookie});const adminUser=r.value.users[0];assert.equal(r.value.users.length,1);
    r=await request(app,'/api/users',{method:'POST',cookie:adminCookie,body:{username:'colega-ficticio',name:'Pessoa fictícia',password:'Temporaria ficticia 2026!'}});assert.equal(r.response.status,201);const colleague=r.value.user;assert.equal(colleague.mustChangePassword,true);assert(!JSON.stringify(r.value).includes('Temporaria ficticia'));assert(!JSON.stringify(r.value).includes('salt'));
    r=await request(app,'/api/login',{method:'POST',body:{username:'colega-ficticio',password:'Temporaria ficticia 2026!'}});assert.equal(r.response.status,200);let cookie=r.cookie;
    assert.equal((await request(app,'/api/state',{cookie})).response.status,403);
    r=await request(app,'/api/account/password',{method:'POST',cookie,body:{currentPassword:'Temporaria ficticia 2026!',newPassword:'Nova senha ficticia 2026!'}});assert.equal(r.response.status,200);assert.equal(r.value.user.mustChangePassword,false);cookie=r.cookie;
    assert.equal((await request(app,'/api/state',{cookie})).response.status,200);assert.equal((await request(app,'/api/users',{cookie})).response.status,200);assert.equal((await request(app,'/api/appearance',{method:'PATCH',cookie,body:{name:'Mudança pela segunda pessoa'}})).response.status,200);
    const state=(await request(app,'/api/state',{cookie})).value;const f=state.flows[0];assert.equal((await request(app,'/api/flows/'+f.id,{method:'PUT',cookie,body:f})).response.status,200);const edited=(await request(app,'/api/state',{cookie})).value;assert.equal(edited.flows[0].updatedBy.username,'colega-ficticio');assert(edited.auditEvents.some(a=>a.actor.username==='colega-ficticio'));
    r=await request(app,'/api/users/'+colleague.id+'/deactivate',{method:'POST',cookie:adminCookie,body:{}});assert.equal(r.response.status,200);assert.equal((await request(app,'/api/state',{cookie})).response.status,401);assert.equal((await request(app,'/api/login',{method:'POST',body:{username:'colega-ficticio',password:'Nova senha ficticia 2026!'}})).response.status,401);
    assert.equal((await request(app,'/api/users/'+adminUser.id+'/deactivate',{method:'POST',cookie:adminCookie,body:{}})).response.status,400);assert.equal((await request(app,'/api/state',{cookie:adminCookie})).response.status,200);
  }finally{await app.close();rmSync(dataDir,{recursive:true,force:true});}
});


test('revogação rejeita uma mutação cujo corpo só terminou após desativar a conta',async()=>{
  const dataDir=mkdtempSync(join(root,'revocation-'));const app=await boot({dataDir});
  try{
    const adminCookie=await login(app);let r=await request(app,'/api/users',{method:'POST',cookie:adminCookie,body:{username:'usuario-lento',name:'Usuário fictício lento',password:'Temporaria lenta ficticia!'}});const user=r.value.user;
    r=await request(app,'/api/login',{method:'POST',body:{username:'usuario-lento',password:'Temporaria lenta ficticia!'}});let cookie=r.cookie;
    r=await request(app,'/api/account/password',{method:'POST',cookie,body:{currentPassword:'Temporaria lenta ficticia!',newPassword:'Nova senha lenta ficticia!'}});cookie=r.cookie;
    let resolveResponse;const pending=new Promise(ok=>{resolveResponse=ok;});
    const held=nodeRequest(app.base+'/api/users',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json','X-Zigue':'1'}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolveResponse({status:res.statusCode,body:Buffer.concat(chunks).toString()}));});
    held.flushHeaders();held.write('{"username":');
    await new Promise(ok=>setImmediate(ok));
    await request(app,'/api/users/'+user.id+'/deactivate',{method:'POST',cookie:adminCookie,body:{}});
    held.end('"acesso-revogado-ficticio","name":"Não criar","password":"Senha ficticia proibida!"}');
    const result=await pending;assert.equal(result.status,401);const list=await request(app,'/api/users',{cookie:adminCookie});assert.equal(list.value.users.length,2);
  }finally{await app.close();rmSync(dataDir,{recursive:true,force:true});}
});


test('finalização HTTP mock aceita chave longa e não duplica envio nem auditoria',async()=>{
  const dataDir=mkdtempSync(join(root,'final-'));const app=await boot({dataDir});
  try{const cookie=await login(app);const flow={id:'pedido-http-ficticio',name:'Pedido HTTP fictício',draft:{start:'pedido',nodes:[{id:'pedido',label:'Criar pedido',type:'order',steps:[{id:'info',label:'Informação',prompt:'Informe o texto fictício',responseType:'message'}],next:'fim'},{id:'fim',type:'end',label:'Coleta pronta',prompt:'Pronto para atender.'}]}};
    await request(app,'/api/flows',{method:'POST',cookie,body:flow});await request(app,'/api/flows/'+flow.id+'/publish',{method:'POST',cookie,body:{}});
    for(const [eventId,text]of [['oi','oi'],['resposta','Informação fictícia']])await request(app,'/api/simulate',{method:'POST',cookie,body:{eventId,contactId:'ficticio-final',flowId:flow.id,text}});
    const order=(await request(app,'/api/state',{cookie})).value.orders[0];assert.equal(order.status,'ready');const body={text:'Entrega fictícia confirmada.',idempotencyKey:'i'.repeat(120)};
    for(let i=0;i<2;i++){const r=await request(app,'/api/orders/'+order.id+'/finalize',{method:'POST',cookie,body});assert.equal(r.response.status,200);assert.equal(r.value.orders[0].status,'done');}
    const state=(await request(app,'/api/state',{cookie})).value;assert.equal(state.conversations[0].messages.filter(m=>m.text===body.text).length,1);assert.equal(state.auditEvents.filter(e=>e.action.includes('finalizou o pedido')).length,1);
  }finally{await app.close();rmSync(dataDir,{recursive:true,force:true});}
});
