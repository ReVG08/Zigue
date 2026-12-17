import { createHmac, timingSafeEqual } from 'node:crypto';
import { MAX_MEDIA, validateMedia } from './media.js';

export const mockProvider = {
  name:'mock',
  verifyWebhook(){return false;},
  normalizeInbound(event){return {...event,provider:'mock'};},
  async sendText(reply={}){if(reply.simulateFailure)throw new Error('Falha simulada de envio. Tente novamente com a mesma solicitação.');return {simulated:true,confirmed:true,id:'mock:'+reply.idempotencyKey};},
  async sendMedia(reply={}){validateMedia(reply.buffer,reply.mime);return this.sendText(reply);}
};

// Only documented WAHA HTTP endpoints are used. No account registration, logout,
// browser internals, retry of a potentially accepted send, or protection bypass.
export function createWahaProvider({baseUrl,apiKey,secret,session='default',fetchImpl=fetch,outboundEnabled=false}={}) {
  let base=null;
  try {base=baseUrl?new URL(baseUrl):null;}catch{throw new Error('WAHA_URL inválida.');}
  if(base&&(!['http:','https:'].includes(base.protocol)||base.username||base.password||base.search||base.hash||base.pathname!=='/'))throw new Error('WAHA_URL inválida.');
  if(typeof session!=='string'||!/^[a-zA-Z0-9_-]{1,64}$/.test(session))throw new Error('Sessão WAHA inválida.');
  const sessionPath='/api/sessions/'+encodeURIComponent(session);
  let bootstrapFlight=null;
  function failure(message,{httpStatus,uncertain=false}={}){
    const error=new Error(message);error.code=uncertain?'WAHA_DELIVERY_UNCERTAIN':'WAHA_ERROR';
    error.deliveryUncertain=uncertain;if(httpStatus)error.httpStatus=httpStatus;return error;
  }
  function configured(){if(!base||typeof apiKey!=='string'||!apiKey||/[\r\n]/.test(apiKey))throw failure('Configure o endereço e a chave privada do WAHA.');}
  async function bytes(response,limit){
    if(Number(response.headers.get('content-length'))>limit)throw failure('Resposta WAHA acima do limite.');
    if(!response.body)throw failure('Resposta WAHA inválida.');
    let size=0;const chunks=[];
    for await(const chunk of response.body){size+=chunk.length;if(size>limit)throw failure('Resposta WAHA acima do limite.');chunks.push(chunk);}
    return Buffer.concat(chunks);
  }
  async function request(path,{method='GET',body,accept='application/json',allow404=false,send=false}={}){
    configured();let response;
    try{response=await fetchImpl(new URL(path,base),{method,headers:{'X-Api-Key':apiKey,Accept:accept,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(10000)});}
    catch{throw failure(send?'Confirmação de envio WAHA desconhecida. Verifique antes de tentar novamente.':'WAHA indisponível. Tente novamente.',{uncertain:send});}
    if(allow404&&response.status===404)return null;
    if(!response.ok)throw failure(send&&(response.status>=500||response.status===408)?'Confirmação de envio WAHA desconhecida. Verifique antes de tentar novamente.':'Requisição WAHA recusada.',{httpStatus:response.status,uncertain:send&&(response.status>=500||response.status===408)});
    try{
      if(response.status===204||response.headers.get('content-length')==='0')return null;
      const buffer=await bytes(response,accept==='image/png'?1024*1024:256*1024);
      if(accept==='image/png'){validateMedia(buffer,'image/png');return {buffer,mime:'image/png'};}
      if(!buffer.length)return null;
      return JSON.parse(buffer.toString('utf8'));
    }catch(error){if(send)throw failure('Confirmação de envio WAHA desconhecida. Verifique antes de tentar novamente.',{uncertain:true});throw failure('Resposta WAHA inválida.');}
  }
  function safeSession(value){
    if(value===null)return {name:session,status:'ABSENT',engine:'WEBJS'};
    if(!value||value.name!==session||typeof value.status!=='string')throw failure('Resposta WAHA inválida.');
    // Session config includes the webhook HMAC secret. Never return it to the UI.
    return {name:session,status:value.status.slice(0,64),engine:'WEBJS'};
  }
  function contactId(value){if(typeof value!=='string'||!/^\d{1,30}@(c\.us|s\.whatsapp\.net|lid)$/.test(value))throw failure('Contato WAHA inválido.');return value;}
  function checkSend(){if(!outboundEnabled)throw failure('Envio real desativado nesta versão. Respostas ficam no histórico local.');}
  async function send(path,body){
    const result=await request(path,{method:'POST',body,send:true});
    const id=typeof result?.id==='string'?result.id:result?.id?._serialized;
    // An HTTP 2xx without the upstream message identifier is not a confirmation.
    if(typeof id!=='string'||!id||id.length>500)throw failure('Confirmação de envio WAHA desconhecida. Verifique antes de tentar novamente.',{uncertain:true});
    return {confirmed:true,id};
  }
  return {
    name:'waha',
    verifyWebhook(raw,headers={}){
      if(typeof secret!=='string'||secret.length<32||headers['x-webhook-hmac-algorithm']!=='sha512')return false;
      const actual=headers['x-webhook-hmac'];if(typeof actual!=='string'||!/^[a-f0-9]{128}$/i.test(actual))return false;
      const expected=createHmac('sha512',secret).update(raw).digest();return timingSafeEqual(expected,Buffer.from(actual,'hex'));
    },
    normalizeInbound(envelope){
      const p=envelope?.payload;
      if(envelope?.event!=='message'||envelope.session!==session||!p||p.fromMe!==false)return null;
      if(typeof p.from!=='string'||!/^\d{1,30}@(c\.us|s\.whatsapp\.net|lid)$/.test(p.from))return null;
      if(typeof p.id!=='string'||!p.id.length||p.id.length>300)throw new Error('Evento WAHA sem identificador válido.');
      const locator=p.hasMedia&&p.media&&typeof p.media==='object'?{url:p.media.url,mimetype:p.media.mimetype,filename:p.media.filename}:null;
      return {provider:'waha',eventId:session+':'+p.id,contactId:p.from,name:p.from.split('@')[0],text:typeof p.body==='string'?p.body.slice(0,20000):'',timestamp:p.timestamp,mediaUnavailable:!!p.hasMedia&&(!locator?.url||!!p.media?.error),mediaLocator:locator};
    },
    async downloadMedia(locator){
      if(!base||!apiKey||!locator?.url)return null;
      let url,decoded;
      try{url=new URL(locator.url,base);decoded=decodeURIComponent(url.pathname);}catch{throw failure('Local de mídia WAHA não permitido.');}
      if(url.origin!==base.origin||!url.pathname.startsWith('/api/files/')||decoded.split('/').some(p=>p==='..'||p==='.')||/[\\\x00-\x1f\x7f%]/.test(decoded)||url.username||url.password||url.search||url.hash)throw failure('Local de mídia WAHA não permitido.');
      let response;try{response=await fetchImpl(url,{headers:{'X-Api-Key':apiKey},redirect:'error',signal:AbortSignal.timeout(8000)});}catch{throw failure('Download WAHA indisponível.');}
      if(!response.ok)throw failure('Download WAHA indisponível.');
      let buffer;try{buffer=await bytes(response,MAX_MEDIA);}catch{throw failure('Mídia WAHA acima de 5 MB ou indisponível.');}
      const mime=String(locator.mimetype||response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();validateMedia(buffer,mime);
      return {buffer,mime,name:String(locator.filename||'anexo')};
    },
    async getSession(){return safeSession(await request(sessionPath,{allow404:true}));},
    async bootstrapSession({webhookUrl}={}){
      if(bootstrapFlight)return bootstrapFlight;
      bootstrapFlight=(async()=>{
        let hook;try{hook=new URL(webhookUrl);}catch{throw failure('Endereço do webhook WAHA inválido.');}
        if(!['http:','https:'].includes(hook.protocol)||hook.username||hook.password||hook.search||hook.hash||hook.pathname!=='/api/webhooks/waha')throw failure('Endereço do webhook WAHA inválido.');
        if(typeof secret!=='string'||secret.length<32)throw failure('Configure um segredo de webhook com pelo menos 32 caracteres.');
        let existing=await request(sessionPath,{allow404:true});
        const desired={url:hook.href,events:['message'],hmac:{key:secret}};
        if(!existing){
          try{existing=await request('/api/sessions',{method:'POST',body:{name:session,start:false,config:{webhooks:[desired]}}});}
          catch(error){if(error.httpStatus!==409)throw error;existing=await request(sessionPath);}
        }
        safeSession(existing);
        const config=existing.config||{},hooks=Array.isArray(config.webhooks)?config.webhooks:[];
        const own=hooks.find(h=>h?.url===hook.href);
        if(!own||own.hmac?.key!==secret||!own.events?.includes('message')){
          // PUT uses the complete config; preserve unrelated operator settings.
          existing=await request(sessionPath,{method:'PUT',body:{config:{...config,webhooks:[...hooks.filter(h=>h?.url!==hook.href),desired]}}});
          safeSession(existing);
        }
        // Start is documented as idempotent. Never restart or log out an account.
        if(existing.status==='STOPPED')existing=await request(sessionPath+'/start',{method:'POST'});
        return safeSession(existing);
      })();
      try{return await bootstrapFlight;}finally{bootstrapFlight=null;}
    },
    async getQr(){return request('/api/'+encodeURIComponent(session)+'/auth/qr',{accept:'image/png'});},
    async stopSession(){const result=await request(sessionPath+'/stop',{method:'POST'});return result?safeSession(result):{name:session,status:'STOPPED',engine:'WEBJS'};},
    async sendText({contactId:to,text}={}){
      checkSend();contactId(to);if(typeof text!=='string'||!text.trim()||text.length>20000)throw failure('Escreva uma mensagem de até 20.000 caracteres.');
      return send('/api/sendText',{session,chatId:to,text});
    },
    async sendMedia({contactId:to,buffer,mime,name='anexo',caption=''}={}){
      checkSend();contactId(to);validateMedia(buffer,mime);if(typeof caption!=='string'||caption.length>20000)throw failure('Legenda WAHA inválida.');
      const filename=String(name).toWellFormed().replace(/[\x00-\x1f\x7f/\\"]/g,'_').slice(0,120)||'anexo';
      return send(mime==='application/pdf'?'/api/sendFile':'/api/sendImage',{session,chatId:to,file:{mimetype:mime,filename,data:buffer.toString('base64')},caption});
    }
  };
}

export function providerCapabilities(provider='mock',options={}){
  return {provider,engine:provider==='waha'?'WEBJS':null,outboundEnabled:options.outboundEnabled===true,sessionPairingEnabled:provider==='waha'&&options.sessionPairingEnabled===true,numberedText:true,inboundMedia:['image/png','image/jpeg','image/webp','application/pdf'],maxUploadBytes:MAX_MEDIA,verifiedAgainst:'WAHA Core upstream HTTP contract; no live-phone verification',limitations:['WAHA é uma API não oficial: o número pode sofrer restrições.','WEBJS usa menus em texto numerado; listas interativas não são assumidas.','Mídia ausente no webhook exige reenvio. Vídeo não é aceito.','Confirmação HTTP não prova entrega no aparelho. Envios com resultado incerto não são repetidos automaticamente.']};
}
