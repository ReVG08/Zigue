import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createWahaProvider, mockProvider, providerCapabilities } from '../src/providers.js';
import { MAX_MEDIA } from '../src/media.js';
import { makePNG, makePDF } from './helpers.js';

// Shapes follow the pinned upstream's documented session, message and file DTOs.
// All identifiers, keys, captions and bytes are exclusively synthetic.
const secret='synthetic-webhook-hmac-'.repeat(3),apiKey='synthetic-private-gateway-key';
const baseUrl='http://waha:3000',webhookUrl='http://app:3210/api/webhooks/waha';
const chat='5500000000001@c.us';
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
const config={webhooks:[{url:webhookUrl,events:['message'],hmac:{key:secret}}]};
function provider(fetchImpl,extra={}){return createWahaProvider({baseUrl,apiKey,secret,fetchImpl,...extra});}
const inbound=extra=>({id:'evt-synthetic-1',event:'message',session:'default',payload:{id:'false_'+chat+'_SYNTHETIC',from:chat,fromMe:false,timestamp:1797472500,body:'Legenda fictícia',hasMedia:true,media:{url:baseUrl+'/api/files/photo.png',mimetype:'image/png',filename:'foto.png',error:null},...extra}});

test('WAHA HMAC checks the exact raw body and documented headers before normalization',()=>{
  const p=provider(()=>assert.fail('No request expected'));
  const raw=Buffer.from(JSON.stringify(inbound({}))),mac=createHmac('sha512',secret).update(raw).digest('hex');
  const headers={'x-webhook-hmac-algorithm':'sha512','x-webhook-hmac':mac};
  assert.equal(p.verifyWebhook(raw,headers),true);
  assert.equal(p.verifyWebhook(Buffer.from(raw.toString()+' '),headers),false);
  assert.equal(p.verifyWebhook(raw,{...headers,'x-webhook-hmac-algorithm':'sha256'}),false);
  for(const invalid of [null,[],mac.slice(1),'a'.repeat(128)+'junk'])assert.equal(p.verifyWebhook(raw,{...headers,'x-webhook-hmac':invalid}),false);
  assert.equal(provider(()=>{}, {secret:'too-short'}).verifyWebhook(raw,headers),false);
});

test('WAHA inbound preserves photo/document captions, event identity and missing-file state',()=>{
  const p=provider(()=>{}),image=p.normalizeInbound(inbound({}));
  assert.equal(image.eventId,'default:false_'+chat+'_SYNTHETIC');
  assert.equal(image.text,'Legenda fictícia');assert.equal(image.mediaLocator.mimetype,'image/png');assert.equal(image.mediaUnavailable,false);
  const document=p.normalizeInbound(inbound({media:{url:baseUrl+'/api/files/registration.pdf',mimetype:'application/pdf',filename:'cadastro.pdf'}}));
  assert.equal(document.mediaLocator.filename,'cadastro.pdf');assert.equal(document.text,'Legenda fictícia');
  for(const media of [null,{url:null,mimetype:'application/pdf',filename:'pendente.pdf'},{url:baseUrl+'/api/files/broken.pdf',error:'download failed'}]){
    const event=p.normalizeInbound(inbound({media}));assert.equal(event.mediaUnavailable,true);assert.equal(event.text,'Legenda fictícia');
  }
  const text=p.normalizeInbound(inbound({hasMedia:false,media:null,body:'00123456789'}));assert.equal(text.text,'00123456789');assert.equal(text.mediaLocator,null);
  assert.equal(p.normalizeInbound(inbound({fromMe:true})),null);
  assert.equal(p.normalizeInbound(inbound({from:'123@g.us'})),null);
  assert.equal(p.normalizeInbound({...inbound({}),event:'message.any'}),null);
  assert.equal(p.normalizeInbound({...inbound({}),session:'other'}),null);
  assert.throws(()=>p.normalizeInbound(inbound({id:''})),/identificador/);
});

test('WAHA private photo/PDF downloads use API authentication and validate original bytes',async()=>{
  const calls=[];const p=provider(async(url,options)=>{
    calls.push({url:String(url),options});const pdf=String(url).endsWith('.pdf');return new Response(pdf?makePDF():makePNG(),{headers:{'Content-Type':pdf?'application/pdf':'image/png'}});
  });
  for(const [suffix,mime]of[['photo.png','image/png'],['original.pdf','application/pdf']]){
    const original=await p.downloadMedia({url:baseUrl+'/api/files/'+suffix,mimetype:mime,filename:suffix});
    assert.equal(original.mime,mime);assert.equal(original.name,suffix);assert(original.buffer.equals(mime==='image/png'?makePNG():makePDF()));
  }
  assert.equal(calls.length,2);for(const call of calls){assert.equal(call.options.headers['X-Api-Key'],apiKey);assert.equal(call.options.redirect,'error');assert(call.options.signal instanceof AbortSignal);}
  assert.equal(await p.downloadMedia({url:null}),null);
});

test('WAHA refuses cross-origin, credentials, traversal, alternate routes and redirect media locations',async()=>{
  let count=0;const p=provider(async()=>{count++;return new Response('no');});
  for(const url of [
    'https://evil.invalid/api/files/x','http://waha:3000.evil.invalid/api/files/x','http://waha:3000/api/sessions',
    'http://user:private@waha:3000/api/files/x','http://waha:3000/api/files/%2e%2e/admin',
    'http://waha:3000/api/files/%252e%252e%252fsecret','http://waha:3000/api/files/x?target=secret','http://waha:3000/api/files/x#secret',
    'file:///api/files/x','http://waha:3000/api/files/a%5cb'
  ])await assert.rejects(()=>p.downloadMedia({url}),/permitido/);
  assert.equal(count,0);
  const redirect=provider(async()=>new Response(null,{status:302,headers:{Location:'https://evil.invalid'}}));
  await assert.rejects(()=>redirect.downloadMedia({url:baseUrl+'/api/files/photo.png'}),/indisponível/);
});

test('WAHA rejects oversized, truncated/spoofed and MIME-mismatched media without accepting the field',async()=>{
  for(const fetchImpl of [
    async()=>new Response(makePNG(),{headers:{'Content-Length':String(MAX_MEDIA+1),'Content-Type':'image/png'}}),
    async()=>new Response(new ReadableStream({start(c){c.enqueue(new Uint8Array(MAX_MEDIA+1));c.close();}}),{headers:{'Content-Type':'image/png'}}),
    async()=>new Response('fake png',{headers:{'Content-Type':'image/png'}}),
    async()=>new Response(makePDF(),{headers:{'Content-Type':'image/png'}})
  ])await assert.rejects(()=>provider(fetchImpl).downloadMedia({url:baseUrl+'/api/files/a.png',mimetype:'image/png'}));
});

test('WAHA bootstrap creates and starts one session, retaining its name and signed message webhook',async()=>{
  const calls=[];let exists=false,current;
  const p=provider(async(url,options)=>{
    const path=new URL(url).pathname;calls.push({path,method:options.method,body:options.body&&JSON.parse(options.body)});
    if(options.method==='GET')return exists?json(current):json({},404);
    if(path==='/api/sessions'){exists=true;const body=JSON.parse(options.body);current={name:body.name,status:'STOPPED',config:body.config};return json(current,201);}
    assert.equal(path,'/api/sessions/default/start');current.status='SCAN_QR_CODE';return json(current);
  });
  const [a,b]=await Promise.all([p.bootstrapSession({webhookUrl}),p.bootstrapSession({webhookUrl})]);
  assert.deepEqual(a,{name:'default',status:'SCAN_QR_CODE',engine:'WEBJS'});assert.deepEqual(a,b);
  assert.equal(calls.filter(c=>c.path==='/api/sessions').length,1);
  assert.equal(calls.filter(c=>c.path.endsWith('/start')).length,1);
  assert.deepEqual(calls.find(c=>c.path==='/api/sessions').body,{name:'default',start:false,config});
  await p.bootstrapSession({webhookUrl});assert.equal(calls.filter(c=>c.method!=='GET').length,2);
  assert(!JSON.stringify(a).includes(secret));
});

test('WAHA bootstrap reuses WORKING session without restart/logout and preserves unrelated config',async()=>{
  const calls=[],existing={name:'default',status:'WORKING',config:{metadata:{installer:'synthetic'},webhooks:[{url:'http://other.internal/hook',events:['session.status']}]}};
  const p=provider(async(url,options)=>{
    calls.push({path:new URL(url).pathname,method:options.method,body:options.body&&JSON.parse(options.body)});
    if(options.method==='PUT'){existing.config=JSON.parse(options.body).config;return json(existing);}return json(existing);
  });
  assert.equal((await p.bootstrapSession({webhookUrl})).status,'WORKING');
  const update=calls.find(c=>c.method==='PUT');assert.equal(update.path,'/api/sessions/default');assert.deepEqual(update.body.config.metadata,{installer:'synthetic'});assert.equal(update.body.config.webhooks.length,2);assert.deepEqual(update.body.config.webhooks.at(-1),config.webhooks[0]);
  await p.bootstrapSession({webhookUrl});assert.equal(calls.filter(c=>c.method==='PUT').length,1);
  assert.equal(calls.some(c=>/logout|restart|delete|register/i.test(c.path)),false);assert.equal(calls.some(c=>c.path.endsWith('/start')),false);
  assert.deepEqual(await p.getSession(),{name:'default',status:'WORKING',engine:'WEBJS'});
});

test('WAHA bootstrap recovers a session-create race without generating another session',async()=>{
  let n=0;const calls=[];const p=provider(async(url,options)=>{
    calls.push({path:new URL(url).pathname,method:options.method});
    if(options.method==='GET'){return n++===0?json({},404):json({name:'default',status:'SCAN_QR_CODE',config});}
    return json({},409);
  });
  assert.equal((await p.bootstrapSession({webhookUrl})).status,'SCAN_QR_CODE');assert.equal(calls.length,3);
});

test('WAHA QR uses documented PNG endpoint; no secret or dashboard link enters session state',async()=>{
  const calls=[];const p=provider(async(url,options)=>{
    calls.push({path:new URL(url).pathname,options});
    if(new URL(url).pathname.endsWith('/auth/qr'))return new Response(makePNG(),{headers:{'Content-Type':'image/png'}});
    return json({name:'default',status:'SCAN_QR_CODE',config:{...config,apiKey:'should-not-return'},me:{id:'private-phone'}});
  });
  const qr=await p.getQr();assert.equal(qr.mime,'image/png');assert(qr.buffer.equals(makePNG()));assert.equal(calls[0].path,'/api/default/auth/qr');assert.equal(calls[0].options.headers.Accept,'image/png');assert.equal(calls[0].options.headers['X-Api-Key'],apiKey);
  const state=await p.getSession();assert.deepEqual(Object.keys(state).sort(),['engine','name','status']);assert(!JSON.stringify(state).includes('private'));
});

test('WAHA QR rejects upstream HTML, oversized bodies and missing/nonmatching session identity',async()=>{
  await assert.rejects(()=>provider(async()=>new Response('<svg onload="bad"/>')).getQr(),/inválida/);
  await assert.rejects(()=>provider(async()=>new Response(makePNG(),{headers:{'Content-Length':String(1024*1024+1)}})).getQr(),/inválida/);
  await assert.rejects(()=>provider(async()=>json({name:'other',status:'WORKING'})).getSession(),/inválida/);
  assert.equal((await provider(async()=>json({},404)).getSession()).status,'ABSENT');
});

test('WAHA text, photo and original PDF send documented payloads and require upstream message ID',async()=>{
  const calls=[];const p=provider(async(url,options)=>{calls.push({path:new URL(url).pathname,options,body:JSON.parse(options.body)});return json({id:{_serialized:'true_'+chat+'_ACK'+calls.length}});},{outboundEnabled:true});
  assert.deepEqual(await p.sendText({contactId:chat,text:'Mensagem escrita por pessoa',idempotencyKey:'stable'}),{confirmed:true,id:'true_'+chat+'_ACK1'});
  await p.sendMedia({contactId:chat,buffer:makePNG(),mime:'image/png',name:'foto.png',caption:'Legenda separada'});
  await p.sendMedia({contactId:chat,buffer:makePDF(),mime:'application/pdf',name:'autorizacao.pdf',caption:'PDF original'});
  assert.deepEqual(calls.map(c=>c.path),['/api/sendText','/api/sendImage','/api/sendFile']);
  assert.deepEqual(calls[0].body,{session:'default',chatId:chat,text:'Mensagem escrita por pessoa'});
  for(const [i,mime,bytes]of[[1,'image/png',makePNG()],[2,'application/pdf',makePDF()]]){assert.equal(calls[i].body.file.mimetype,mime);assert(Buffer.from(calls[i].body.file.data,'base64').equals(bytes));assert.equal(calls[i].body.file.url,undefined);assert.equal(calls[i].options.headers['X-Api-Key'],apiKey);}
  assert.equal(calls[1].body.caption,'Legenda separada');assert.equal(calls[2].body.file.filename,'autorizacao.pdf');
});

test('WAHA ambiguous delivery is never retried automatically and upstream error bodies stay private',async()=>{
  for(const fetchImpl of [async()=>{throw new Error(apiKey);},async()=>json({error:apiKey},500),async()=>json({}),async()=>new Response('malformed')]){
    let calls=0;const p=provider(async(...args)=>{calls++;return fetchImpl(...args);},{outboundEnabled:true});
    await assert.rejects(()=>p.sendText({contactId:chat,text:'fictícia'}),error=>error.deliveryUncertain===true&&error.code==='WAHA_DELIVERY_UNCERTAIN'&&!error.message.includes(apiKey));assert.equal(calls,1);
  }
  let calls=0;const p=provider(async()=>{calls++;return json({error:apiKey},422);},{outboundEnabled:true});
  await assert.rejects(()=>p.sendText({contactId:chat,text:'fictícia'}),error=>error.deliveryUncertain===false&&error.httpStatus===422&&!error.message.includes(apiKey));assert.equal(calls,1);
});

test('WAHA requires explicit outbound enablement and only accepts validated direct-contact payloads',async()=>{
  let calls=0;const network=async()=>{calls++;return json({id:'confirmed'});};
  await assert.rejects(()=>provider(network).sendText({contactId:chat,text:'blocked'}),/desativado/);
  const p=provider(network,{outboundEnabled:true});
  for(const contactId of ['123@g.us','status@broadcast','https://evil.invalid',chat+'\n',null])await assert.rejects(()=>p.sendText({contactId,text:'test'}),/Contato/);
  for(const text of ['',null,'x'.repeat(20001)])await assert.rejects(()=>p.sendText({contactId:chat,text}));
  await assert.rejects(()=>p.sendMedia({contactId:chat,buffer:Buffer.from('fake'),mime:'image/png'}));assert.equal(calls,0);
});

test('WAHA stop is non-destructive, missing private config is rejected, and capabilities are explicit',async()=>{
  const calls=[];const p=provider(async(url,options)=>{calls.push([new URL(url).pathname,options.method]);return new Response(null,{status:204});});
  assert.deepEqual(await p.stopSession(),{name:'default',status:'STOPPED',engine:'WEBJS'});assert.deepEqual(calls,[['/api/sessions/default/stop','POST']]);
  await assert.rejects(()=>createWahaProvider().getSession(),/chave privada/);
  assert.throws(()=>createWahaProvider({baseUrl:'http://user:private@waha:3000'}),/inválida/);
  assert.throws(()=>createWahaProvider({baseUrl:'http://waha:3000/api'}),/inválida/);
  assert.throws(()=>createWahaProvider({session:'../other'}),/inválida/);
  await assert.rejects(()=>p.bootstrapSession({webhookUrl:'http://user:private@app:3210/api/webhooks/waha'}));
  assert.equal(providerCapabilities('waha').outboundEnabled,false);assert.equal(providerCapabilities('waha',{outboundEnabled:true,sessionPairingEnabled:true}).sessionPairingEnabled,true);
  assert.equal((await mockProvider.sendMedia({buffer:makePDF(),mime:'application/pdf',idempotencyKey:'fake'})).confirmed,true);
});

test('upstream smoke uses an empty unpaired fixture, validates authentication/config/QR and only stops its own session',async()=>{
  const {smokeWahaCore}=await import('../scripts/smoke-waha-core.mjs');
  const calls=[];let current=null;const fetchImpl=async(url,options)=>{
    const path=new URL(url).pathname;calls.push({path,method:options.method||'GET'});
    if(!options.headers['X-Api-Key'])return json({},401);
    if(path==='/api/server/version')return json({version:'2026.11.1',engine:'WEBJS',tier:'CORE'});
    if(path==='/api/sessions'&&options.method!=='POST')return json(current?[current]:[]);
    if(path==='/api/sessions'){const body=JSON.parse(options.body);current={name:'default',status:'STOPPED',config:body.config};return json(current,201);}
    if(path.endsWith('/start')){current.status='SCAN_QR_CODE';return json(current);}
    if(path.endsWith('/stop')){current.status='STOPPED';return json(current);}
    if(path.endsWith('/auth/qr'))return new Response(makePNG(),{headers:{'Content-Type':'image/png'}});
    return current?json(current):json({},404);
  };
  const result=await smokeWahaCore({baseUrl,apiKey:'synthetic-core-smoke-key-'.repeat(2),secret,isolated:true,fetchImpl});
  assert.equal(result.paired,false);assert.equal(result.qrPngVerified,true);assert.equal(current.status,'STOPPED');assert.equal(calls.at(-1).path,'/api/sessions/default/stop');
  assert.equal(calls.some(c=>c.method==='DELETE'||/logout|restart/.test(c.path)),false);
  const previous=calls.length;await assert.rejects(()=>smokeWahaCore({baseUrl,apiKey,secret,isolated:false,fetchImpl}));assert.equal(calls.length,previous);
});
