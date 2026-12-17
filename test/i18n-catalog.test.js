import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {catalogs as core} from '../public/i18n-core.js';
import {catalogs as integrations} from '../public/i18n-integrations.js';
import {FLOW_TRANSFER_ERRORS} from '../src/flow-transfer.js';
import {META_ERROR_MESSAGES} from '../src/meta-provider.js';
import {catalogs as modules} from '../public/i18n-modules.js';
import {catalogs as errors,localizeError,recognizesError,localizeSystemEvent} from '../public/i18n-errors.js';
import {SUPPORTED_LOCALES,translate,formatLocalizedDate,formatLocalizedNumber,businessWallTimeToISOString,formatBusinessDateInput} from '../src/i18n.js';
import {createScheduler} from '../src/scheduler.js';
const keys=value=>Object.keys(value).sort();
const forms=value=>typeof value==='string'?[value]:Object.values(value||{});
const placeholders=value=>[...String(value).matchAll(/(?<!\{)\{([A-Za-z_][\w.-]*)\}(?!\})/g)].map(match=>match[1]).sort();
function sourceDiagnostics(){
 const files=['server.js','public/i18n-time.js',...readdirSync('src').filter(file=>file.endsWith('.js')).map(file=>'src/'+file)];
 const output=new Set();
 for(const file of files){const source=readFileSync(file,'utf8');const re=/(?:\b(?:fail|failure)\(\s*|\bnew\s+(?:Error\(\s*|HttpError\(\s*\d+\s*,\s*))(['"`])((?:\\.|(?!\1)[\s\S])*?)\1/g;
  for(const match of source.matchAll(re)){let n=0;output.add(match[2].replace(/\$\{([^}]*)\}/g,()=>'{value'+(++n)+'}'));}
 }
 return [...output];
}

test('API diagnostics cover every literal validation error and every locale without translating custom parameters',()=>{
 for(const source of sourceDiagnostics())assert(Object.hasOwn(errors['pt-BR'],source),'Missing API diagnostic: '+source);
 const expected=keys(errors['pt-BR']);assert(expected.length>=210);
 for(const locale of SUPPORTED_LOCALES){assert.deepEqual(keys(errors[locale]),expected,locale+' error key parity');for(const source of expected){assert.equal(typeof errors[locale][source],'string');assert(errors[locale][source].trim(),locale+': '+source);assert.deepEqual(placeholders(errors[locale][source]),placeholders(source),locale+' params: '+source);}}
 const label='Nome / 0000123 / <script> / Русский / Finalizar pedido';
 for(const locale of SUPPORTED_LOCALES){const message=localizeError('Preencha os campos obrigatórios: '+label+'.',locale);assert(message.includes(label));assert(recognizesError('Preencha os campos obrigatórios: '+label+'.'));if(locale!=='pt-BR')assert(!message.startsWith('Preencha'));}
 assert.equal(localizeError('Informe o início com data, hora e fuso explícito.','en'),'Enter the start with an explicit date, time and time zone.');
 assert.equal(localizeError('Variável desconhecida: empresa.nome. Cadastre-a em Configurações.','id'),'Variabel tidak dikenal: empresa.nome. Tambahkan di Pengaturan.');
 assert.equal(localizeError('unknown internal fault','ru'),'Внутренняя ошибка. Попробуйте снова.');
});

test('all interface catalog domains have complete five-language keys, placeholders and plural forms',()=>{
 for(const [domain,catalog,min]of [['core',core,300],['modules',modules,100],['errors',errors,210],['integrations',integrations,40]]){
  const expected=keys(catalog['pt-BR']);assert(expected.length>=min,domain+' catalog not complete yet');
  for(const locale of SUPPORTED_LOCALES){assert.deepEqual(keys(catalog[locale]),expected,domain+' '+locale+' key parity');
   for(const source of expected){const value=catalog[locale][source];assert(value&&['string','object'].includes(typeof value),domain+' '+locale+' '+source);for(const form of forms(value)){assert.equal(typeof form,'string');assert(form.trim(),domain+' '+locale+' blank '+source);assert.deepEqual(placeholders(form),placeholders(source),domain+' '+locale+' params '+source);}
    if(typeof value==='object'){assert.equal(typeof value.other,'string',domain+' '+locale+' missing plural other');if(locale==='ru')for(const category of ['one','few','many'])assert.equal(typeof value[category],'string',domain+' Russian missing '+category);}
   }
  }
 }
});

test('runtime plural, number and named-variable formatting use locale without modifying inserted values',()=>{
 const dictionary=core;
 assert.equal(translate('{count} pedido',{count:1},'ru',dictionary),'1 заказ');assert.equal(translate('{count} pedido',{count:2},'ru',dictionary),'2 заказа');assert.equal(translate('{count} pedido',{count:5},'ru',dictionary),'5 заказов');assert.equal(translate('{count} pedido',{count:21},'ru',dictionary),'21 заказ');
 assert.equal(formatLocalizedNumber(12345.6,'id'),'12.345,6');assert.equal(formatLocalizedNumber(12345.6,'en'),'12,345.6');
 for(const locale of SUPPORTED_LOCALES){const literal='0000123 <b>Nome</b> Русский';assert.equal(translate('{name}',{name:literal},locale,{}),literal);assert(!translate('{name}',{},locale,{}).includes('{name}'));}
});

test('locale does not move a Sao Paulo scheduled instant across midnight UTC and restart dispatches once',()=>{
 const beforeTZ=process.env.TZ;process.env.TZ='UTC';
 try{
  const due='2026-12-18T02:55:00.000Z',start=Date.parse('2026-12-18T02:25:00.000Z'),zone='America/Sao_Paulo';
  assert.equal(businessWallTimeToISOString('2026-12-17T23:55',zone),due);
  assert.equal(formatBusinessDateInput(due,zone),'2026-12-17T23:55');
  let state={conversations:[{id:'fictitious',runId:'run',nodeId:'later',paused:false,completed:false,messages:[]}],scheduledMessages:[]},clock=start,deliveries=0;
  const build=()=>createScheduler({getRawState:()=>state,tx:fn=>fn(),snapshot:()=>structuredClone(state),now:()=>clock,deliver:(job,c)=>{deliveries++;c.messages.push({text:job.text});return {simulated:true,confirmed:true}},onDelivered:(_,c)=>{c.nodeId='end'}});
  let scheduler=build();scheduler.scheduleMessage({conversationId:'fictitious',runId:'run',nodeId:'later',text:'Finalizar pedido',delayMinutes:30,next:'end'});
  assert.equal(state.scheduledMessages[0].dueAt,due);
  const saved=JSON.stringify(state);state=JSON.parse(saved);scheduler=build();
  const pt=formatLocalizedDate(due,'pt-BR',{timeZone:zone,dateStyle:'short',timeStyle:'short'}),id=formatLocalizedDate(due,'id',{timeZone:zone,dateStyle:'short',timeStyle:'short'});
  assert.match(pt,/17\/12\/2026/);assert.match(pt,/23:55/);assert.match(id,/17\/12\/26/);assert.match(id,/23[.:]55/);assert.notEqual(pt,id);
  scheduler.processScheduled({now:Date.parse(due)-1});assert.equal(deliveries,0);scheduler.processScheduled({now:Date.parse(due)});scheduler.processScheduled({now:Date.parse(due)+1});assert.equal(deliveries,1);assert.equal(state.scheduledMessages[0].dueAt,due);assert.equal(state.scheduledMessages[0].status,'sent');
  state=JSON.parse(JSON.stringify(state));scheduler=build();scheduler.processScheduled({now:Date.parse(due)+60000});assert.equal(deliveries,1);assert.equal(state.conversations[0].messages[0].text,'Finalizar pedido');
 }finally{if(beforeTZ===undefined)delete process.env.TZ;else process.env.TZ=beforeTZ;}
});

test('public templates do not leave Portuguese text or accessibility labels outside explicit localization calls',()=>{
 const uiFiles=['public/app.js','public/users.js','public/appearance.js','public/mobile-editor.js','public/integrations.js'];
 for(const file of uiFiles){const source=readFileSync(file,'utf8');
  const raw=[...source.matchAll(/(?:>|aria-label="|placeholder=")([^<>\$\{\}"']{2,120})(?:<|")/g)].filter(match=>/[ãõáéíóúç]|\b(?:Pedidos|Nome|Enviar|Salvar|Etapa|Conversa|Voltar|Quantidade|Disponível|Mensagem|Nenhum)\b/i.test(match[1]));
  assert.deepEqual(raw.map(match=>match[1]),[],file+' has raw Portuguese chrome');
 }
});

function explicitUIKeys(source){
 const withoutComments=source.replace(/(["'])(?:\\.|(?!\1)[\s\S])*?\1|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,match=>match.startsWith('/')?' '.repeat(match.length):match);
 const values=[];
 for(const match of withoutComments.matchAll(/\b(?:uiText|t)\(\s*((["'])(?:\\.|(?!\2)[\s\S])*?\2)/g)){
  const literal=match[1];
  // The regular expression accepts a complete quoted literal only, never an expression.
  const value=Function('"use strict";return ('+literal+');')();
  values.push(value);
 }
 return values;
}
test('every explicit UI translation call is present in the merged catalogs, including runtime helpers',()=>{
 assert.deepEqual(explicitUIKeys("// uiText('comment')\nfunction t(source){};t('present'); /* t('block') */"),['present']);
 const dictionary={...core['pt-BR'],...modules['pt-BR'],...errors['pt-BR'],...integrations['pt-BR']},missing=[];
 for(const name of readdirSync('public').filter(name=>name.endsWith('.js'))){const file='public/'+name;for(const source of explicitUIKeys(readFileSync(file,'utf8')))if(!Object.hasOwn(dictionary,source))missing.push({file,source});}
 assert.deepEqual(missing,[]);
});

test('known system timeline events localize for display while names, questions and stored history remain verbatim',()=>{
 const content='Nome 0000123 / {{empresa.nome}} / Finalizar pedido / <b>texto</b>';
 const saved={text:'Esclarecimento solicitado: '+content},before=JSON.stringify(saved);
 assert.equal(localizeSystemEvent(saved.text,'en'),'Clarification requested: '+content);assert.equal(JSON.stringify(saved),before);
 assert.equal(localizeSystemEvent('Nome (operador): Enviou a mensagem de entrega e finalizou o pedido','id'),'Nome (operador): Mengirim pesan penyerahan dan menyelesaikan pesanan');
 assert.equal(localizeSystemEvent('Status alterado para Pronto.','en'),'Status changed to Ready.');
 assert.equal(localizeSystemEvent('Status alterado para Finalizar pedido.','ru'),'Status alterado para Finalizar pedido.');
 const original='Evento criado: Entrega, 2026-12-18T02:55:00.000Z (America/Sao_Paulo).',calls=[];
 const displayed=localizeSystemEvent(original,'id',(instant,zone)=>{calls.push({instant,zone});return formatLocalizedDate(instant,'id',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});});
 assert.deepEqual(calls,[{instant:'2026-12-18T02:55:00.000Z',zone:'America/Sao_Paulo'}]);assert(displayed.startsWith('Acara dibuat: Pengiriman, '));assert.match(displayed,/17\/12\/26/);assert.match(displayed,/23[.:]55/);assert(displayed.endsWith('(America/Sao_Paulo).'));
 for(const locale of SUPPORTED_LOCALES){assert.equal(localizeSystemEvent('Minha anotação: Finalizar pedido',locale),'Minha anotação: Finalizar pedido');assert.equal(localizeSystemEvent('Finalizar pedido',locale),'Finalizar pedido');}
});


test('provider diagnostics and stable transport codes are readable in all five languages and hide unknown upstream details',()=>{
 const codes=['provider_changed','service_window_closed','delivery_uncertain','delivery_failed','dispatch_key_conflict','conversation_missing','dispatch_retry_confirmation_required','dispatch_retry_unavailable','meta_handshake_rejected','media_retry_unavailable','media_download_unavailable'];
 for(const [code,message]of Object.entries({...META_ERROR_MESSAGES,...FLOW_TRANSFER_ERRORS})){
  for(const locale of SUPPORTED_LOCALES){assert(recognizesError(code),code);assert(recognizesError(message),message);assert.notEqual(localizeError(code,locale),code);assert.equal(localizeError(code,locale),localizeError(message,locale));}
 }
 for(const locale of SUPPORTED_LOCALES){
  for(const code of codes){const text=localizeError(code,locale);assert(text.trim());assert.notEqual(text,code);assert.notEqual(text,errors[locale]['Falha interna. Tente novamente.']);}
  const untrusted='upstream-private-token=synthetic-never-display';assert.equal(localizeError(untrusted,locale),errors[locale]['Falha interna. Tente novamente.']);assert.equal(recognizesError(untrusted),false);
 }
});
