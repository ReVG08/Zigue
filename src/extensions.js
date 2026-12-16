import { randomUUID } from 'node:crypto';

const copy = value => structuredClone(value);
const fail = message => { throw new Error(message); };
const now = () => new Date().toISOString();
const DEFAULT_VARIABLES = [
  {key:'empresa.nome',label:'Nome do negócio',value:'Meu negócio',unit:'',fallback:''},
  {key:'entrega.prazo_estimado',label:'Prazo estimado de entrega',value:'2',unit:'dias úteis',fallback:'a combinar'}
];
const BUSINESS_KEY = /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/;
const FIELD_REFERENCE = /^pedido\.campos\.([A-Za-z0-9_-]+)$/;
const KINDS = new Set(['delivery','pickup','deadline']);
const text = (value,limit=2000) => typeof value === 'string' ? value.slice(0,limit) : typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
const hasValue = value => value !== undefined && value !== null && value !== '';

export function initializeExtensions(state) {
  if (!state || typeof state !== 'object') fail('Estado de extensões inválido.');
  state.settings ||= {};
  if (typeof state.settings.agendaEnabled !== 'boolean') state.settings.agendaEnabled = false;
  state.settings.businessTimezone ||= 'America/Sao_Paulo';
  if (!Array.isArray(state.businessVariables)) state.businessVariables = copy(DEFAULT_VARIABLES);
  for (const variable of DEFAULT_VARIABLES) if (!state.businessVariables.some(v=>v.key===variable.key)) state.businessVariables.push(copy(variable));
  if (!Array.isArray(state.calendarEvents)) state.calendarEvents = [];
  return state;
}

function fieldsFrom(input) {
  if (Array.isArray(input)) return input;
  if (Array.isArray(input?.fields)) return input.fields;
  if (Array.isArray(input?.published?.fields)) return input.published.fields;
  return [];
}

function references(source) {
  if (typeof source !== 'string') fail('A mensagem precisa ser um texto.');
  if (source.length > 20000) fail('A mensagem excede 20.000 caracteres.');
  const found=[];
  const remainder=source.replace(/{{([\s\S]*?)}}/g,(token,content)=>{
    const key=content.trim();
    if (!BUSINESS_KEY.test(key) && !FIELD_REFERENCE.test(key)) fail(`Variável inválida: ${key.slice(0,100)}. Use um nome disponível no seletor.`);
    found.push({token,key}); return '';
  });
  if (remainder.includes('{{') || remainder.includes('}}')) fail('Há uma variável sem fechamento correto. Use {{nome.da_variavel}}.');
  return found;
}

function permittedField(field,key) {
  if (!field) fail(`Campo desconhecido na variável ${key}. Vincule um campo da versão do modelo.`);
  if (field.allowOutput !== true || field.sensitive === true) fail(`O campo ${field.label || field.id} não está autorizado para mensagens de saída.`);
}

export function validateTemplateReferences(state,source,modelFields) {
  const variables=state.businessVariables || DEFAULT_VARIABLES;
  for (const {key} of references(source)) {
    if (key==='pedido.numero' || key==='pedido.prazo_estimado') continue;
    const match=key.match(FIELD_REFERENCE);
    if (match) {
      permittedField(fieldsFrom(modelFields).find(f=>f.id===match[1]),key);
      continue;
    }
    if (!variables.some(v=>v.key===key)) fail(`Variável desconhecida: ${key}. Cadastre-a em Configurações.`);
  }
  return true;
}

function formatVariable(variable) {
  if (!variable) return null;
  const value=text(variable.value).trim();
  if (value) return [value,text(variable.unit,120).trim()].filter(Boolean).join(' ');
  const fallback=text(variable.fallback).trim();
  if (fallback) return fallback;
  fail(`A variável ${variable.key} está sem valor. Defina um valor ou uma alternativa em Configurações.`);
}

export function snapshotDeliveryEstimate(state) {
  return formatVariable((state.businessVariables || DEFAULT_VARIABLES).find(v=>v.key==='entrega.prazo_estimado'));
}

export function renderTemplate(state,source,{conversation,order}={}) {
  const currentOrder=order || (conversation?.orderId ? state.orders?.find(o=>o.id===conversation.orderId) : null);
  const fields=currentOrder?.templateSnapshot?.fields || [];
  validateTemplateReferences(state,source,fields);
  return source.replace(/{{([\s\S]*?)}}/g,(_,content)=>{
    const key=content.trim();
    if (key==='pedido.numero') {
      if (!hasValue(currentOrder?.number)) fail('A variável pedido.numero precisa de um pedido neste contexto.');
      return String(currentOrder.number);
    }
    if (key==='pedido.prazo_estimado') {
      if (!currentOrder) fail('A variável pedido.prazo_estimado precisa de um pedido neste contexto.');
      if (!hasValue(currentOrder.deliveryEstimate)) fail('O pedido ainda não tem uma previsão salva. Defina a previsão antes de usar esta variável.');
      return String(currentOrder.deliveryEstimate);
    }
    const match=key.match(FIELD_REFERENCE);
    if (match) {
      const field=fields.find(f=>f.id===match[1]);
      permittedField(field,key);
      const answers=currentOrder?.fieldValues;
      const answer=answers && Object.hasOwn(answers,field.id) ? answers[field.id] : null;
      const value=!answer?.skipped ? answer?.value : null;
      if (hasValue(value) && ['string','number','boolean'].includes(typeof value)) return String(value);
      if (hasValue(field.fallback)) return String(field.fallback);
      fail(`O campo ${field.label || field.id} ainda está sem resposta. Preencha-o antes de enviar esta mensagem.`);
    }
    return formatVariable((state.businessVariables || DEFAULT_VARIABLES).find(v=>v.key===key));
  });
}

function sanitizeVariable(variable) {
  if (!variable || typeof variable!=='object') fail('Variável inválida.');
  const key=text(variable.key,150).trim();
  if (!BUSINESS_KEY.test(key) || key.startsWith('pedido.')) fail('Use um nome de variável como empresa.nome, sem espaços. O prefixo pedido é reservado.');
  const normalized={key,label:text(variable.label,160).trim()||key,value:text(variable.value),unit:text(variable.unit,120),fallback:text(variable.fallback)};
  for (const value of [normalized.value,normalized.unit,normalized.fallback]) if (value.includes('{{') || value.includes('}}')) fail('Valores de variáveis devem ser literais; não inclua outras variáveis.');
  return normalized;
}

function timezone(value) {
  const candidate=text(value,100).trim();
  try {return new Intl.DateTimeFormat('pt-BR',{timeZone:candidate}).resolvedOptions().timeZone;}
  catch {fail('Fuso horário inválido. Use um fuso IANA, como America/Sao_Paulo.');}
}

function instant(value,label) {
  if (typeof value!=='string') fail(`Informe ${label} com data, hora e fuso explícito.`);
  const match=value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})$/);
  if (!match) fail(`Informe ${label} em formato ISO com fuso, por exemplo 2026-12-20T14:00:00-03:00.`);
  const [,year,month,day,hour,minute,second='0',,offset]=match;
  const y=Number(year),m=Number(month),d=Number(day),h=Number(hour),min=Number(minute),sec=Number(second);
  if (y<1000 || m<1 || m>12 || d<1 || d>new Date(Date.UTC(y,m,0)).getUTCDate() || h>23 || min>59 || sec>59) fail(`Data ou hora inválida em ${label}.`);
  if (offset!=='Z') {const offsetHour=Number(offset.slice(1,3)),offsetMinute=Number(offset.slice(4,6));if(offsetHour>14 || offsetMinute>59 || (offsetHour===14&&offsetMinute!==0)) fail(`Fuso numérico inválido em ${label}.`);}
  const ms=Date.parse(value);
  if (!Number.isFinite(ms)) fail(`Data ou hora inválida em ${label}.`);
  return {ms,iso:new Date(ms).toISOString()};
}

function updateOrderCalendarLinks(state,order) {
  const events=state.calendarEvents.filter(e=>e.orderId===order.id);
  order.calendarEventIds=events.map(e=>e.id);
  const active=events.filter(e=>e.status==='active');
  const delivery=active.find(e=>e.kind==='delivery') || active.find(e=>e.kind==='deadline');
  const pickup=active.find(e=>e.kind==='pickup');
  order.deliveryAt=delivery?.startAt || null;
  order.deliveryTimezone=delivery?.timezone || null;
  order.pickupAt=pickup?.startAt || null;
}

export function createExtensionAPI({getRawState,tx,snapshot}) {
  return {
    configureVariables(body) {
      return tx(()=>{
        const state=initializeExtensions(getRawState());
        if (!body || !Array.isArray(body.variables)) fail('Envie uma lista de variáveis.');
        const incoming=body.variables.map(sanitizeVariable),keys=new Set();
        for (const item of incoming) {if(keys.has(item.key)) fail(`A variável ${item.key} está repetida.`);keys.add(item.key);}
        const standards=DEFAULT_VARIABLES.filter(v=>!keys.has(v.key)).map(v=>copy(state.businessVariables.find(previous=>previous.key===v.key)||v));
        state.businessVariables=[...standards,...incoming];
        return snapshot();
      });
    },
    previewMessage(body) {
      const state=getRawState();
      if (!body || typeof body.text!=='string') fail('Escreva uma mensagem para visualizar.');
      const conversation=body.conversationId ? state.conversations?.find(c=>c.id===body.conversationId) : null;
      if (body.conversationId && !conversation) fail('Conversa não encontrada para a prévia.');
      const order=body.orderId ? state.orders?.find(o=>o.id===body.orderId) : null;
      if (body.orderId && !order) fail('Pedido não encontrado para a prévia.');
      if (order && conversation && order.conversationId!==conversation.id) fail('O pedido selecionado pertence a outra conversa.');
      return {text:renderTemplate(state,body.text,{conversation,order})};
    },
    saveCalendarEvent(body) {
      return tx(()=>{
        const state=initializeExtensions(getRawState());
        if (!state.settings.agendaEnabled) fail('Ative o módulo Agenda para criar ou editar eventos.');
        if (!body || typeof body!=='object') fail('Evento inválido.');
        const order=state.orders?.find(o=>o.id===body.orderId);
        if (!order) fail('Selecione um pedido existente para vincular o evento.');
        if (!KINDS.has(body.kind)) fail('Escolha entrega, retirada ou prazo para o evento.');
        let existing;
        if (body.id) {
          existing=state.calendarEvents.find(e=>e.id===body.id);
          if (!existing) fail('Evento não encontrado.');
          if (existing.orderId!==order.id) fail('O evento já pertence a outro pedido.');
          if (state.calendarEvents.some(e=>e.id!==existing.id&&e.orderId===order.id&&e.kind===body.kind)) fail('Já existe um evento desse tipo vinculado ao pedido. Edite o evento existente.');
        } else existing=state.calendarEvents.find(e=>e.orderId===order.id&&e.kind===body.kind);
        const start=instant(body.startAt,'o início');
        const end=body.endAt ? instant(body.endAt,'o fim') : {ms:start.ms+30*60000,iso:new Date(start.ms+30*60000).toISOString()};
        if (end.ms<=start.ms) fail('O fim do evento deve ser depois do início.');
        const zone=timezone(body.timezone || state.settings.businessTimezone);
        const resource=text(body.resource || existing?.resource || 'entregas',120).trim();
        if (!resource || /[\x00-\x1f]/.test(resource)) fail('Informe um recurso válido para verificar a disponibilidade.');
        const collision=state.calendarEvents.find(e=>e.status==='active'&&e.id!==existing?.id&&e.resource===resource&&Date.parse(e.startAt)<end.ms&&Date.parse(e.endAt)>start.ms);
        if (collision) fail(`O recurso ${resource} já tem um evento nesse horário. Escolha outro horário ou recurso.`);
        const labels={delivery:'Entrega',pickup:'Retirada',deadline:'Prazo'};
        const title=text(body.title,200).trim() || `${labels[body.kind]} do pedido #${order.number}`;
        const values={orderId:order.id,title,kind:body.kind,startAt:start.iso,endAt:end.iso,timezone:zone,resource,status:'active'};
        if (existing && Object.entries(values).every(([key,value])=>existing[key]===value)) return snapshot();
        const at=now();
        const event=existing ? Object.assign(existing,values,{updatedAt:at}) : {id:randomUUID(),...values,createdAt:at,updatedAt:at};
        if (!existing) state.calendarEvents.push(event);
        updateOrderCalendarLinks(state,order);order.updatedAt=at;
        order.timeline ||= [];order.timeline.push({text:`${existing?'Evento atualizado':'Evento criado'}: ${labels[body.kind]}, ${start.iso} (${zone}).`,at});
        return snapshot();
      });
    },
    cancelCalendarEvent(id) {
      return tx(()=>{
        const state=initializeExtensions(getRawState());
        if (!state.settings.agendaEnabled) fail('Ative o módulo Agenda para cancelar eventos.');
        const event=state.calendarEvents.find(e=>e.id===id);
        if (!event) fail('Evento não encontrado.');
        if (event.status==='cancelled') return snapshot();
        event.status='cancelled';event.updatedAt=now();
        const order=state.orders?.find(o=>o.id===event.orderId);
        if (order) {updateOrderCalendarLinks(state,order);order.updatedAt=event.updatedAt;order.timeline ||= [];order.timeline.push({text:'Evento de agenda cancelado; o histórico foi preservado.',at:event.updatedAt});}
        return snapshot();
      });
    }
  };
}
