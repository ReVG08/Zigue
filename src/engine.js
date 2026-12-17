import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { initializeExtensions, renderTemplate, validateTemplateReferences, snapshotDeliveryEstimate, createExtensionAPI } from './extensions.js';
import { ensureSchedulerState, createScheduler } from './scheduler.js';

const FIELD_TYPES = new Set(['menu','yesno','text','longtext','number','image','attachment']);
const TYPES = new Set([...FIELD_TYPES,'message','end','human','order_start','order_save','order_finish','order','trigger','resume','ask']);
const AUTOMATIC = new Set(['message','order_start','order_save','order_finish','resume']);
const STATUSES = new Set(['collecting','waiting','ready','processing','done','cancelled']);
const STATUS_LABELS = {collecting:'Em coleta',waiting:'Aguardando retorno',ready:'Pronto',processing:'Em atendimento',done:'Concluído',cancelled:'Cancelado'};
const copy = value => JSON.parse(JSON.stringify(value));
const now = () => new Date().toISOString();
const fail = message => { throw new Error(message); };
const text = (value,max=20000) => typeof value === 'string' ? value.slice(0,max) : '';
const normalizeMatch = value => String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
const validId = value => typeof value==='string' && /^[\w-]{1,100}$/.test(value) && !['__proto__','prototype','constructor'].includes(value);
const option = (value,label,next) => ({value,label,...(next?{next}:{})});
const node = (id,type,prompt,next,extra={}) => ({id,type,label:id,prompt,next,required:true,capture:true,...extra});
const field = (id,label,type,required=true,extra={}) => ({id,label,type,required,instructions:'',conditional:null,options:[],...extra});

export function seedOrderTemplates() {
  const at=now();
  const pet={fields:[field('product','Produto','menu',true,{options:[option('1','Placa com foto'),option('2','Quadro com foto')]}),field('photo','Foto do pet','image'),field('inscription','Texto da gravação','longtext',false),field('quantity','Quantidade','number',true,{min:1,max:20}),field('confirmation','Confirmação','yesno')]};
  const flowers={fields:[field('flower','Flor','menu',true,{options:[option('1','Rosas'),option('2','Girassóis'),option('3','Orquídeas')]}),field('letter_choice','Adicionar cartinha','yesno'),field('letter_text','Cartinha','longtext',true,{conditional:{fieldId:'letter_choice',operator:'equals',value:'1'}}),field('image_choice','Adicionar imagem','yesno'),field('couple_image','Imagem da cartinha','image',false,{conditional:{fieldId:'image_choice',operator:'equals',value:'1'}}),field('confirmation','Confirmação','yesno')]};
  return [{id:'pet-order',name:'Gravação personalizada',description:'Produto, foto, texto opcional, quantidade e confirmação.',draft:pet,published:copy(pet),version:1,updatedAt:at},{id:'flower-order',name:'Flores e cartinha',description:'Flor, cartinha e imagem opcionais, com confirmação.',draft:flowers,published:copy(flowers),version:1,updatedAt:at}];
}

export function seedFlows() {
  const confirmation=(yes,no)=>({label:'Confirmar pedido',options:[option('1','Sim, confirmar',yes),option('2','Não, cancelar',no)]});
  const pet={start:'menu',nodes:[
    node('menu','menu','Olá! Bem-vindo ao Ateliê Pet. Como podemos ajudar?',null,{label:'Atendimento',options:[option('1','Ver preços','prices'),option('2','Contratar uma gravação','start'),option('3','Falar com uma pessoa','support')]}),
    node('prices','message','Placa: R$ 40. Quadro: R$ 80. Valores fictícios para simulação.','prices_end',{label:'Tabela de preços'}),
    node('prices_end','end','Quando quiser contratar, envie uma nova mensagem.',null,{label:'Fim da consulta'}),
    node('support','human','Uma pessoa continuará seu atendimento por aqui.',null,{label:'Atendimento humano'}),
    node('start','order_start','','product',{label:'Abrir contratação'}),
    node('product','menu','Qual gravação você quer?',null,{label:'Produto',options:[option('1','Placa com foto','photo'),option('2','Quadro com foto','photo')]}),
    node('photo','order','Envie uma foto do seu pet.','authorization',{label:'Foto do pet',responseType:'image'}),
    node('authorization','order','Envie a autorização em PDF para usar a foto nesta gravação.','inscription_choice',{label:'Documento de autorização',responseType:'document'}),
    node('inscription_choice','yesno','Quer adicionar um texto à gravação?',null,{label:'Adicionar texto',options:[option('1','Sim','inscription'),option('2','Não','confirmation')]}),
    node('inscription','order','Que texto você quer junto da foto?','confirmation',{label:'Texto da gravação',responseType:'message'}),
    node('confirmation','yesno','Você confirma o pedido com os dados enviados?',null,confirmation('finish','cancel')),
    node('finish','order_finish','','end',{label:'Finalizar pedido'}),
    node('cancel','order_finish','','cancel_end',{label:'Cancelar pedido',status:'cancelled'}),
    node('end','end','Pedido confirmado! Foto, autorização e texto foram reunidos em um único pedido.',null,{label:'Pedido confirmado'}),
    node('cancel_end','end','Contratação encerrada sem confirmação. Envie outra mensagem para recomeçar.',null,{label:'Pedido cancelado'})
  ]};
  const flowers={start:'menu',nodes:[
    node('menu','menu','Olá! Bem-vindo à Floricultura Jardim. O que você deseja?',null,{label:'Atendimento',options:[option('1','Consultar preços','prices'),option('2','Comprar flores','start'),option('3','Falar com uma pessoa','support')]}),
    node('prices','message','Rosas: R$ 60. Girassóis: R$ 50. Orquídeas: R$ 90. Valores fictícios.','prices_end',{label:'Tabela de preços'}),
    node('prices_end','end','Envie uma nova mensagem quando quiser comprar.',null,{label:'Fim da consulta'}),
    node('support','human','Uma pessoa continuará seu atendimento por aqui.',null,{label:'Atendimento humano'}),
    node('start','order_start','','flower',{label:'Abrir contratação'}),
    node('flower','menu','Qual flor você escolhe?',null,{label:'Flor',options:[option('1','Rosas','letter_choice'),option('2','Girassóis','letter_choice'),option('3','Orquídeas','letter_choice')]}),
    node('letter_choice','yesno','Você gostaria de adicionar uma cartinha?',null,{label:'Adicionar cartinha',options:[option('1','Sim','letter_text'),option('2','Não','image_choice')]}),
    node('letter_text','order','Escreva o texto da sua cartinha.','image_choice',{label:'Cartinha',responseType:'message'}),
    node('image_choice','yesno','Quer adicionar uma imagem de vocês à cartinha?',null,{label:'Adicionar imagem',options:[option('1','Sim','couple_image'),option('2','Não','confirmation')]}),
    node('couple_image','order','Envie a imagem para a cartinha.','confirmation',{label:'Imagem da cartinha',responseType:'image'}),
    node('confirmation','yesno','Você confirma a compra com essas escolhas?',null,confirmation('finish','cancel')),
    node('finish','order_finish','','end',{label:'Finalizar pedido'}),
    node('cancel','order_finish','','cancel_end',{label:'Cancelar pedido',status:'cancelled'}),
    node('end','end','Pedido confirmado! Flores, cartinha e imagem estão reunidos no mesmo pedido.',null,{label:'Pedido confirmado'}),
    node('cancel_end','end','Contratação encerrada sem confirmação. Envie outra mensagem para recomeçar.',null,{label:'Pedido cancelado'})
  ]};
  const at=now();
  return [{id:'pet',name:'Gravação de foto de pet',draft:pet,published:copy(pet),publishedTemplates:{},version:1,updatedAt:at},{id:'flowers',name:'Floricultura com cartinha',draft:flowers,published:copy(flowers),publishedTemplates:{},version:1,updatedAt:at}];
}

function sanitizeOptions(options,withNext=false) {
  return Array.isArray(options) ? options.map(o=>({value:text(String(o.value??''),30),label:text(o.label,300),...(withNext?{next:text(o.next,100)||null}:{})})) : [];
}
function limits(item,input) {
  for(const key of ['min','max']) if(input[key]!==undefined && input[key]!=='' && Number.isFinite(Number(input[key]))) item[key]=Number(input[key]);
  if(item.min!==undefined && item.max!==undefined && item.min>item.max) fail(`O mínimo é maior que o máximo em ${item.label}.`);
  return item;
}
function sanitizeTemplate(draft,strict=false) {
  if(!draft || !Array.isArray(draft.fields)) fail('O modelo precisa conter uma lista de campos.');
  const ids=new Set();
  const fields=draft.fields.map(f=>{
    if(!f || !validId(f.id) || ids.has(f.id)) fail('Cada campo precisa de um identificador único.');
    if(!FIELD_TYPES.has(f.type)) fail(`Tipo inválido no campo ${f.id}.`);
    const raw=f.conditional||f.condition;
    const conditional=raw ? {fieldId:text(raw.fieldId,100),operator:raw.operator||'equals',value:raw.value??''} : null;
    if(conditional && (!['equals','not_equals','present'].includes(conditional.operator) || (strict && !ids.has(conditional.fieldId)))) fail(`A condição de ${f.label||f.id} deve referenciar um campo anterior.`);
    ids.add(f.id);
    const item=limits({id:f.id,label:text(f.label||f.id,200),type:f.type,required:f.required!==false,instructions:text(f.instructions,2000),options:sanitizeOptions(f.options),conditional,sensitive:f.sensitive===true,allowOutput:f.allowOutput===true&&f.sensitive!==true},f);
    if(item.type==='yesno' && !item.options.length) item.options=[option('1','Sim'),option('2','Não')];
    if(strict && !item.label.trim()) fail('Dê um nome a cada campo.');
    if(strict && ['menu','yesno'].includes(item.type)) validateOptions(item.options,item.label);
    return item;
  });
  return {fields};
}
function validateOptions(options,label) {
  if(!options.length) fail(`Adicione opções em ${label}.`);
  const values=new Set();
  for(const o of options) {if(!/^\d+$/.test(o.value)||values.has(o.value)||!o.label.trim()) fail(`Use opções numéricas únicas com texto em ${label}.`);values.add(o.value);}
}
function sanitizeDraft(draft) {
  if(!draft || !Array.isArray(draft.nodes)) fail('O fluxo precisa conter uma lista de etapas.');
  const ids=new Set();
  const nodes=draft.nodes.map(n=>{
    if(!n||!validId(n.id)||ids.has(n.id)) fail('Cada etapa precisa de um identificador único.');
    if(!TYPES.has(n.type)) fail(`Tipo inválido na etapa ${n.id}.`);ids.add(n.id);
    return limits({id:n.id,type:n.type,label:text(n.label||n.id,200),prompt:text(n.prompt),required:n.required!==false,field:text(n.field||n.label||n.id,200),capture:n.capture!==false,orderStart:!!n.orderStart,orderFinish:!!n.orderFinish,next:text(n.next,100)||null,options:sanitizeOptions(n.options,true),invalidPrompt:text(n.invalidPrompt,2000),templateId:text(n.templateId,100),fieldId:text(n.fieldId,100),sourceNodeId:text(n.sourceNodeId,100),status:n.status==='cancelled'?'cancelled':'ready',responseType:['message','image','document'].includes(n.responseType)?n.responseType:'message',matchText:text(n.matchText,500),matchMode:n.matchMode==='phrase'?'phrase':'exact',priority:Number.isFinite(Number(n.priority))?Number(n.priority):0,enabled:n.enabled===true,afterFinish:text(n.afterFinish,100)||null,sendMode:n.sendMode==='delay'?'delay':'now',delayMinutes:Number.isFinite(Number(n.delayMinutes))?Math.max(0,Number(n.delayMinutes)):0,steps:Array.isArray(n.steps)?n.steps.map(step=>({id:validId(step.id)?step.id:randomUUID(),label:text(step.label,200),prompt:text(step.prompt),responseType:['message','image','document'].includes(step.responseType)?step.responseType:'message'})):[],...(Number.isFinite(n.position?.x)&&Number.isFinite(n.position?.y)?{position:{x:n.position.x,y:n.position.y}}:{})},n);
  });
  const edges=Array.isArray(draft.edges)?draft.edges.map(e=>({id:validId(e.id)?e.id:randomUUID(),source:text(e.source,100),target:text(e.target,100),...(e.sourcePort==='afterFinish'||e.sourceHandle==='afterFinish'?{sourcePort:'afterFinish'}:{}),condition:e.condition?.type==='exact'?{type:'exact',value:text(String(e.condition.value??''),500)}:{type:'always'}})):[];
  for(const n of nodes){const outgoing=edges.filter(e=>e.source===n.id&&e.sourcePort!=='afterFinish');const after=edges.find(e=>e.source===n.id&&e.sourcePort==='afterFinish');if(after)n.afterFinish=after.target;if(!outgoing.length)continue;const fallback=outgoing.find(e=>e.condition.type==='always');n.next=fallback?.target||null;if(['ask','menu','yesno'].includes(n.type))n.options=outgoing.filter(e=>e.condition.type==='exact').map(e=>({value:e.condition.value,label:n.options.find(o=>o.value===e.condition.value)?.label||e.condition.value,next:e.target}));}
  return {start:text(draft.start,100)||nodes[0]?.id||'',nodes,edges};
}

export function validateFlow(draft,templates) {
  const result=sanitizeDraft(draft), map=new Map(result.nodes.map(n=>[n.id,n]));
  if(!map.has(result.start)) fail('Escolha uma etapa inicial existente.');
  for(const n of result.nodes) {
    if(!n.prompt.trim() && !['end','order_start','order_save','order_finish','trigger','resume'].includes(n.type)&&!(n.type==='order'&&n.steps.length)) fail(`Escreva a mensagem da etapa ${n.label}.`);
    if(n.type==='order'&&n.steps.length){const ids=new Set();for(const step of n.steps){if(!step.prompt.trim()||!step.label.trim())fail('Escreva a pergunta e o nome de cada campo do pedido.');if(ids.has(step.id))fail('Cada pergunta do pedido precisa ter um identificador único.');ids.add(step.id);}}
    if(n.type==='ask'){const values=new Set();for(const o of n.options){const normalized=normalizeMatch(o.value);if(!normalized||values.has(normalized))fail('Use condições exatas distintas em Perguntar.');values.add(normalized);if(!map.has(o.next))fail('Conecte cada condição a uma etapa existente.');}if(!n.options.length&&!map.has(n.next))fail('Conecte Perguntar a uma etapa de destino.');}
    else if(n.type==='menu'||n.type==='yesno') {
      validateOptions(n.options,n.label);
      if(n.type==='yesno' && (n.options.length!==2||!n.options.some(o=>o.value==='1')||!n.options.some(o=>o.value==='2'))) fail(`Sim/não precisa das opções 1 e 2 em ${n.label}.`);
      for(const o of n.options) if(!map.has(o.next)) fail(`Escolha o destino da opção ${o.value} em ${n.label}.`);
    } else if(!['end','human'].includes(n.type)&&!map.has(n.next)) fail(`Escolha a próxima etapa de ${n.label}.`);
    if(n.required===false&&['menu','yesno'].includes(n.type)&&!map.has(n.next)) fail(`Escolha o destino ao pular ${n.label}.`);
    if(n.type.startsWith('order_')) {
      if(n.type==='order_save'&&!validId(n.templateId)) fail(`Selecione um modelo em ${n.label}.`);
      const template=templates?.find(t=>t.id===n.templateId);
      if(n.templateId && templates && !template?.published) fail(`Publique o modelo de ${n.label} antes de publicar o fluxo.`);
      if(n.type==='order_save') {
        if(!validId(n.fieldId) || (template&&!template.published.fields.some(f=>f.id===n.fieldId))) fail(`Selecione um campo existente em ${n.label}.`);
        if(n.sourceNodeId && !FIELD_TYPES.has(map.get(n.sourceNodeId)?.type)) fail(`Selecione uma pergunta como origem em ${n.label}.`);
      }
    }
  }
  for(const n of result.nodes){if(n.afterFinish&&!map.has(n.afterFinish))fail('A saída Após finalizar pedido precisa apontar para uma etapa existente.');if(n.sendMode==='delay'&&(n.type!=='message'||n.delayMinutes<=0||n.delayMinutes>525600))fail('Configure um atraso de mensagem entre 0 e 525.600 minutos.');}
  for(const edge of result.edges){if(!map.has(edge.source)||!map.has(edge.target))fail('As conexões precisam apontar para etapas existentes.');if(edge.condition.type==='exact'&&!['ask','menu','yesno'].includes(map.get(edge.source).type))fail('Condições exatas devem sair de uma pergunta.');}
  if(map.get(result.start).type==='trigger')fail('Um gatilho não pode ser a etapa inicial.');
  const incoming=new Set(result.nodes.flatMap(n=>[n.next,n.afterFinish,...n.options.map(o=>o.next)]).filter(Boolean));
  for(const n of result.nodes.filter(n=>n.type==='trigger')){
    if(incoming.has(n.id))fail('Gatilhos são entradas globais e não recebem conexões.');
    if(!normalizeMatch(n.matchText))fail('Escreva o texto de correspondência do gatilho.');
    if(n.enabled&&n.matchMode==='exact'&&/^\d+$/.test(normalizeMatch(n.matchText))&&result.nodes.some(q=>['ask','menu','yesno'].includes(q.type)&&q.options.some(o=>normalizeMatch(o.value)===normalizeMatch(n.matchText))))fail('O gatilho exato conflita com uma opção numérica local. Desative-o ou altere a opção.');
  }
  for(const first of result.nodes) {const visited=new Set();let n=first;while(AUTOMATIC.has(n?.type)){if(visited.has(n.id))fail('Há um ciclo de etapas automáticas. Conecte-o a uma pergunta ou a um fim.');visited.add(n.id);n=map.get(n.next);}}
  const reached=new Set(),pending=[result.start,...result.nodes.filter(n=>n.type==='trigger').map(n=>n.id)];
  while(pending.length){const id=pending.pop();if(reached.has(id))continue;reached.add(id);const n=map.get(id);for(const dest of ['ask','menu','yesno'].includes(n.type)?[...n.options.map(o=>o.next),...((n.required===false||n.type==='ask')?[n.next]:[])]:[n.next])if(map.has(dest))pending.push(dest);if(n.afterFinish)pending.push(n.afterFinish);}
  if(reached.size!==result.nodes.length)fail('Todas as etapas precisam estar conectadas à etapa inicial.');
  return result;
}

function parseAnswer(question,event) {
  const body=text(event.text).trim();
  if(question.required===false && /^pular$/i.test(body)) return {valid:true,value:null,skipped:true,next:question.next};
  if(question.type==='ask'){if(!body)return {valid:false};const selected=question.options.find(o=>normalizeMatch(o.value)===normalizeMatch(body));return selected?{valid:true,value:body,option:selected.value,next:selected.next}:question.next?{valid:true,value:body,next:question.next}:{valid:false};}
  if(['menu','yesno'].includes(question.type)) {
    let value=body;
    if(question.type==='yesno'){if(/^(sim|s|yes)$/i.test(body))value='1';if(/^(n[aã]o|n|no)$/i.test(body))value='2';}
    const options=question.options?.length?question.options:question.type==='yesno'?[option('1','Sim'),option('2','Não')]:[];
    const selected=options.find(o=>o.value===value);
    return selected?{valid:true,value:selected.label,option:selected.value,next:selected.next||question.next}:{valid:false};
  }
  if(['text','longtext'].includes(question.type))return body?{valid:true,value:body,next:question.next}:{valid:false};
  if(question.type==='number'){
    if(!/^-?\d+(?:[.,]\d+)?$/.test(body))return {valid:false};const value=Number(body.replace(',','.'));
    if(!Number.isFinite(value)||(question.min!==undefined&&value<question.min)||(question.max!==undefined&&value>question.max))return {valid:false};
    return {valid:true,value,next:question.next};
  }
  if(['image','attachment'].includes(question.type)) {
    if(!event.media || (question.type==='image'&&!/^image\/(png|jpeg|webp)$/.test(event.media.mime)))return {valid:false};
    return {valid:true,value:body||event.media.name||'Anexo',caption:body,media:copy(event.media),next:question.next};
  }
  return {valid:false};
}
function activeField(f,values) {
  if(!f.conditional)return true;const answer=values[f.conditional.fieldId];const candidate=answer?.option??answer?.value;
  if(f.conditional.operator==='present')return answer!=null&&!answer.skipped&&candidate!==null&&candidate!=='';
  const equal=String(candidate??'')===String(f.conditional.value??'');return f.conditional.operator==='not_equals'?!equal:equal;
}
function orderFields(order) {
  return (order.templateSnapshot?.fields||[]).map(f=>{
    const answer=order.fieldValues?.[f.id],active=activeField(f,order.fieldValues||{});
    const filled=!!answer&&!answer.skipped&&parseAnswer({...f,required:true},{text:answer.option??String(answer.value??''),media:answer.media}).valid;
    return {...copy(f),active,filled,value:answer?.value??null,caption:answer?.caption||'',option:answer?.option,media:answer?.media||null};
  });
}

export function createEngine({dbPath=':memory:',now:clock=()=>Date.now(),externalDelivery=false}={}) {
  if(dbPath!==':memory:')mkdirSync(dirname(dbPath),{recursive:true,mode:0o700});
  const db=new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS events (provider TEXT NOT NULL,event_id TEXT NOT NULL,received_at TEXT NOT NULL,PRIMARY KEY(provider,event_id));');
  const stored=db.prepare('SELECT value FROM state WHERE id=1').get();
  let state=stored?JSON.parse(stored.value):{schemaVersion:2,flows:seedFlows(),orderTemplates:seedOrderTemplates(),conversations:[],orders:[],settings:{ordersEnabled:true,defaultFlowId:'pet'},nextOrderNumber:1};
  if(!state.schemaVersion){state.orderTemplates=seedOrderTemplates();state.flows=state.flows.map(f=>['pet','flowers'].includes(f.id)&&f.version===1?seedFlows().find(s=>s.id===f.id):f);state.schemaVersion=2;}
  initializeExtensions(state);ensureSchedulerState(state);state.settings.returnMode||='continue';state.auditEvents||=[];let scheduler;
  const persist=()=>db.prepare('INSERT INTO state(id,value) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value').run(JSON.stringify(state));persist();
  const getFlow=id=>state.flows.find(f=>f.id===id)||fail('Fluxo não encontrado.');
  const getTemplate=id=>state.orderTemplates.find(t=>t.id===id)||fail('Modelo de pedido não encontrado.');
  const getConversation=id=>state.conversations.find(c=>c.id===id)||fail('Conversa não encontrada.');
  const getOrder=id=>state.orders.find(o=>o.id===id)||fail('Pedido não encontrado.');
  const currentNode=c=>c.flowSnapshot.nodes.find(n=>n.id===c.nodeId);
  const currentOrder=c=>c.orderId&&state.orders.find(o=>o.id===c.orderId);
  const timeline=(o,message)=>{o.timeline.push({text:message,at:now()});o.updatedAt=now();};
  const addMessage=(c,direction,body,media=null,sourceTimestamp=null,contextOrder=undefined)=>{const m={id:randomUUID(),direction,text:direction==='out'?renderTemplate(state,body,{conversation:c,order:contextOrder===undefined?currentOrder(c):contextOrder}):body,media:media?copy(media):null,createdAt:now(),runId:c.runId};if(sourceTimestamp)m.sourceTimestamp=sourceTimestamp;c.messages.push(m);c.updatedAt=m.createdAt;return m;};
  const snapshot=()=>{
    const result=copy(state);delete result.nextOrderNumber;delete result.schemaVersion;
    for(const c of result.conversations){delete c.flowSnapshot;delete c.templateSnapshots;delete c.lastAnswer;}
    for(const o of result.orders){const c=state.conversations.find(c=>c.id===o.conversationId);o.messages=copy(c?.messages.filter(m=>m.runId===o.runId)||[]);o.queuePosition=o.number;o.fields=orderFields(o);o.missingFields=o.fields.filter(f=>f.active&&f.required&&!f.filled).map(f=>({id:f.id,label:f.label}));}
    return result;
  };
  const tx=fn=>{const before=copy(state);db.exec('BEGIN IMMEDIATE');try{const result=fn();persist();db.exec('COMMIT');return result;}catch(error){state=before;db.exec('ROLLBACK');throw error;}};
  const prompt=q=>{let body=q.prompt;if(['menu','yesno'].includes(q.type)){const options=q.options?.length?q.options:[option('1','Sim'),option('2','Não')];body+='\n\n'+options.map(o=>`${o.value}. ${o.label}`).join('\n');}if(FIELD_TYPES.has(q.type)&&q.required===false&&!/pular/i.test(body))body+='\nOpcional: responda pular para continuar sem preencher.';return body;};
  const recover=(c,q)=>{const help=q.invalidPrompt||(['menu','yesno'].includes(q.type)?'Resposta inválida. Envie um dos números indicados.':q.type==='number'?`Envie um número válido${q.min!==undefined?`, mínimo ${q.min}`:''}${q.max!==undefined?`, máximo ${q.max}`:''}.`:q.type==='image'?'Envie uma imagem PNG, JPEG ou WEBP.':q.type==='attachment'?'Envie um anexo permitido (PNG, JPEG, WEBP ou PDF).':'Envie uma resposta em texto.');addMessage(c,'out',`${help}\n\n${prompt(q)}`);};
  const reserve=(c,templateId)=>{
    if(!state.settings.ordersEnabled)return;const existing=currentOrder(c);if(existing&&!['done','cancelled'].includes(existing.status))return;if(existing){c.orderId=null;c.runId=randomUUID();c.answers=[];c.lastAnswer=null;c.orderNodeId=null;c.orderStepIndex=0;}
    const referenced=c.templateSnapshots?.[templateId]||(templateId?getTemplate(templateId):null);
    if(templateId&&!referenced?.published)fail('O modelo de pedido precisa estar publicado.');
    const at=now(),o={id:randomUUID(),number:state.nextOrderNumber++,conversationId:c.id,contactName:c.name,flowName:c.flowName,flowVersion:c.flowVersion,flowSnapshot:copy(c.flowSnapshot),templateId:referenced?.id||null,templateVersion:referenced?.version||0,templateSnapshot:referenced?copy(referenced.published):{fields:[]},simple:!templateId,afterFinish:currentNode(c)?.afterFinish||null,fieldValues:{},attachments:[],deliveryEstimate:snapshotDeliveryEstimate(state),status:'collecting',answers:copy(c.answers),timeline:[{text:'Posição reservada na entrada da contratação.',at}],createdAt:at,updatedAt:at,runId:c.runId,awaitingReply:true,responsible:'',variant:''};state.orders.push(o);c.orderId=o.id;
  };
  const requiredMissing=o=>orderFields(o).filter(f=>f.active&&f.required&&!f.filled);
  const finalize=(c,n)=>{
    const o=currentOrder(c);if(!o)return true;
    if(n.templateId&&n.templateId!==o.templateId)fail('O pedido aberto usa outro modelo.');
    const missing=n.status==='cancelled'?[]:requiredMissing(o);
    if(missing.length){o.status='waiting';o.awaitingReply=true;c.blockedFinish=n.id;c.paused=true;addMessage(c,'out',`Ainda faltam campos obrigatórios: ${missing.map(f=>f.label).join(', ')}. O atendimento foi pausado para completar os dados.`);timeline(o,'Finalização aguardando campos obrigatórios.');return false;}
    o.status=n.status==='cancelled'?'cancelled':'ready';o.awaitingReply=false;timeline(o,o.status==='ready'?'Coleta e confirmação finalizadas. Pedido pronto para atendimento.':'Pedido cancelado sem confirmação.');c.blockedFinish=null;return true;
  };
  const saveField=(c,n)=>{
    const o=currentOrder(c);if(!o)return;
    if(o.templateId!==n.templateId)fail('O campo pertence a outro modelo de pedido.');
    const target=o.templateSnapshot.fields.find(f=>f.id===n.fieldId);if(!target)fail('Campo não encontrado na versão do pedido.');
    const answer=n.sourceNodeId?[...c.answers].reverse().find(a=>a.nodeId===n.sourceNodeId):c.lastAnswer;
    if(answer)o.fieldValues[n.fieldId]=copy(answer);
    o.updatedAt=now();
  };
  const orderQuestion=(c,n)=>{
    if(n.steps?.length){if(c.orderNodeId!==n.id){c.orderNodeId=n.id;c.orderStepIndex=0;}if(state.settings.ordersEnabled){reserve(c,null);c.orderNodeId=n.id;const o=currentOrder(c);if(o&&n.afterFinish)o.afterFinish=n.afterFinish;if(o?.simple)for(const step of n.steps)if(!o.templateSnapshot.fields.some(f=>f.id===step.id))o.templateSnapshot.fields.push({id:step.id,label:step.label,type:step.responseType==='image'?'image':step.responseType==='document'?'attachment':'text',responseType:step.responseType,required:true,instructions:step.prompt,options:[],conditional:null,source:{flowId:c.flowId,flowVersion:c.flowVersion,nodeId:n.id,stepId:step.id}});}const step=n.steps[c.orderStepIndex||0];return {...step,field:step.label,type:step.responseType==='image'?'image':step.responseType==='document'?'attachment':'text',required:true,next:n.next,orderNodeId:n.id,stepId:step.id,capture:true};}

    if(state.settings.ordersEnabled){reserve(c,null);const o=currentOrder(c);if(o&&n.afterFinish)o.afterFinish=n.afterFinish;if(o?.simple&&!o.templateSnapshot.fields.some(f=>f.id===n.id))o.templateSnapshot.fields.push({id:n.id,label:n.label,type:n.responseType==='image'?'image':n.responseType==='document'?'attachment':'text',responseType:n.responseType,required:n.required!==false,instructions:n.prompt,options:[],conditional:null,source:{flowId:c.flowId,flowVersion:c.flowVersion,nodeId:n.id}});}
    return {...n,type:n.responseType==='image'?'image':n.responseType==='document'?'attachment':'text'};
  };
  const restoreSuspension=c=>{if(!c.suspended)return false;const saved=c.suspended;Object.assign(c,{nodeId:saved.nodeId,orderId:saved.orderId,clarification:saved.clarification,completed:saved.completed,orderNodeId:saved.orderNodeId,orderStepIndex:saved.orderStepIndex,paused:false,suspended:null,diversionComplete:false});return true;};
  const matchTrigger=(c,event)=>{if(c.paused)return null;const value=normalizeMatch(event.text);if(!value)return null;return c.flowSnapshot.nodes.filter(n=>n.type==='trigger'&&n.enabled&&normalizeMatch(n.matchText)&&(n.matchMode==='phrase'?(` ${value} `).includes(` ${normalizeMatch(n.matchText)} `):value===normalizeMatch(n.matchText))).sort((a,b)=>b.priority-a.priority||(a.id<b.id?-1:a.id>b.id?1:0))[0]||null;};
  const attachUnbound=(c,media,caption='')=>{if(!media||!state.settings.ordersEnabled)return;const active=state.orders.filter(o=>o.conversationId===c.id&&!['done','cancelled'].includes(o.status));if(active.length!==1)return;const o=active[0];o.attachments||=[];if(!o.attachments.some(a=>a.id===media.id)&&!Object.values(o.fieldValues||{}).some(a=>a.media?.id===media.id))o.attachments.push({...copy(media),caption,createdAt:now(),source:{flowId:c.flowId,flowVersion:c.flowVersion,nodeId:c.nodeId}});};
  const jumpTrigger=(c,trigger)=>{const target=c.flowSnapshot.nodes.find(n=>n.id===trigger.next);if(target?.type!=='resume'&&!c.suspended)c.suspended={nodeId:c.nodeId,orderId:c.orderId,clarification:copy(c.clarification),completed:c.completed,orderNodeId:c.orderNodeId,orderStepIndex:c.orderStepIndex};c.clarification=null;c.nodeId=trigger.next;c.completed=false;c.diversionComplete=false;enter(c);};
  const enter=c=>{
    const visited=new Set();
    while(!c.completed){const n=currentNode(c);if(!n)fail('A etapa atual não existe na versão da conversa.');if(visited.has(n.id))fail('Ciclo de etapas automáticas detectado.');visited.add(n.id);
      if(n.type==='resume'){if(!restoreSuspension(c))c.nodeId=n.next;if(c.clarification){addMessage(c,'out',prompt(c.clarification.question));break;}continue;}
      if(n.orderStart)reserve(c,n.templateId);
      if(state.settings.ordersEnabled){if(n.type==='order_start')reserve(c,n.templateId);if(n.type==='order_save')saveField(c,n);if(n.type==='order_finish'&&!finalize(c,n))break;}
      if(n.type==='message'&&n.sendMode==='delay'){const pending=state.scheduledMessages.find(job=>job.conversationId===c.id&&job.runId===c.runId&&job.nodeId===n.id&&['pending','dispatching'].includes(job.status));if(!pending){c.scheduleVisits||={};c.scheduleVisits[n.id]=(c.scheduleVisits[n.id]||0)+1;scheduler.scheduleMessage({conversationId:c.id,runId:c.runId,nodeId:n.id,text:n.prompt,next:n.next,delayMinutes:n.delayMinutes,idempotencyKey:`${n.id}:${c.scheduleVisits[n.id]}`});}break;}
      if(n.type==='order'){const q=orderQuestion(c,n);addMessage(c,'out',prompt(q));const o=currentOrder(c);if(o)o.awaitingReply=true;break;}
      if(n.prompt||['menu','yesno'].includes(n.type))addMessage(c,'out',prompt(n));
      if(FIELD_TYPES.has(n.type)||n.type==='ask'){const o=currentOrder(c);if(o&&!['ready','done','cancelled'].includes(o.status))o.awaitingReply=true;break;}
      if(n.orderFinish&&!finalize(c,n))break;
      if(n.type==='end'){if(c.suspended){c.diversionComplete=true;break;}const o=currentOrder(c);if(o?.simple&&!['ready','done','cancelled'].includes(o.status)&&!finalize(c,{id:n.id,status:'ready'}))break;c.completed=true;break;}
      if(n.type==='human'){c.paused=true;addMessage(c,'system','Automação pausada para atendimento manual.');break;}
      c.nodeId=n.next;
    }
  };
  const newRun=(c,f)=>{if(!f.published)fail('Publique o fluxo antes de simular.');Object.assign(c,{flowId:f.id,flowName:f.name,flowVersion:f.version,flowSnapshot:copy(f.published),templateSnapshots:copy(f.publishedTemplates||Object.fromEntries(state.orderTemplates.map(t=>[t.id,t]))),nodeId:f.published.start,paused:false,completed:false,answers:[],lastAnswer:null,orderId:null,runId:randomUUID(),clarification:null,blockedFinish:null,suspended:null,diversionComplete:false,orderNodeId:null,orderStepIndex:0,pendingFinalization:null,scheduleVisits:{},variables:{},sessionVariables:{}});};
  const validateMedia=media=>{if(!media)return null;if(!validId(media.id)||!['image/png','image/jpeg','image/webp','application/pdf'].includes(media.mime))fail('Anexo inválido. Faça o upload antes de enviar.');return {id:media.id,name:text(media.name,200),mime:media.mime,size:Number(media.size)||0,url:`/api/media/${media.id}`};};
  const acceptAnswer=(c,q,parsed)=>{const a={nodeId:q.id,label:q.field||q.label,type:q.type,source:{flowId:c.flowId,flowVersion:c.flowVersion,nodeId:q.orderNodeId||q.id,...(q.stepId?{stepId:q.stepId}:{})},value:parsed.value,caption:parsed.caption||'',option:parsed.option,media:parsed.media||null,skipped:!!parsed.skipped,at:now()};c.lastAnswer=a;if(q.capture!==false)c.answers.push(a);const o=currentOrder(c);if(o){o.answers=copy(c.answers);o.awaitingReply=false;o.updatedAt=now();if(o.simple&&o.templateSnapshot.fields.some(f=>f.id===q.id))o.fieldValues[q.id]=copy(a);}return a;};
  const continueFinalization=(c,o)=>{if(o.runId!==c.runId)return;if(c.paused){c.pendingFinalization={orderId:o.id,runId:o.runId,afterFinish:o.afterFinish||null};return;}c.pendingFinalization=null;scheduler.cancelForConversation(c.id,c.runId,'Rota de finalização do pedido');if(o.afterFinish){c.nodeId=o.afterFinish;c.completed=false;c.suspended=null;c.diversionComplete=false;enter(c);}else{c.completed=true;c.diversionComplete=false;}};
  scheduler=createScheduler({getRawState:()=>state,tx,snapshot,now:clock,deliver:(job,c)=>{const message=addMessage(c,'out',job.text);return externalDelivery&&c.provider!=='mock'?{deferred:true,messageId:message.id}:message;},onDelivered:(job,c)=>{c.nodeId=job.next;enter(c);}});
  return {
    processScheduled:options=>scheduler.processScheduled(options),
    cancelExternalSchedules(){return tx(()=>{for(const c of state.conversations)if(c.provider!=='mock')scheduler.cancelForConversation(c.id,undefined,'Provedor alterado pelo operador.');return snapshot();});},
    completeScheduledDispatch:(messageId,options)=>scheduler.completeExternal(messageId,options),
    ...createExtensionAPI({getRawState:()=>state,tx,snapshot}),
    getState:snapshot,
    recordAudit(input){return tx(()=>{const id=input?.id||randomUUID();if(!validId(id))fail('Identificador de auditoria inválido.');if(state.auditEvents.some(event=>event.id===id))return snapshot();const actor={id:text(input?.actor?.id,100),username:text(input?.actor?.username,100),name:text(input?.actor?.name,200)};if(!actor.id||!actor.username||!actor.name)fail('Identidade do operador incompleta.');const action=text(input?.action,2000).trim();if(!action)fail('Descreva a ação de auditoria.');const event={id,actor,action,targetId:text(input.targetId,100)||null,at:now()};if(input.conversationId)event.conversationId=text(input.conversationId,100);if(input.orderId)event.orderId=text(input.orderId,100);state.auditEvents.push(event);const identity=`${actor.name} (${actor.username}): ${action}`;const order=input.orderId?getOrder(input.orderId):null;const c=input.conversationId?getConversation(input.conversationId):order?getConversation(order.conversationId):null;if(c){const message=addMessage(c,'system',identity);if(order)message.runId=order.runId;}if(order)timeline(order,identity);const flow=event.targetId&&state.flows.find(f=>f.id===event.targetId);if(flow)flow.updatedBy={...actor,at:event.at};return snapshot();});},
    saveOrderTemplate(input){return tx(()=>{const id=input?.id||randomUUID();if(!validId(id)||!text(input?.name,120).trim())fail('Dê um nome e identificador válidos ao modelo.');const draft=sanitizeTemplate(input.draft),existing=state.orderTemplates.find(t=>t.id===id);const values={name:text(input.name,120).trim(),description:text(input.description,2000),draft,updatedAt:now()};if(existing)Object.assign(existing,values);else state.orderTemplates.push({id,...values,published:null,version:0});return snapshot();});},
    deleteOrderTemplate(id){return tx(()=>{getTemplate(id);if(state.orders.some(o=>o.templateId===id)||state.flows.some(f=>[f.draft,f.published].some(graph=>graph?.nodes.some(n=>n.templateId===id))))fail('Este modelo está em uso em um fluxo ou pedido.');state.orderTemplates=state.orderTemplates.filter(t=>t.id!==id);return snapshot();});},
    publishOrderTemplate(id){return tx(()=>{const t=getTemplate(id);t.published=sanitizeTemplate(t.draft,true);t.version++;t.updatedAt=now();return snapshot();});},
    saveFlow(input){return tx(()=>{const id=input?.id||randomUUID();if(!validId(id)||!text(input?.name,120).trim())fail('Dê um nome e identificador válidos ao fluxo.');const draft=sanitizeDraft(input.draft),existing=state.flows.find(f=>f.id===id);if(existing)Object.assign(existing,{name:text(input.name,120).trim(),draft,updatedAt:now()});else state.flows.push({id,name:text(input.name,120).trim(),draft,published:null,version:0,updatedAt:now()});return snapshot();});},
    publishFlow(id){return tx(()=>{const f=getFlow(id);f.published=validateFlow(f.draft,state.orderTemplates);const modelFields=state.orderTemplates.filter(t=>f.published.nodes.some(n=>n.templateId===t.id)).flatMap(t=>t.published?.fields||[]);for(const n of f.published.nodes){for(const body of [n.prompt,n.invalidPrompt,...n.options.map(o=>o.label),...n.steps.map(step=>step.prompt)])validateTemplateReferences(state,body,modelFields);}f.publishedTemplates=Object.fromEntries([...new Set(f.published.nodes.map(n=>n.templateId).filter(Boolean))].map(id=>[id,copy(getTemplate(id))]));f.version++;f.updatedAt=now();return snapshot();});},
    inbound(event){
      if(!event||!['mock','waha','meta'].includes(event.provider)||typeof event.eventId!=='string'||!event.eventId||event.eventId.length>300||typeof event.contactId!=='string'||!event.contactId.trim()||event.contactId.length>200)fail('Evento precisa de provedor, identificador e contato válidos.');
      if(event.text!==undefined&&(typeof event.text!=='string'||event.text.length>20000))fail('A mensagem deve ter até 20.000 caracteres.');
      const media=validateMedia(event.media);if(!event.text?.trim()&&!media&&!event.mediaUnavailable)fail('Envie um texto ou anexo.');
      const duplicate=!!db.prepare('SELECT 1 FROM events WHERE provider=? AND event_id=?').get(event.provider,event.eventId);
      const pendingConversation=state.conversations.find(c=>c.provider===event.provider&&c.contactId===event.contactId&&(c.providerAccount||'')===(event.providerAccount||''));
      const pendingMessage=event.mediaRecovery&&media&&pendingConversation?.messages.find(m=>m.sourceEventId===event.eventId&&m.mediaUnavailable);
      if(duplicate&&!pendingMessage)return {duplicate:true,state:snapshot()};
      return tx(()=>{if(!duplicate)db.prepare('INSERT INTO events(provider,event_id,received_at) VALUES(?,?,?)').run(event.provider,event.eventId,now());let c=pendingConversation,fresh=false;
        if(!c){const at=now();c={id:randomUUID(),provider:event.provider,providerAccount:typeof event.providerAccount==='string'?event.providerAccount.slice(0,100):'',contactId:event.contactId,name:text(event.name||event.contactId,200),messages:[],tags:[],createdAt:at,updatedAt:at};newRun(c,getFlow(event.flowId||state.settings.defaultFlowId));state.conversations.push(c);fresh=true;}
        else if(!pendingMessage&&c.completed&&!c.clarification&&!c.paused){newRun(c,getFlow(c.flowId));fresh=true;}
        const sourceTimestamp=event.timestamp&&!Number.isNaN(Date.parse(event.timestamp))?new Date(event.timestamp).toISOString():null;
        if(pendingMessage){
          const context=pendingMessage.pendingMedia;pendingMessage.media=media;pendingMessage.mediaUnavailable=false;delete pendingMessage.pendingMedia;
          if(context?.fresh||context?.runId!==c.runId||context?.nodeId!==c.nodeId||context?.step!==(c.orderStepIndex||0)||context?.clarification!==JSON.stringify(c.clarification||null)){attachUnbound(c,media,pendingMessage.text);return {duplicate:false,state:snapshot()};}
        }else{
          const incoming=addMessage(c,'in',event.text||'',media,sourceTimestamp);incoming.sourceEventId=event.eventId;
          if(event.mediaUnavailable){incoming.mediaUnavailable=true;incoming.pendingMedia={runId:c.runId,nodeId:c.nodeId,step:c.orderStepIndex||0,clarification:JSON.stringify(c.clarification||null),fresh};if(fresh)enter(c);return {duplicate:false,state:snapshot()};}
        }
        const trigger=matchTrigger(c,{...event,media});
        if(trigger){attachUnbound(c,media,event.text||'');jumpTrigger(c,trigger);}
        else if(fresh)enter(c);
        else if(c.clarification){const pending=c.clarification,parsed=parseAnswer(pending.question,{...event,media}),o=getOrder(pending.orderId);
          if(!parsed.valid){attachUnbound(c,media,event.text||'');recover(c,pending.question);}
          else {const answer=acceptAnswer(c,pending.question,parsed);if(pending.fieldId)o.fieldValues[pending.fieldId]=copy(answer);timeline(o,`Esclarecimento recebido: ${event.text||media?.name||'anexo'}`);o.status=pending.previousStatus;o.awaitingReply=false;c.clarification=null;addMessage(c,'out','Obrigado! Esclarecimento anexado ao pedido.');if(c.blockedFinish&&!requiredMissing(o).length){c.paused=false;enter(c);}else if(!c.completed&&!c.paused){o.awaitingReply=true;const q=currentNode(c);if(q?.type==='order')addMessage(c,'out',prompt(orderQuestion(c,q)));else if(FIELD_TYPES.has(q?.type)||q?.type==='ask')addMessage(c,'out',prompt(q));}}
        } else if(c.paused){attachUnbound(c,media,event.text||'');const o=currentOrder(c);if(o){o.awaitingReply=true;timeline(o,'Mensagem recebida durante atendimento manual.');}}
        else if(c.diversionComplete){/* Preserve progress until an explicit resume route. */}
        else if(currentNode(c)?.type==='message'&&currentNode(c)?.sendMode==='delay'){attachUnbound(c,media,event.text||'');/* A scheduled message advances only after delivery, never from an extra inbound text. */}
        else {const current=currentNode(c),q=current.type==='order'?orderQuestion(c,current):current;if(media&&!['image','attachment'].includes(q.type))attachUnbound(c,media,event.text||'');const responseType=q.responseType||current.responseType;const wrongType=current.type==='order'&&media&&((responseType==='document'&&media.mime!=='application/pdf')||responseType==='message');const parsed=wrongType?{valid:false}:parseAnswer(q,{...event,media});if(!parsed.valid){attachUnbound(c,media,event.text||'');recover(c,q);}else{acceptAnswer(c,q,parsed);if(current.type==='order'&&current.steps?.length){if((c.orderStepIndex||0)+1<current.steps.length){c.orderStepIndex++;const nextQuestion=orderQuestion(c,current);addMessage(c,'out',prompt(nextQuestion));const o=currentOrder(c);if(o)o.awaitingReply=true;}else{if(!state.settings.ordersEnabled||finalize(c,{id:current.id,status:'ready'})){c.orderNodeId=null;c.orderStepIndex=0;c.nodeId=current.next;enter(c);}}}else{if(q.orderFinish)finalize(c,q);c.nodeId=parsed.next;enter(c);}}}
        return {duplicate:false,state:snapshot()};});
    },
    setConversation(id,patch){return tx(()=>{const c=getConversation(id);if(patch.tags!==undefined){if(!Array.isArray(patch.tags)||patch.tags.length>30||patch.tags.some(t=>typeof t!=='string'||t.length>50))fail('Use até 30 etiquetas de até 50 caracteres.');c.tags=[...new Set(patch.tags)];}if(patch.paused!==undefined){if(typeof patch.paused!=='boolean')fail('Pausa inválida.');const changed=c.paused!==patch.paused;c.paused=patch.paused;if(changed){addMessage(c,'system',c.paused?'Automação pausada para atendimento manual.':'Automação devolvida ao fluxo.');if(!c.paused){const mode=patch.resumeMode||state.settings.returnMode||'continue';if(!['continue','restart'].includes(mode))fail('Escolha continuar ou reiniciar o atendimento.');if(mode==='restart'){scheduler.cancelForConversation(c.id,undefined,'Atendimento reiniciado pelo operador');newRun(c,getFlow(c.flowId));enter(c);}else if(c.pendingFinalization){const pending=c.pendingFinalization;c.pendingFinalization=null;const order=getOrder(pending.orderId);if(order.runId===c.runId)continueFinalization(c,order);}else if(!c.completed){const q=currentNode(c);if(q?.type==='human'){if(restoreSuspension(c))enter(c);else c.completed=true;}else if(c.blockedFinish)enter(c);else if(q?.type==='order')addMessage(c,'out',prompt(orderQuestion(c,q)));else if(q?.type!=='message'||q.sendMode!=='delay')addMessage(c,'out',prompt(q));}}}}return snapshot();});},
    manualMessage(id,body='',transportKey=null,attachment=null){return tx(()=>{const c=getConversation(id);if(transportKey&&c.messages.some(m=>m.transportKey===transportKey))return snapshot();if(!c.paused)fail('Pause a automação antes de enviar uma mensagem manual.');const media=validateMedia(attachment);if(typeof body!=='string'||(!body.trim()&&!media)||body.length>20000)fail('Escreva uma mensagem de até 20.000 caracteres.');const sent=addMessage(c,'out',body.trim(),media);if(transportKey)sent.transportKey=transportKey;return snapshot();});},
    orderAction(id,patch){return tx(()=>{const o=getOrder(id),c=getConversation(o.conversationId);
      for(const key of ['responsible','variant'])if(patch[key]!==undefined){if(typeof patch[key]!=='string'||patch[key].length>200)fail('Responsável e variante devem ter até 200 caracteres.');o[key]=patch[key].trim();o.updatedAt=now();}
      if(patch.action==='clarify'){
        if(c.clarification)fail('Aguarde o esclarecimento pendente antes de solicitar outro.');if(c.orderId!==o.id)fail('Há outra contratação nesta conversa. Use atendimento manual para pedidos anteriores.');if(['done','cancelled'].includes(o.status))fail('Reabra o pedido antes de pedir esclarecimentos.');
        if(typeof patch.text!=='string'||!patch.text.trim()||patch.text.length>2000)fail('Escreva o esclarecimento em até 2.000 caracteres.');const type=patch.expectedType||'text';if(!FIELD_TYPES.has(type))fail('Tipo de resposta esperada inválido.');
        if(patch.fieldId&&!o.templateSnapshot.fields.some(f=>f.id===patch.fieldId))fail('Campo de esclarecimento não existe no modelo do pedido.');
        const question=limits({id:`clarification-${randomUUID()}`,label:patch.text.trim(),prompt:patch.text.trim(),type,required:patch.required!==false,options:sanitizeOptions(patch.options)},patch);if(type==='yesno'&&!question.options.length)question.options=[option('1','Sim'),option('2','Não')];if(['menu','yesno'].includes(type))validateOptions(question.options,question.label);
        c.clarification={orderId:o.id,text:question.prompt,expectedType:type,question,fieldId:patch.fieldId||null,previousStatus:o.status};o.status='waiting';o.awaitingReply=true;addMessage(c,'out',prompt(question));timeline(o,`Esclarecimento solicitado: ${question.prompt}`);
      } else if(patch.action==='resume'){
        if(c.clarification?.orderId===o.id){o.status=c.clarification.previousStatus;c.clarification=null;}else if(o.status==='waiting')o.status=c.completed?'ready':'collecting';o.awaitingReply=!c.completed;timeline(o,'Atendimento do pedido retomado.');if(!c.paused&&!c.completed){const q=currentNode(c);if(q)addMessage(c,'out',prompt(q));}
      } else if(patch.status!==undefined){
        if(!STATUSES.has(patch.status))fail('Status de pedido inválido.');if(c.clarification?.orderId===o.id)fail('Receba ou retome o esclarecimento pendente antes de alterar o status.');if(['ready','processing','done'].includes(patch.status)){const missing=requiredMissing(o);if(missing.length)fail(`Preencha os campos obrigatórios: ${missing.map(f=>f.label).join(', ')}.`);}if(patch.status==='done')fail('Use a finalização com mensagem para concluir o pedido.');o.status=patch.status;o.awaitingReply=patch.status==='waiting';timeline(o,`Status alterado para ${STATUS_LABELS[patch.status]}.`);
      } else if(patch.responsible===undefined&&patch.variant===undefined)fail('Escolha uma ação para o pedido.');return snapshot();});},
    prepareOrderFinalization(id,body){return tx(()=>{const o=getOrder(id);if(typeof body?.text!=='string'||!body.text.trim()||body.text.length>20000)fail('Escreva a mensagem de finalização em até 20.000 caracteres.');if(typeof body.idempotencyKey!=='string'||!body.idempotencyKey.trim()||body.idempotencyKey.length>200)fail('Identificador da finalização inválido.');const previous=o.finalization;if(previous?.key===body.idempotencyKey&&previous.text!==body.text.trim())fail('Use a mesma mensagem ao repetir uma finalização.');if(previous?.status==='sent'){if(previous.key!==body.idempotencyKey)fail('Este pedido já foi finalizado.');return snapshot();}if(previous?.key===body.idempotencyKey&&previous.text!==body.text.trim())fail('Use a mesma mensagem ao repetir uma finalização.');const missing=requiredMissing(o);if(missing.length)fail(`Preencha os campos obrigatórios: ${missing.map(f=>f.label).join(', ')}.`);if(o.status==='cancelled')fail('Reabra o pedido cancelado antes de finalizar.');if(!['ready','processing'].includes(o.status))fail('Conclua e confirme a coleta antes de finalizar o pedido.');o.finalization={key:body.idempotencyKey,text:body.text.trim(),status:'pending',attempts:(previous?.attempts||0)+1,preparedAt:now()};return snapshot();});},
    completeOrderFinalization(id,body){return tx(()=>{const o=getOrder(id),c=getConversation(o.conversationId),f=o.finalization;if(!f||f.key!==body?.idempotencyKey)fail('Finalização pendente não encontrada.');if(f.status==='sent')return snapshot();if(typeof body.success!=='boolean')fail('Resultado de envio inválido.');if(!body.success){f.status='failed';f.error=text(body.error||'O provedor não confirmou o envio.',2000);f.failedAt=now();return snapshot();}const m=addMessage(c,'out',f.text,null,null,o);m.runId=o.runId;f.messageId=m.id;f.status='sent';f.sentAt=now();delete f.error;o.status='done';o.awaitingReply=false;timeline(o,'Mensagem de encerramento enviada. Pedido finalizado.');if(c.orderId===o.id)continueFinalization(c,o);return snapshot();});},
    configure(patch){return tx(()=>{if(patch.returnMode!==undefined){if(!['continue','restart'].includes(patch.returnMode))fail('Escolha continuar ou reiniciar ao devolver a conversa.');state.settings.returnMode=patch.returnMode;}if(patch.agendaEnabled!==undefined){if(typeof patch.agendaEnabled!=='boolean')fail('Configuração da agenda inválida.');state.settings.agendaEnabled=patch.agendaEnabled;}if(patch.businessTimezone!==undefined){try{new Intl.DateTimeFormat('pt-BR',{timeZone:patch.businessTimezone}).format(new Date());}catch{fail('Fuso horário inválido.');}state.settings.businessTimezone=patch.businessTimezone;}if(patch.ordersEnabled!==undefined){if(typeof patch.ordersEnabled!=='boolean')fail('Configuração de Pedidos inválida.');state.settings.ordersEnabled=patch.ordersEnabled;}if(patch.defaultFlowId!==undefined){const f=getFlow(patch.defaultFlowId);if(!f.published)fail('Publique o fluxo padrão.');state.settings.defaultFlowId=f.id;}return snapshot();});},
    close(){db.close();}
  };
}
