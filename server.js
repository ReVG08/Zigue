import { createServer } from 'node:http';
import { mkdirSync, readFileSync, existsSync, chmodSync } from 'node:fs';
import { join, resolve, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createEngine } from './src/engine.js';
import { createAccountsStore } from './src/accounts.js';
import { requestLocale } from './src/i18n.js';
import { localizeError, recognizesError } from './public/i18n-errors.js';
import { createAppearanceStore } from './src/appearance.js';
import { createMediaStore } from './src/media.js';
import { createWahaProvider, providerCapabilities, mockProvider } from './src/providers.js';
import { createMetaProvider } from './src/meta-provider.js';
import { createIntegrationStore } from './src/integrations.js';
import { createDispatcher } from './src/dispatcher.js';
import { createHostBridgeClient } from './src/host-bridge-client.js';
import {exportFlow,previewImport,importFlow} from './src/flow-transfer.js';
const ROOT=dirname(fileURLToPath(import.meta.url));
const idPattern=/^[\w-]{1,120}$/;
class HttpError extends Error { constructor(status,message){super(message);this.status=status;} }
function hash(s){return createHash('sha256').update(s).digest('hex');}
function readBody(req,limit=1024*1024){if(req.zigueRaw!==undefined)return req.zigueRaw.length<=limit?Promise.resolve(req.zigueRaw):Promise.reject(new HttpError(413,'Requisição acima do limite.'));return new Promise((ok,no)=>{let size=0, chunks=[];req.on('data',chunk=>{size+=chunk.length;if(size>limit){no(new HttpError(413,'Requisição acima do limite.'));chunks=[];}else chunks.push(chunk);});req.on('end',()=>size<=limit&&ok(Buffer.concat(chunks)));req.on('error',no);});}
function jsonBody(raw){try { const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)); if(!body||Array.isArray(body)||typeof body!=='object') throw 0; return body; } catch {throw new HttpError(400,'JSON inválido.');}}
export function createApp(options={}) {
  const dataDir=resolve(options.dataDir||process.env.DATA_DIR||join(ROOT,'data'));
  mkdirSync(dataDir,{recursive:true,mode:0o700}); chmodSync(dataDir,0o700);
  const engineClock=options.engineClock||(()=>Date.now());
  if(typeof engineClock!=='function')throw new TypeError('engineClock must be a function.');
  const engine=createEngine({dbPath:join(dataDir,'state.sqlite'),now:engineClock,externalDelivery:true});
  const media=createMediaStore(dataDir);
  const appearance=createAppearanceStore(dataDir);
  const accounts=createAccountsStore(dataDir);
  const auth=new DatabaseSync(join(dataDir,'auth.sqlite'));
  auth.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS admin(id INTEGER PRIMARY KEY CHECK(id=1),salt TEXT NOT NULL,password TEXT NOT NULL); CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,expires INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS webhook_receipts(event_id TEXT PRIMARY KEY,received_at INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS dispatches(id TEXT PRIMARY KEY,status TEXT NOT NULL,updated_at INTEGER NOT NULL)');
  const initialProvider=options.provider||process.env.PROVIDER||'mock';
  const wahaConfig={baseUrl:options.wahaUrl||process.env.WAHA_URL||'',apiKey:options.wahaApiKey||process.env.WAHA_API_KEY||'',secret:options.webhookSecret||process.env.WEBHOOK_SECRET||'',session:options.wahaSession||process.env.WAHA_SESSION||'default',webhookUrl:options.wahaWebhookUrl||process.env.WAHA_WEBHOOK_URL||'http://app:3210/api/webhooks/waha'};
  const wahaFactory=config=>options.providerClients?.waha||createWahaProvider({...config,fetchImpl:options.providerFetch||fetch,outboundEnabled:true});
  const metaFactory=config=>options.providerClients?.meta||createMetaProvider({...config,fetchImpl:options.providerFetch||fetch,now:engineClock});
  const hostBridge=options.hostBridge||createHostBridgeClient({socketPath:process.env.ZIGUE_HOST_SOCKET,keyFile:process.env.ZIGUE_HOST_KEY_FILE});
  const integrations=createIntegrationStore({dataDir,initialProvider,wahaConfig,wahaManaged:options.wahaManaged??process.env.WAHA_MANAGED==='true',wahaFactory,metaFactory,hostBridge,now:engineClock});
  const getProvider=name=>name==='mock'?mockProvider:name==='waha'?wahaFactory(integrations.privateConfig('waha')):metaFactory(integrations.privateConfig('meta'));
  const dispatcher=createDispatcher({dataDir,engine,media,integrations,getProvider,getProviderAccount:name=>name==='meta'?integrations.privateConfig('meta').phoneNumberId:integrations.privateConfig('waha').session,now:engineClock});
  auth.exec('CREATE TABLE IF NOT EXISTS pending_media(id TEXT PRIMARY KEY,provider TEXT NOT NULL,event_id TEXT NOT NULL,event_json TEXT NOT NULL,status TEXT NOT NULL);');
  let dispatcherFault=false;
  function integrationStatus(){return {...integrations.status(),dispatcherFault,dispatches:dispatcher.status(),pendingMedia:auth.prepare("SELECT id,provider,event_id AS eventId,status FROM pending_media WHERE status='pending'").all()};}
  async function processInbound(event,client,{recovery=false}={}){
    if(event.eventId.length>300)event.eventId='event-'+hash(event.eventId);
    if(!recovery)event.providerAccount=event.provider==='meta'?integrations.privateConfig('meta').phoneNumberId:integrations.privateConfig('waha').session;
    const receiptId=event.provider+':'+event.eventId;
    if(!recovery&&auth.prepare('SELECT event_id FROM webhook_receipts WHERE event_id=?').get(receiptId))return {duplicate:true};
    if(event.mediaLocator?.url||event.mediaLocator?.id){
      try{event.media=media.findByKey(receiptId);if(!event.media){const file=await client.downloadMedia(event.mediaLocator);if(file)event.media=media.save(file.buffer,file.name,file.mime,receiptId);else event.mediaUnavailable=true;}}
      catch{event.mediaUnavailable=true;}
    }
    if(recovery&&!event.media)throw new HttpError(409,'media_download_unavailable');
    if(event.mediaUnavailable){auth.prepare('INSERT OR IGNORE INTO pending_media VALUES(?,?,?,?,?)').run(receiptId,event.provider,event.eventId,JSON.stringify(event),'pending');}
    const normalized={...event,mediaRecovery:recovery};delete normalized.mediaLocator;
    const result=engine.inbound(normalized);
    auth.prepare('INSERT OR IGNORE INTO webhook_receipts VALUES(?,?)').run(receiptId,Date.now());
    if(event.media)auth.prepare("UPDATE pending_media SET status='received' WHERE id=?").run(receiptId);
    return result;
  }
  const buckets=new Map(); const inFlight=new Map();
  function rate(req,key,max=120,window=60000){const now=Date.now(),k=req.socket.remoteAddress+':'+key;let b=buckets.get(k);if(!b||b.until<now){b={n:0,until:now+window};buckets.set(k,b);}if(++b.n>max)throw new HttpError(429,'Muitas tentativas. Aguarde e tente novamente.');if(buckets.size>10000){for(const [k,v]of buckets)if(v.until<now)buckets.delete(k);}}
  function admin(){return accounts.hasUsers();}
  function session(req){const cookie=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('zigue='))?.slice(6);if(!cookie||!/^[a-f0-9]{64}$/.test(cookie))return null;return accounts.session(hash(cookie));}
  function origins(req){const port=server.address()?.port||process.env.PORT||3210;const configured=options.publicOrigin||process.env.PUBLIC_ORIGIN;return configured?[new URL(configured).origin]:['http://localhost:'+port,'http://127.0.0.1:'+port];}
  function checkOrigin(req){if(req.headers['sec-fetch-site']==='cross-site'||(req.headers.origin&&!origins(req).includes(req.headers.origin)))throw new HttpError(403,'Origem não autorizada.');}
  function issueSession(res,userId){const token=randomBytes(32).toString('hex');accounts.createSession(userId,hash(token),Date.now()+12*3600000);const secure=String(options.publicOrigin||process.env.PUBLIC_ORIGIN||'').startsWith('https:')?'; Secure':'';res.setHeader('Set-Cookie',`zigue=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${secure}`);}
  function send(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Content-Language':res.requestLocale||'pt-BR'});res.end(JSON.stringify(data));}
  function requireId(id){if(!idPattern.test(id))throw new HttpError(400,'Identificador inválido.');return id;}
  function audited(req,result,details){const actor=session(req);if(actor&&engine.recordAudit)engine.recordAudit({actor,...details});return engine.getState();}
  async function handleRequest(req,res){
    res.requestLocale=requestLocale(req.headers,session(req));
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
    try{
      const url=new URL(req.url,'http://localhost');const path=url.pathname.replace(/^\/api\/order-templates(?=\/|$)/,'/api/templates');const method=req.method;
      if(method==='GET'&&path==='/health')return send(res,200,{ok:true});
      if(method==='GET'&&path==='/api/webhooks/meta'){
        rate(req,'meta-handshake',60);
        return await integrations.runExclusive(async()=>{
          const revision=integrations.status().meta.revision,config=integrations.privateConfig('meta',{draft:true}),client=metaFactory(config);
          const challenge=client.verifyChallenge(url.searchParams);
          if(challenge===null||challenge===undefined)throw new HttpError(403,'meta_handshake_rejected');
          await integrations.recordMetaWebhookVerified({revision});
          res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8'});return res.end(String(challenge));
        });
      }
      if(method==='POST'&&['/api/webhooks/waha','/api/webhooks/meta'].includes(path)){
        rate(req,'webhook',120);const name=path.endsWith('/meta')?'meta':'waha';
        const raw=await readBody(req);const client=name==='meta'?metaFactory(integrations.privateConfig('meta',{draft:integrations.active()!=='meta'})):getProvider('waha');
        if(!client.verifyWebhook(raw,req.headers))throw new HttpError(401,'Webhook não autorizado.');
        if(integrations.active()!==name)return send(res,200,{ok:true,ignored:true});
        const normalized=client.normalizeInbound(jsonBody(raw));const events=Array.isArray(normalized)?normalized:normalized?[normalized]:[];
        let duplicate=false;for(const event of events){const result=await processInbound(event,client);duplicate ||= !!result.duplicate;}
        await dispatcher.flush();return send(res,200,{ok:true,duplicate,ignored:!events.length,outboundEnabled:true});
      }
      if(path.startsWith('/api/')){
        rate(req,'api',240);
        if(!['GET','HEAD'].includes(method)){checkOrigin(req);if(path!=='/api/login'&&req.headers['x-zigue']!=='1')throw new HttpError(403,'Cabeçalho de segurança ausente.');if(!String(req.headers['content-type']||'').startsWith('application/json'))throw new HttpError(415,'Use application/json.');}
        if(path==='/api/appearance'&&method==='GET')return send(res,200,appearance.get());
        const brandLogo=path.match(/^\/api\/appearance\/logo\/([\w-]+)$/);
        if(brandLogo&&method==='GET'){const logo=appearance.readLogo(requireId(brandLogo[1]));if(!logo)throw new HttpError(404,'Logo não encontrado.');res.writeHead(200,{'Content-Type':logo.mime,'Content-Length':logo.buffer.length,'Content-Security-Policy':"default-src 'none'; sandbox"});return res.end(logo.buffer);}
        if(path==='/api/session'&&method==='GET')return send(res,200,{authenticated:!!session(req),setupRequired:!admin(),user:session(req),locale:res.requestLocale,provider:integrations.active(),outboundEnabled:integrations.active()!=='mock'});
        if((path==='/api/setup'||path==='/api/login')&&method==='POST'){
          rate(req,'login',15,5*60000);const body=jsonBody(await readBody(req,8192));const password=body.password;
          if(typeof password!=='string'||Buffer.byteLength(password)>256)throw new HttpError(400,'Senha inválida.');
          if(path==='/api/setup'){
            if(admin())throw new HttpError(409,'A conta já foi configurada.');if(password.length<12)throw new HttpError(400,'Escolha uma senha com pelo menos 12 caracteres.');
            const user=accounts.setup({username:body.username||'admin',name:body.name||'Administrador',password,locale:body.locale??res.requestLocale});res.requestLocale=user.locale;issueSession(res,user.id);return send(res,201,{ok:true,user});
          }
          let user;try{user=accounts.login({username:body.username||'admin',password});}catch{throw new HttpError(401,'Usuário ou senha incorretos.');}res.requestLocale=user.locale;issueSession(res,user.id);return send(res,200,{ok:true,user});
        }
        let actor=session(req);
        if(!actor)throw new HttpError(401,'Entre para continuar.');
        if(actor.mustChangePassword&&!['/api/logout','/api/account/password','/api/account/locale'].includes(path))throw new HttpError(403,'Troque a senha temporária antes de usar a plataforma.');

        if(path==='/api/logout'&&method==='POST'){const token=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('zigue='))?.slice(6);if(token)auth.prepare('DELETE FROM sessions WHERE token=?').run(hash(token));res.setHeader('Set-Cookie','zigue=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');return send(res,200,{ok:true});}
        if(path==='/api/state'&&method==='GET')return send(res,200,engine.getState());
        if(path==='/api/provider'&&method==='GET')return send(res,200,providerCapabilities(integrations.active(),{outboundEnabled:integrations.active()!=='mock',sessionPairingEnabled:true}));
        if(path==='/api/integrations'&&method==='GET')return send(res,200,integrationStatus());
        if(path==='/api/integrations/waha/session'&&method==='GET'){rate(req,'waha-session',30);return send(res,200,await getProvider('waha').getSession());}
        if(path==='/api/integrations/waha/qr'&&method==='GET'){
          rate(req,'waha-qr',12);const qr=await getProvider('waha').getQr();const current=session(req);if(!current||current.id!==actor.id||current.mustChangePassword)throw new HttpError(401,'Sua sessão expirou ou o acesso foi desativado.');if(!qr?.buffer)throw new HttpError(409,'Resposta WAHA inválida.');
          return send(res,200,{dataUrl:'data:image/png;base64,'+qr.buffer.toString('base64'),mime:qr.mime});
        }
        if(path.startsWith('/api/media/')&&method==='GET'){
          const id=requireId(path.slice(11));const file=media.get(id);if(!file)throw new HttpError(404,'Arquivo não encontrado.');
          const disposition=file.mime==='application/pdf'||url.searchParams.get('download')==='1'?'attachment':'inline';res.writeHead(200,{'Content-Type':file.mime,'Content-Length':file.size,'Content-Disposition':`${disposition}; filename*=UTF-8''${encodeURIComponent(file.name)}`,'Content-Security-Policy':"default-src 'none'; sandbox"});return res.end(media.read(id));
        }
        const raw=await readBody(req,path==='/api/uploads'?7*1024*1024:1024*1024);const body=raw.length?jsonBody(raw):{};
        actor=session(req);
        if(!actor)throw new HttpError(401,'Sua sessão expirou ou o acesso foi desativado.');
        if(actor.mustChangePassword&&!['/api/account/password','/api/account/locale'].includes(path))throw new HttpError(403,'Troque a senha temporária antes de usar a plataforma.');
        if(path==='/api/integrations/meta'&&method==='PUT'){await integrations.saveMetaDraft(body);return send(res,200,integrationStatus());}
        if(path==='/api/integrations/meta/validate'&&method==='POST'){await integrations.validateMeta();return send(res,200,integrationStatus());}
        if(path==='/api/integrations/meta/subscribe'&&method==='POST'){await integrations.subscribeMeta(body);return send(res,200,integrationStatus());}
        if(path==='/api/integrations/meta/activate'&&method==='POST'){await integrations.activateMeta(body);dispatcher.boundary();return send(res,200,integrationStatus());}
        if(path==='/api/integrations/waha/prepare'&&method==='POST'){await integrations.prepareWaha(body);return send(res,200,integrationStatus());}
        if(path==='/api/integrations/waha/bootstrap'&&method==='POST'){
          rate(req,'waha-bootstrap',10);
          if(integrations.active()!=='waha')await integrations.prepareWaha(body);
          await getProvider('waha').bootstrapSession({webhookUrl:integrations.privateConfig('waha').webhookUrl});
          return send(res,200,await getProvider('waha').getSession());
        }
        if(path==='/api/integrations/waha/activate'&&method==='POST'){await integrations.activateWaha(body);dispatcher.boundary();return send(res,200,integrationStatus());}
        if(path==='/api/integrations/cleanup/retry'&&method==='POST'){await integrations.retryCleanup();return send(res,200,integrationStatus());}
        if(path==='/api/integrations/dispatches/retry'&&method==='POST'){await dispatcher.retry(String(body.id||''),body);return send(res,200,integrationStatus());}
        if(path==='/api/integrations/media/retry'&&method==='POST'){
          const pending=auth.prepare("SELECT * FROM pending_media WHERE id=? AND status='pending'").get(String(body.id||''));
          if(!pending||pending.provider!==integrations.active())throw new HttpError(409,'media_retry_unavailable');
          await processInbound(JSON.parse(pending.event_json),getProvider(pending.provider),{recovery:true});await dispatcher.flush();return send(res,200,integrationStatus());
        }
        if(path==='/api/uploads'&&method==='POST'){
          rate(req,'upload',20);
          if(typeof body.data!=='string'||body.data.length>7*1024*1024||body.data.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(body.data)||Buffer.from(body.data,'base64').toString('base64')!==body.data)throw new HttpError(400,'Arquivo codificado inválido.');
          return send(res,201,media.save(Buffer.from(body.data,'base64'),body.name,body.mime));
        }
        if(path==='/api/simulate'&&method==='POST'){
          rate(req,'simulate',100);
          if(body.media){const stored=media.get(requireId(String(body.media.id||'')));if(!stored)throw new HttpError(400,'Envie o arquivo antes de anexá-lo.');body.media={...stored,url:'/api/media/'+stored.id};}
          return send(res,200,engine.inbound({...body,eventId:body.eventId||randomUUID(),provider:'mock'}));
        }
        if(path==='/api/templates'&&method==='POST')return send(res,201,engine.saveOrderTemplate({...body,id:body.id||randomUUID()}));
        const templateMatch=path.match(/^\/api\/templates\/([\w-]+)(\/publish)?$/);
        if(templateMatch){requireId(templateMatch[1]);if(method==='DELETE'&&!templateMatch[2])return send(res,200,engine.deleteOrderTemplate(templateMatch[1]));if(method==='PUT'&&!templateMatch[2])return send(res,200,engine.saveOrderTemplate({...body,id:templateMatch[1]}));if(method==='POST'&&templateMatch[2])return send(res,200,engine.publishOrderTemplate(templateMatch[1]));}
        if(path==='/api/appearance'&&method==='PATCH')return send(res,200,appearance.save(body));
        if(path==='/api/appearance/reset'&&method==='POST')return send(res,200,appearance.reset(body.theme));
        if(path==='/api/appearance/logo'&&method==='POST'){
          rate(req,'brand-upload',10);
          if(typeof body.data!=='string'||body.data.length>700000||body.data.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(body.data)||Buffer.from(body.data,'base64').toString('base64')!==body.data)throw new HttpError(400,'Logo codificado inválido.');
          return send(res,201,appearance.saveLogo(Buffer.from(body.data,'base64'),body.name,body.mime));
        }
        if(path==='/api/users'&&method==='GET')return send(res,200,{users:accounts.list()});
        if(path==='/api/users'&&method==='POST'){const user=accounts.createUser(body);engine.recordAudit?.({actor,action:'Criou uma conta com acesso completo',targetId:user.id});return send(res,201,{users:accounts.list(),user});}
        const deactivate=path.match(/^\/api\/users\/([\w-]+)\/deactivate$/);
        if(deactivate&&method==='POST'){const user=accounts.deactivateUser(actor.id,requireId(deactivate[1]));if(user.id===actor.id)res.setHeader('Set-Cookie','zigue=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');engine.recordAudit?.({actor,action:'Desativou uma conta e revogou suas sessões',targetId:user.id});return send(res,200,{users:accounts.list(),user});}
        if(path==='/api/account/locale'&&method==='PATCH'){const user=accounts.setLocale(actor.id,body.locale);res.requestLocale=user.locale;return send(res,200,{ok:true,user});}
        if(path==='/api/account/password'&&method==='POST'){const user=accounts.changePassword(actor.id,body);issueSession(res,user.id);engine.recordAudit?.({actor:user,action:'Alterou a própria senha',targetId:user.id});return send(res,200,{ok:true,user});}
        if(path==='/api/variables'&&method==='PATCH')return send(res,200,engine.configureVariables(body));
        if(path==='/api/preview'&&method==='POST')return send(res,200,engine.previewMessage(body));
        if(path==='/api/calendar'&&method==='POST')return send(res,200,engine.saveCalendarEvent(body));
        const calendarMatch=path.match(/^\/api\/calendar\/([\w-]+)\/cancel$/);
        if(calendarMatch&&method==='POST')return send(res,200,engine.cancelCalendarEvent(requireId(calendarMatch[1])));
        if(path==='/api/settings'&&method==='PATCH')return send(res,200,engine.configure(body));
        const transferPaths=['/api/flows/export/preview','/api/flows/export','/api/flows/import/preview','/api/flows/import'];
        if(method==='POST'&&transferPaths.includes(path)){
          const state=engine.getState(),context={variables:state.businessVariables,modules:{orders:state.settings.ordersEnabled,agenda:state.settings.agendaEnabled},orderTemplates:state.orderTemplates};
          if(path.startsWith('/api/flows/export')){
            const flow=state.flows.find(f=>f.id===body.flowId);
            return send(res,200,exportFlow({flow,version:body.version,preview:path.endsWith('/preview'),confirm:body.confirm,previewHash:body.previewHash,...context}));
          }
          if(path.endsWith('/preview'))return send(res,200,previewImport({document:body.document,...context}));
          const imported=importFlow(engine,{document:body.document,confirm:body.confirm,previewHash:body.previewHash,...context});
          engine.recordAudit({actor,action:'Criou o fluxo',targetId:imported.newFlowId});
          return send(res,201,{...imported,state:engine.getState()});
        }
        if(path==='/api/flows'&&method==='POST'){const newFlowId=body.id||randomUUID();return send(res,201,audited(req,engine.saveFlow({...body,id:newFlowId}),{action:'Criou o fluxo',targetId:newFlowId}));}
        let match=path.match(/^\/api\/flows\/([\w-]+)(\/publish)?$/);
        if(match){requireId(match[1]);if(method==='PUT'&&!match[2])return send(res,200,audited(req,engine.saveFlow({...body,id:match[1]}),{action:'Editou o fluxo',targetId:match[1]}));if(method==='POST'&&match[2])return send(res,200,audited(req,engine.publishFlow(match[1]),{action:'Publicou o fluxo',targetId:match[1]}));}
        match=path.match(/^\/api\/conversations\/([\w-]+)(\/messages)?$/);
        if(match){requireId(match[1]);if(method==='PATCH'&&!match[2])return send(res,200,audited(req,engine.setConversation(match[1],body),{action:body.paused===true?'Assumiu a conversa':body.paused===false?'Devolveu a conversa à automação':'Editou as etiquetas',conversationId:match[1]}));if(method==='POST'&&match[2]){
          const c=engine.getState().conversations.find(c=>c.id===match[1]);
          if(!c||!c.paused)throw new HttpError(409,'Pause a automação antes de enviar uma mensagem manual.');
          const attachment=body.media?media.get(requireId(String(body.media.id||''))):null;
          if(body.media&&!attachment)throw new HttpError(400,'Envie o arquivo antes de anexá-lo.');
          if(typeof body.text!=='string'||(!body.text.trim()&&!attachment)||body.text.length>20000)throw new HttpError(400,'Escreva uma mensagem de até 20.000 caracteres.');
          const key='manual:'+c.id+':'+requireId(body.idempotencyKey||randomUUID());
          await dispatcher.sendDirect({id:key,conversationId:c.id,text:body.text.trim(),attachment});
          const result=engine.manualMessage(c.id,body.text,key,attachment);const sent=result.conversations.find(x=>x.id===c.id).messages.find(m=>m.transportKey===key);if(sent)dispatcher.acknowledgeMessage(sent.id);
          return send(res,200,audited(req,result,{id:'manual-'+hash(key),action:'Registrou uma mensagem manual',conversationId:c.id}));
        }}
        const templateSend=path.match(/^\/api\/conversations\/([\w-]+)\/template$/);
        if(templateSend&&method==='POST'){
          const c=engine.getState().conversations.find(c=>c.id===requireId(templateSend[1]));
          if(!c||!c.paused)throw new HttpError(409,'Pause a automação antes de enviar uma mensagem manual.');
          if(c.provider!=='meta'||integrations.active()!=='meta')throw new HttpError(409,'provider_changed');
          if(body.contactOptIn!==true)throw new HttpError(400,'META_TEMPLATE_OPT_IN_REQUIRED');
          if(!Array.isArray(body.bodyParameters)||body.bodyParameters.length>20||body.bodyParameters.some(p=>typeof p!=='string'||p.length>1000)||typeof body.name!=='string'||typeof body.language!=='string')throw new HttpError(400,'META_TEMPLATE_INVALID');
          const key='template:'+c.id+':'+requireId(String(body.idempotencyKey||''));
          const template={optInConfirmed:true,template:{name:body.name,language:body.language,components:body.bodyParameters.length?[{type:'body',parameters:body.bodyParameters.map(text=>({type:'text',text}))}]:[]}};
          const text=[body.name+' ('+body.language+')',...body.bodyParameters].join('\n');
          await dispatcher.sendDirect({id:key,conversationId:c.id,text,template});
          const result=engine.manualMessage(c.id,text,key),sent=result.conversations.find(x=>x.id===c.id).messages.find(m=>m.transportKey===key);if(sent)dispatcher.acknowledgeMessage(sent.id);
          return send(res,200,audited(req,result,{id:'template-'+hash(key),action:'Registrou uma mensagem manual',conversationId:c.id}));
        }
        const finalMatch=path.match(/^\/api\/orders\/([\w-]+)\/finalize$/);
        if(finalMatch&&method==='POST'){
          const orderId=requireId(finalMatch[1]);const key=requireId(String(body.idempotencyKey||''));
          if(typeof body.text!=='string'||!body.text.trim()||body.text.length>20000)throw new HttpError(400,'Escreva a mensagem de entrega em até 20.000 caracteres.');
          const flightKey='finalize:'+orderId+':'+key;
          if(inFlight.has(flightKey)){await inFlight.get(flightKey);return send(res,200,engine.getState());}
          engine.prepareOrderFinalization(orderId,{text:body.text,idempotencyKey:key});
          const complete=()=>{const state=engine.completeOrderFinalization(orderId,{idempotencyKey:key,success:true});const order=state.orders.find(o=>o.id===orderId);if(order?.finalization?.messageId)dispatcher.acknowledgeMessage(order.finalization.messageId);return state;};
          const work=(async()=>{
            const prior=auth.prepare('SELECT status FROM dispatches WHERE id=?').get(flightKey);
            if(prior?.status==='sent')return complete();
            auth.prepare('INSERT INTO dispatches VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status,updated_at=excluded.updated_at').run(flightKey,'pending',Date.now());
            try{
              const order=engine.getState().orders.find(o=>o.id===orderId);
              await dispatcher.sendDirect({id:flightKey,conversationId:order.conversationId,text:body.text.trim(),simulateFailure:body.simulateFailure===true});
              auth.prepare('UPDATE dispatches SET status=?,updated_at=? WHERE id=?').run('sent',Date.now(),flightKey);
              return complete();
            }catch(error){auth.prepare('UPDATE dispatches SET status=?,updated_at=? WHERE id=?').run('failed',Date.now(),flightKey);return engine.completeOrderFinalization(orderId,{idempotencyKey:key,success:false,error:localizeError(String(error.message||'Envio falhou.'),'pt-BR').slice(0,300)});}
          })();inFlight.set(flightKey,work);
          try{const result=await work;const completed=result.orders.find(o=>o.id===orderId);if(completed?.finalization?.status==='sent')return send(res,200,audited(req,result,{id:'finalize-'+hash(orderId+':'+key),action:'Enviou a mensagem de entrega e finalizou o pedido',orderId,conversationId:completed.conversationId}));return send(res,200,result);}finally{inFlight.delete(flightKey);}
        }
        match=path.match(/^\/api\/orders\/([\w-]+)\/actions$/);
        if(match&&method==='POST')return send(res,200,engine.orderAction(requireId(match[1]),body));
        throw new HttpError(404,'Rota não encontrada.');
      }
      if(method!=='GET'&&method!=='HEAD')throw new HttpError(405,'Método não permitido.');
      if(path==='/manifest.webmanifest'){
        const brand=appearance.get(),custom=brand.logoUrl!=='/logo.svg';
        const manifest={id:'/',name:brand.name,short_name:brand.name.slice(0,24),lang:'pt-BR',description:brand.name+' — automação por caminhos',start_url:'/',scope:'/',display:'standalone',background_color:brand.palette.paper,theme_color:brand.palette.blue,icons:custom?[{src:brand.logoUrl,purpose:'any'}]:[{src:'/brand/app-icon-192.png',sizes:'192x192',type:'image/png',purpose:'any maskable'},{src:'/brand/app-icon-512.png',sizes:'512x512',type:'image/png',purpose:'any maskable'}]};
        res.writeHead(200,{'Content-Type':'application/manifest+json; charset=utf-8'});return res.end(method==='HEAD'?undefined:JSON.stringify(manifest));
      }
      const staticPath=path==='/'?'/index.html':path;
      // Nested serving is restricted to shipped branding images, never private media or uploads.
      const brandAsset=/^\/brand\/[a-zA-Z0-9][a-zA-Z0-9_-]*\.(?:svg|png|ico)$/.test(staticPath);
      if(!brandAsset&&!/^\/[a-zA-Z0-9_.-]+$/.test(staticPath))throw new HttpError(404,'Página não encontrada.');
      const file=join(ROOT,'public',staticPath.slice(1));if(!existsSync(file))throw new HttpError(404,'Página não encontrada.');
      const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/vnd.microsoft.icon'};
      res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream'});res.end(method==='HEAD'?undefined:readFileSync(file));
    }catch(error){if(res.headersSent){res.destroy();return;}const status=error.name==='MetaProviderError'?(error.uncertain?502:400):(error.status||400);const code=typeof error.code==='string'&&/^[A-Za-z_][A-Za-z0-9_]*$/.test(error.code)&&recognizesError(error.code)?error.code:null;send(res,status,{error:localizeError(code||(status>=500?'Falha interna. Tente novamente.':String(error.message||'Operação inválida.')),res.requestLocale).slice(0,400),...(code?{code}:{})});}
  }
  async function handler(req,res){
    if(['GET','HEAD'].includes(req.method))return handleRequest(req,res);
    try{
      rate(req,'body',300);const path=new URL(req.url,'http://localhost').pathname,webhook=['/api/webhooks/waha','/api/webhooks/meta'].includes(path);
      if(!webhook){checkOrigin(req);if(path.startsWith('/api/')&&!['/api/setup','/api/login'].includes(path)&&!session(req))return handleRequest(req,res);}
      const limit=path==='/api/uploads'?7*1024*1024:['/api/setup','/api/login'].includes(path)?8192:1024*1024;
      req.zigueRaw=await readBody(req,limit);
    }catch(error){res.setHeader('Cache-Control','no-store');res.requestLocale=requestLocale(req.headers,session(req));return send(res,error.status||400,{error:localizeError(error.message,res.requestLocale)});}
    return integrations.runExclusive(async()=>{try{return await handleRequest(req,res);}finally{try{await dispatcher.flush();dispatcherFault=false;}catch{dispatcherFault=true;}}});
  }
  const server=createServer(handler);
  server.requestTimeout=15000;server.headersTimeout=10000;
  const schedulerTimer=setInterval(()=>{integrations.runExclusive(async()=>{engine.processScheduled?.({now:engineClock(),activeProvider:integrations.active()});await dispatcher.flush();}).catch(()=>{});},1000);
  schedulerTimer?.unref();
  let closePromise;
  function close(){
    if(closePromise)return closePromise;
    if(schedulerTimer)clearInterval(schedulerTimer);
    closePromise=new Promise((ok,no)=>{
      // Stop accepting requests, drain normal responses, then bound idle/slow client connections.
      const drain=setTimeout(()=>server.closeAllConnections?.(),1000);drain.unref();
      server.close(error=>{clearTimeout(drain);Promise.allSettled([...inFlight.values()]).then(()=>integrations.runExclusive(()=>{dispatcher.close();engine.close();media.close();appearance.close();accounts.close();auth.close();})).then(()=>integrations.close()).then(()=>{if(error&&error.code!=='ERR_SERVER_NOT_RUNNING')no(error);else ok();},no);});
      server.closeIdleConnections?.();
    });
    return closePromise;
  }
  return {server,engine,media,integrations,dispatcher,close};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const app=createApp();const port=Number(process.env.PORT||3210), host=process.env.HOST||'127.0.0.1';
  app.server.listen(port,host,()=>console.log(`Zigue pronto em http://${host}:${port} • provedor ${process.env.PROVIDER||'mock'}`));
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>app.close().then(()=>process.exit(0)));
}
