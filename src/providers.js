import { createHmac, timingSafeEqual } from 'node:crypto';
import { MAX_MEDIA, validateMedia } from './media.js';
export const mockProvider = {
  name:'mock',
  verifyWebhook(){return false;},
  normalizeInbound(event){return {...event,provider:'mock'};},
  async sendText(reply={}){if(reply.simulateFailure)throw new Error('Falha simulada de envio. Tente novamente com a mesma solicitação.');return {simulated:true,confirmed:true,id:'mock:'+reply.idempotencyKey};}
};
export function createWahaProvider({baseUrl,apiKey,secret,session='default',fetchImpl=fetch}) {
  const base=baseUrl ? new URL(baseUrl) : null;
  if(base && (!['http:','https:'].includes(base.protocol)||base.username||base.password)) throw new Error('WAHA_URL inválida.');
  return {
    name:'waha',
    verifyWebhook(raw,headers) {
      if(!secret || secret.length<32 || headers['x-webhook-hmac-algorithm']!=='sha512') return false;
      const actual=headers['x-webhook-hmac']; if(typeof actual!=='string'|| !/^[a-f0-9]{128}$/i.test(actual)) return false;
      const expected=createHmac('sha512',secret).update(raw).digest();
      return timingSafeEqual(expected,Buffer.from(actual,'hex'));
    },
    normalizeInbound(envelope) {
      const p=envelope?.payload;
      if(envelope?.event!=='message'||envelope.session!==session||!p||p.fromMe!==false) return null;
      if(typeof p.from!=='string'||!/^\d+(?:@c\.us|@s\.whatsapp\.net|@lid)$/.test(p.from)) return null;
      if(typeof p.id!=='string'||!p.id.length||p.id.length>300) throw new Error('Evento WAHA sem identificador válido.');
      return {provider:'waha',eventId:session+':'+p.id,contactId:p.from,name:p.from.split('@')[0],text:typeof p.body==='string'?p.body.slice(0,20000):'',timestamp:p.timestamp,mediaUnavailable:!!p.hasMedia&&!p.media?.url,mediaLocator:p.hasMedia?p.media:null};
    },
    async downloadMedia(locator) {
      if(!base||!apiKey||!locator?.url) return null;
      const url=new URL(locator.url,base);
      if(url.origin!==base.origin||!url.pathname.startsWith('/api/files/')||decodeURIComponent(url.pathname).split('/').some(p=>p==='..'||p==='.')||url.username||url.password) throw new Error('Local de mídia WAHA não permitido.');
      const response=await fetchImpl(url,{headers:{'X-Api-Key':apiKey},redirect:'error',signal:AbortSignal.timeout(8000)});
      if(!response.ok) throw new Error('Download WAHA indisponível.');
      if(Number(response.headers.get('content-length'))>MAX_MEDIA) throw new Error('Mídia WAHA acima de 5 MB.');
      let size=0;const chunks=[];
      for await (const chunk of response.body) {size+=chunk.length;if(size>MAX_MEDIA){throw new Error('Mídia WAHA acima de 5 MB.');}chunks.push(chunk);}
      const buffer=Buffer.concat(chunks); const mime=String(locator.mimetype||response.headers.get('content-type')||'').split(';')[0].toLowerCase();
      validateMedia(buffer,mime);
      return {buffer,mime,name:String(locator.filename||'anexo')};
    },
    async sendText(){throw new Error('Envio real desativado nesta versão. Respostas ficam no histórico local.');}
  };
}
export function providerCapabilities(provider='mock') {
  return {provider,engine:provider==='waha'?'WEBJS':null,outboundEnabled:false,sessionPairingEnabled:false,numberedText:true,inboundMedia:['image/png','image/jpeg','image/webp','application/pdf'],maxUploadBytes:MAX_MEDIA,verifiedAgainst:'Documentação WAHA Core 2026.6.1 ou posterior; sem teste com telefone',limitations:['Envio e pareamento reais estão desativados.','WAHA é uma API não oficial: o número pode sofrer restrições.','WEBJS usa menus em texto numerado; listas interativas não são assumidas.','Mídia ausente no webhook exige reenvio. Vídeo não é aceito.']};
}
