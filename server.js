import { createServer } from 'node:http';
import { mkdirSync, readFileSync, existsSync, chmodSync } from 'node:fs';
import { join, resolve, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createEngine } from './src/engine.js';
import { createAccountsStore } from './src/accounts.js';
import { requestLocale } from './src/i18n.js';
import { localizeError } from './public/i18n-errors.js';
import { createAppearanceStore } from './src/appearance.js';
import { createMediaStore } from './src/media.js';
import { createWahaProvider, providerCapabilities, mockProvider } from './src/providers.js';
const ROOT=dirname(fileURLToPath(import.meta.url));
const idPattern=/^[\w-]{1,120}$/;
class HttpError extends Error { constructor(status,message){super(message);this.status=status;} }
function hash(s){return createHash('sha256').update(s).digest('hex');}
function readBody(req,limit=1024*1024){return new Promise((ok,no)=>{let size=0, chunks=[];req.on('data',chunk=>{size+=chunk.length;if(size>limit){no(new HttpError(413,'Requisição acima do limite.'));chunks=[];}else chunks.push(chunk);});req.on('end',()=>size<=limit&&ok(Buffer.concat(chunks)));req.on('error',no);});}
function jsonBody(raw){try { const body=JSON.parse(raw.toString('utf8')); if(!body||Array.isArray(body)||typeof body!=='object') throw 0; return body; } catch {throw new HttpError(400,'JSON inválido.');}}
export function createApp(options={}) {
  const dataDir=resolve(options.dataDir||process.env.DATA_DIR||join(ROOT,'data'));
  mkdirSync(dataDir,{recursive:true,mode:0o700}); chmodSync(dataDir,0o700);
  const engineClock=options.engineClock||(()=>Date.now());
  if(typeof engineClock!=='function')throw new TypeError('engineClock must be a function.');
  const engine=createEngine({dbPath:join(dataDir,'state.sqlite'),now:engineClock});
  const media=createMediaStore(dataDir);
  const appearance=createAppearanceStore(dataDir);
  const accounts=createAccountsStore(dataDir);
  const auth=new DatabaseSync(join(dataDir,'auth.sqlite'));
  auth.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS admin(id INTEGER PRIMARY KEY CHECK(id=1),salt TEXT NOT NULL,password TEXT NOT NULL); CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,expires INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS webhook_receipts(event_id TEXT PRIMARY KEY,received_at INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS dispatches(id TEXT PRIMARY KEY,status TEXT NOT NULL,updated_at INTEGER NOT NULL)');
  const provider=options.provider||process.env.PROVIDER||'mock';
  if(!['mock','waha'].includes(provider)) throw new Error('PROVIDER deve ser mock ou waha.');
  const waha=createWahaProvider({baseUrl:options.wahaUrl||process.env.WAHA_URL,apiKey:options.wahaApiKey||process.env.WAHA_API_KEY,secret:options.webhookSecret||process.env.WEBHOOK_SECRET,session:options.wahaSession||process.env.WAHA_SESSION||'default'});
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
  async function handler(req,res){
    res.requestLocale=requestLocale(req.headers,session(req));
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
    try{
      const url=new URL(req.url,'http://localhost');const path=url.pathname.replace(/^\/api\/order-templates(?=\/|$)/,'/api/templates');const method=req.method;
      if(method==='GET'&&path==='/health')return send(res,200,{ok:true});
      if(method==='POST'&&path==='/api/webhooks/waha'){
        rate(req,'webhook',120);
        const raw=await readBody(req);
        if(provider!=='waha'||!waha.verifyWebhook(raw,req.headers))throw new HttpError(401,'Webhook não autorizado.');
        const event=waha.normalizeInbound(jsonBody(raw));if(!event)return send(res,200,{ignored:true});
        if(auth.prepare('SELECT event_id FROM webhook_receipts WHERE event_id=?').get(event.eventId))return send(res,200,{ok:true,duplicate:true,outboundEnabled:false});
        if(inFlight.has(event.eventId)){await inFlight.get(event.eventId);return send(res,200,{ok:true,duplicate:true,outboundEnabled:false});}
        const processing=(async()=>{
          if(event.mediaLocator?.url){try{event.media=media.findByKey('waha:'+event.eventId);if(!event.media){const file=await waha.downloadMedia(event.mediaLocator);if(file)event.media=media.save(file.buffer,file.name,file.mime,'waha:'+event.eventId);else event.mediaUnavailable=true;}}catch{event.mediaUnavailable=true;}}
          if(event.mediaUnavailable)event.text=[event.text,'[Mídia indisponível: reenvie um PNG, JPEG, WEBP ou PDF até 5 MB.]'].filter(Boolean).join('\n');
          delete event.mediaLocator;
          const result=engine.inbound(event);
          auth.prepare('INSERT OR IGNORE INTO webhook_receipts VALUES(?,?)').run(event.eventId,Date.now());
          return result;
        })();
        inFlight.set(event.eventId,processing);
        try{const result=await processing;return send(res,200,{ok:true,duplicate:result.duplicate,outboundEnabled:false});}finally{inFlight.delete(event.eventId);}
      }
      if(path.startsWith('/api/')){
        rate(req,'api',240);
        if(!['GET','HEAD'].includes(method)){checkOrigin(req);if(path!=='/api/login'&&req.headers['x-zigue']!=='1')throw new HttpError(403,'Cabeçalho de segurança ausente.');if(!String(req.headers['content-type']||'').startsWith('application/json'))throw new HttpError(415,'Use application/json.');}
        if(path==='/api/appearance'&&method==='GET')return send(res,200,appearance.get());
        const brandLogo=path.match(/^\/api\/appearance\/logo\/([\w-]+)$/);
        if(brandLogo&&method==='GET'){const logo=appearance.readLogo(requireId(brandLogo[1]));if(!logo)throw new HttpError(404,'Logo não encontrado.');res.writeHead(200,{'Content-Type':logo.mime,'Content-Length':logo.buffer.length,'Content-Security-Policy':"default-src 'none'; sandbox"});return res.end(logo.buffer);}
        if(path==='/api/session'&&method==='GET')return send(res,200,{authenticated:!!session(req),setupRequired:!admin(),user:session(req),locale:res.requestLocale,provider,outboundEnabled:false});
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
        if(path==='/api/provider'&&method==='GET')return send(res,200,providerCapabilities(provider));
        if(path.startsWith('/api/media/')&&method==='GET'){
          const id=requireId(path.slice(11));const file=media.get(id);if(!file)throw new HttpError(404,'Arquivo não encontrado.');
          const disposition=file.mime==='application/pdf'||url.searchParams.get('download')==='1'?'attachment':'inline';res.writeHead(200,{'Content-Type':file.mime,'Content-Length':file.size,'Content-Disposition':`${disposition}; filename*=UTF-8''${encodeURIComponent(file.name)}`,'Content-Security-Policy':"default-src 'none'; sandbox"});return res.end(media.read(id));
        }
        const raw=await readBody(req,path==='/api/uploads'?7*1024*1024:1024*1024);const body=raw.length?jsonBody(raw):{};
        actor=session(req);
        if(!actor)throw new HttpError(401,'Sua sessão expirou ou o acesso foi desativado.');
        if(actor.mustChangePassword&&!['/api/account/password','/api/account/locale'].includes(path))throw new HttpError(403,'Troque a senha temporária antes de usar a plataforma.');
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
        if(path==='/api/flows'&&method==='POST'){const newFlowId=body.id||randomUUID();return send(res,201,audited(req,engine.saveFlow({...body,id:newFlowId}),{action:'Criou o fluxo',targetId:newFlowId}));}
        let match=path.match(/^\/api\/flows\/([\w-]+)(\/publish)?$/);
        if(match){requireId(match[1]);if(method==='PUT'&&!match[2])return send(res,200,audited(req,engine.saveFlow({...body,id:match[1]}),{action:'Editou o fluxo',targetId:match[1]}));if(method==='POST'&&match[2])return send(res,200,audited(req,engine.publishFlow(match[1]),{action:'Publicou o fluxo',targetId:match[1]}));}
        match=path.match(/^\/api\/conversations\/([\w-]+)(\/messages)?$/);
        if(match){requireId(match[1]);if(method==='PATCH'&&!match[2])return send(res,200,audited(req,engine.setConversation(match[1],body),{action:body.paused===true?'Assumiu a conversa':body.paused===false?'Devolveu a conversa à automação':'Editou as etiquetas',conversationId:match[1]}));if(method==='POST'&&match[2])return send(res,200,audited(req,engine.manualMessage(match[1],body.text),{action:'Registrou uma mensagem manual',conversationId:match[1]}));}
        const finalMatch=path.match(/^\/api\/orders\/([\w-]+)\/finalize$/);
        if(finalMatch&&method==='POST'){
          if(provider!=='mock')throw new HttpError(409,'Finalização por envio real bloqueada. Use somente o simulador com provedor mock.');
          const orderId=requireId(finalMatch[1]);const key=requireId(String(body.idempotencyKey||''));
          if(typeof body.text!=='string'||!body.text.trim()||body.text.length>20000)throw new HttpError(400,'Escreva a mensagem de entrega em até 20.000 caracteres.');
          const flightKey='finalize:'+orderId+':'+key;
          if(inFlight.has(flightKey)){await inFlight.get(flightKey);return send(res,200,engine.getState());}
          engine.prepareOrderFinalization(orderId,{text:body.text,idempotencyKey:key});
          const work=(async()=>{
            const prior=auth.prepare('SELECT status FROM dispatches WHERE id=?').get(flightKey);
            if(prior?.status==='sent')return engine.completeOrderFinalization(orderId,{idempotencyKey:key,success:true});
            auth.prepare('INSERT INTO dispatches VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status,updated_at=excluded.updated_at').run(flightKey,'pending',Date.now());
            try{
              await mockProvider.sendText({text:body.text,idempotencyKey:key,simulateFailure:body.simulateFailure===true});
              auth.prepare('UPDATE dispatches SET status=?,updated_at=? WHERE id=?').run('sent',Date.now(),flightKey);
              return engine.completeOrderFinalization(orderId,{idempotencyKey:key,success:true});
            }catch(error){auth.prepare('UPDATE dispatches SET status=?,updated_at=? WHERE id=?').run('failed',Date.now(),flightKey);return engine.completeOrderFinalization(orderId,{idempotencyKey:key,success:false,error:String(error.message||'Envio falhou.').slice(0,300)});}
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
    }catch(error){if(res.headersSent){res.destroy();return;}const status=error.status||400;send(res,status,{error:localizeError(status>=500?'Falha interna. Tente novamente.':String(error.message||'Operação inválida.'),res.requestLocale).slice(0,400)});}
  }
  const server=createServer(handler);
  server.requestTimeout=15000;server.headersTimeout=10000;
  const schedulerTimer=provider==='mock'?setInterval(()=>{try{engine.processScheduled?.({now:engineClock()});}catch(error){console.error('Falha ao processar agendamento local:',String(error.message).slice(0,200));}},1000):null;
  schedulerTimer?.unref();
  let closePromise;
  function close(){
    if(closePromise)return closePromise;
    if(schedulerTimer)clearInterval(schedulerTimer);
    closePromise=new Promise((ok,no)=>{
      // Stop accepting requests, drain normal responses, then bound idle/slow client connections.
      const drain=setTimeout(()=>server.closeAllConnections?.(),1000);drain.unref();
      server.close(error=>{clearTimeout(drain);Promise.allSettled([...inFlight.values()]).then(()=>{try{engine.close();media.close();appearance.close();accounts.close();auth.close();if(error&&error.code!=='ERR_SERVER_NOT_RUNNING')no(error);else ok();}catch(closeError){no(closeError);}});});
      server.closeIdleConnections?.();
    });
    return closePromise;
  }
  return {server,engine,media,close};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const app=createApp();const port=Number(process.env.PORT||3210), host=process.env.HOST||'127.0.0.1';
  app.server.listen(port,host,()=>console.log(`Zigue pronto em http://${host}:${port} • provedor ${process.env.PROVIDER||'mock'} • sem envios reais`));
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>app.close().then(()=>process.exit(0)));
}
