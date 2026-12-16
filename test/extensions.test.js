import test from 'node:test';
import assert from 'node:assert/strict';
import {initializeExtensions,renderTemplate,validateTemplateReferences,snapshotDeliveryEstimate,createExtensionAPI} from '../src/extensions.js';

function fixture() {
  let state=initializeExtensions({settings:{ordersEnabled:false},orders:[{id:'order-a',number:1,conversationId:'conversation-a',timeline:[],templateSnapshot:{fields:[{id:'name',label:'Nome',type:'text',allowOutput:true},{id:'cpf',label:'CPF',type:'text',sensitive:true,allowOutput:true},{id:'internal',label:'Observação interna',type:'text'}]},fieldValues:{name:{value:'Pessoa fictícia'},cpf:{value:'00000000000'},internal:{value:'uso interno'}}},{id:'order-b',number:2,conversationId:'conversation-b',timeline:[],templateSnapshot:{fields:[]},fieldValues:{}}],conversations:[{id:'conversation-a',orderId:'order-a'},{id:'conversation-b',orderId:'order-b'}]});
  for(const order of state.orders)order.deliveryEstimate=snapshotDeliveryEstimate(state);
  const snapshot=()=>structuredClone(state);
  const api=createExtensionAPI({getRawState:()=>state,tx:fn=>{const previous=snapshot();try{return fn();}catch(error){state=previous;throw error;}},snapshot});
  return {api,get state(){return state;}};
}
const eventBody={orderId:'order-a',kind:'delivery',startAt:'2026-12-21T14:00:00-03:00',timezone:'America/Sao_Paulo'};

test('extensões iniciam opcionalmente e não exigem Pedidos ou Agenda',()=>{
  const state={settings:{ordersEnabled:false},orders:[],conversations:[]};initializeExtensions(state);initializeExtensions(state);
  assert.equal(state.settings.ordersEnabled,false);assert.equal(state.settings.agendaEnabled,false);assert.equal(state.settings.businessTimezone,'America/Sao_Paulo');assert.equal(state.businessVariables.length,2);assert.deepEqual(state.calendarEvents,[]);
  assert.equal(renderTemplate(state,'Olá, {{empresa.nome}}. Prazo: {{entrega.prazo_estimado}}.'),'Olá, Meu negócio. Prazo: 2 dias úteis.');
});

test('alterar prazo padrão atualiza mensagem sem republicar e preserva compromisso de pedido',()=>{
  const f=fixture();
  assert.equal(f.api.previewMessage({text:'Padrão: {{entrega.prazo_estimado}}. Pedido: {{pedido.prazo_estimado}}.',orderId:'order-a'}).text,'Padrão: 2 dias úteis. Pedido: 2 dias úteis.');
  const next=f.api.configureVariables({variables:[{key:'entrega.prazo_estimado',label:'Prazo padrão',value:'4',unit:'dias úteis'}]});
  assert.equal(next.orders[0].deliveryEstimate,'2 dias úteis');assert.equal(snapshotDeliveryEstimate(f.state),'4 dias úteis');
  assert.equal(f.api.previewMessage({text:'Padrão: {{entrega.prazo_estimado}}. Pedido #{{pedido.numero}}: {{pedido.prazo_estimado}}.',conversationId:'conversation-a'}).text,'Padrão: 4 dias úteis. Pedido #1: 2 dias úteis.');
  assert.equal(f.api.previewMessage({text:'{{empresa.nome}}'}).text,'Meu negócio');
});

test('variáveis faltantes usam alternativa ou erro legível, com valor zero e substituição literal',()=>{
  const f=fixture();f.api.configureVariables({variables:[{key:'contato.email',label:'Contato',value:'',fallback:'fale com a equipe'},{key:'entrega.taxa',value:0,unit:'reais'},{key:'loja.saudacao',value:'$& e $1 são literais'}]});
  assert.equal(f.api.previewMessage({text:'{{ contato.email }} / {{entrega.taxa}} / {{loja.saudacao}}'}).text,'fale com a equipe / 0 reais / $& e $1 são literais');
  f.api.configureVariables({variables:[{key:'contato.email',value:''}]});
  assert.throws(()=>f.api.previewMessage({text:'{{contato.email}}'}),/sem valor/);
  assert.throws(()=>f.api.previewMessage({text:'{{pedido.numero}}'}),/precisa de um pedido/);
  assert.throws(()=>f.api.previewMessage({text:'{{pedido.prazo_estimado}}'}),/precisa de um pedido/);
});

test('nomes, referências e sintaxe de variáveis são validados sem executar expressões',()=>{
  const f=fixture();const original=structuredClone(f.state.businessVariables);
  for(const source of ['{{desconhecida.valor}}','{{empresa.nome','empresa.nome}}','{{empresa.nome.toUpperCase()}}','{{ constructor.constructor }}','{{{{empresa.nome}}}}'])assert.throws(()=>validateTemplateReferences(f.state,source),/Variável|variável/);
  for(const variables of [[{key:'semPonto',value:'x'}],[{key:'pedido.numero',value:'trocar'}],[{key:'empresa.nome',value:'x'},{key:'empresa.nome',value:'y'}],[{key:'loja.texto',value:'{{empresa.nome}}'}]])assert.throws(()=>f.api.configureVariables({variables}));
  assert.deepEqual(f.state.businessVariables,original);
  assert.equal(validateTemplateReferences(f.state,'Sem variáveis e sem limite de etapas.'),true);
});

test('somente campos explicitamente autorizados podem entrar em mensagens e CPF nunca vaza',()=>{
  const f=fixture(),order=f.state.orders[0];
  assert.equal(validateTemplateReferences(f.state,'{{pedido.campos.name}}',order.templateSnapshot.fields),true);
  assert.equal(f.api.previewMessage({text:'Olá {{pedido.campos.name}}!',orderId:'order-a'}).text,'Olá Pessoa fictícia!');
  assert.throws(()=>f.api.previewMessage({text:'{{pedido.campos.cpf}}',orderId:'order-a'}),/não está autorizado/);
  assert.throws(()=>f.api.previewMessage({text:'{{pedido.campos.internal}}',orderId:'order-a'}),/não está autorizado/);
  assert.throws(()=>f.api.previewMessage({text:'{{pedido.campos.missing}}',orderId:'order-a'}),/desconhecido/);
  assert.throws(()=>f.api.previewMessage({text:'{{pedido.campos.name}}',orderId:'order-a',conversationId:'conversation-b'}),/outra conversa/);
  delete order.fieldValues.name;assert.throws(()=>f.api.previewMessage({text:'{{pedido.campos.name}}',orderId:'order-a'}),/sem resposta/);
  assert.throws(()=>f.api.previewMessage({text:'teste',orderId:'ausente'}),/não encontrado/);
});

test('Agenda desativada não bloqueia padrão, ficha ou prévia e impede novas reservas',()=>{
  const f=fixture();assert.throws(()=>f.api.saveCalendarEvent(eventBody),/Ative o módulo Agenda/);
  assert.equal(f.api.previewMessage({text:'Pedido {{pedido.numero}}',orderId:'order-a'}).text,'Pedido 1');assert.equal(f.state.orders[0].deliveryEstimate,'2 dias úteis');assert.deepEqual(f.state.calendarEvents,[]);
});

test('Agenda cria vínculo nos dois sentidos e reprocessamento não duplica nem altera timeline',()=>{
  const f=fixture();f.state.settings.agendaEnabled=true;
  const first=f.api.saveCalendarEvent(eventBody),event=first.calendarEvents[0];
  assert.equal(event.startAt,'2026-12-21T17:00:00.000Z');assert.equal(event.endAt,'2026-12-21T17:30:00.000Z');assert.equal(event.orderId,'order-a');assert.equal(event.resource,'entregas');assert.equal(event.status,'active');
  assert.deepEqual(first.orders[0].calendarEventIds,[event.id]);assert.equal(first.orders[0].deliveryAt,event.startAt);assert.equal(first.orders[0].deliveryTimezone,event.timezone);
  const repeat=f.api.saveCalendarEvent(eventBody);assert.equal(repeat.calendarEvents.length,1);assert.equal(repeat.calendarEvents[0].id,event.id);assert.equal(repeat.orders[0].timeline.length,1);assert.equal(repeat.calendarEvents[0].updatedAt,event.updatedAt);
});

test('Agenda bloqueia duas reservas sobrepostas do mesmo recurso e permite adjacência ou outro recurso',()=>{
  const f=fixture();f.state.settings.agendaEnabled=true;f.api.saveCalendarEvent(eventBody);
  assert.throws(()=>f.api.saveCalendarEvent({...eventBody,orderId:'order-b',startAt:'2026-12-21T14:15:00-03:00'}),/já tem um evento/);assert.equal(f.state.calendarEvents.length,1);
  f.api.saveCalendarEvent({...eventBody,orderId:'order-b',startAt:'2026-12-21T14:30:00-03:00'});assert.equal(f.state.calendarEvents.length,2);
  f.api.saveCalendarEvent({...eventBody,orderId:'order-b',kind:'pickup',resource:'retiradas'});assert.equal(f.state.calendarEvents.length,3);
});

test('Agenda permite reagendar próprio evento, cancela sem excluir e libera horário',()=>{
  const f=fixture();f.state.settings.agendaEnabled=true;const original=f.api.saveCalendarEvent(eventBody).calendarEvents[0];
  const edited=f.api.saveCalendarEvent({...eventBody,id:original.id,title:'Entrega combinada',startAt:'2026-12-22T10:00:00-03:00',endAt:'2026-12-22T11:00:00-03:00'});assert.equal(edited.calendarEvents.length,1);assert.equal(edited.calendarEvents[0].title,'Entrega combinada');assert.equal(edited.orders[0].deliveryAt,'2026-12-22T13:00:00.000Z');
  const cancelled=f.api.cancelCalendarEvent(original.id);assert.equal(cancelled.calendarEvents[0].status,'cancelled');assert.equal(cancelled.orders[0].deliveryAt,null);assert.deepEqual(cancelled.orders[0].calendarEventIds,[original.id]);
  const count=cancelled.orders[0].timeline.length;assert.equal(f.api.cancelCalendarEvent(original.id).orders[0].timeline.length,count);
  const available=f.api.saveCalendarEvent({...eventBody,orderId:'order-b',startAt:'2026-12-22T10:00:00-03:00'});assert.equal(available.calendarEvents.length,2);
});

test('Agenda valida data real, fuso explícito, intervalo, pedido e associações',()=>{
  const f=fixture();f.state.settings.agendaEnabled=true;
  for(const body of [{...eventBody,orderId:'ausente'},{...eventBody,kind:'externo'},{...eventBody,startAt:'2026-02-30T14:00:00-03:00'},{...eventBody,startAt:'2026-12-21T14:00:00'},{...eventBody,endAt:'2026-12-21T13:00:00-03:00'},{...eventBody,timezone:'Fuso/Inexistente'},{...eventBody,resource:'\n'}])assert.throws(()=>f.api.saveCalendarEvent(body));
  assert.equal(f.state.calendarEvents.length,0);
  const event=f.api.saveCalendarEvent(eventBody).calendarEvents[0];assert.throws(()=>f.api.saveCalendarEvent({...eventBody,id:event.id,orderId:'order-b'}),/outro pedido/);assert.throws(()=>f.api.cancelCalendarEvent('ausente'),/não encontrado/);
  f.state.settings.agendaEnabled=false;assert.throws(()=>f.api.cancelCalendarEvent(event.id),/Ative/);assert.equal(f.state.calendarEvents[0].status,'active');
});
