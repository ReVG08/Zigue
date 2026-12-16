import test from 'node:test';
import assert from 'node:assert/strict';
import {ensureSchedulerState,createScheduler} from '../src/scheduler.js';

function harness({initial,clock=0,deliverFailure=false,continuationFailure=false}={}) {
  let state=ensureSchedulerState(initial?structuredClone(initial):{conversations:[{id:'c-a',runId:'run-a',nodeId:'later',paused:false,completed:false,messages:[]}]});
  let currentTime=clock,delivered=0,continued=0,commits=0;
  const snapshot=()=>structuredClone(state);
  const tx=fn=>{const before=snapshot();try{const result=fn();commits++;return result;}catch(error){state=before;throw error;}};
  const scheduler=createScheduler({getRawState:()=>state,tx,snapshot,now:()=>currentTime,deliver:(job,c)=>{if(deliverFailure)return false;delivered++;c.messages.push({id:job.id,text:job.text});},onDelivered:(job,c)=>{if(continuationFailure)throw new Error('falha de continuação');continued++;c.nodeId=job.next;}});
  return {scheduler,tx,snapshot,setTime:value=>{currentTime=value;},get state(){return state;},get delivered(){return delivered;},get continued(){return continued;},get commits(){return commits;}};
}
const body={conversationId:'c-a',runId:'run-a',nodeId:'later',text:'Mensagem fictícia agendada',delayMinutes:2,next:'end'};

test('agenda persiste uma mensagem por execução/etapa e só processa no horário devido',()=>{
  const h=harness();const job=h.tx(()=>h.scheduler.scheduleMessage(body));
  assert.equal(job.status,'pending');assert.equal(job.dueAt,'1970-01-01T00:02:00.000Z');assert.equal(h.tx(()=>h.scheduler.scheduleMessage({...body,text:'não substituir'})).id,job.id);assert.equal(h.state.scheduledMessages.length,1);
  const commits=h.commits;h.scheduler.processScheduled({now:119999});assert.equal(h.delivered,0);assert.equal(h.commits,commits);
  const sent=h.scheduler.processScheduled({now:120000});assert.equal(sent.scheduledMessages[0].status,'sent');assert.equal(sent.scheduledMessages[0].sentAt,'1970-01-01T00:02:00.000Z');assert.equal(h.delivered,1);assert.equal(h.continued,1);assert.equal(h.state.conversations[0].nodeId,'end');
  h.scheduler.processScheduled({now:999999});assert.equal(h.delivered,1);assert.equal(h.continued,1);
});

test('restart com estado serializado conserva pendências e confirma só uma entrega local',()=>{
  let h=harness();h.tx(()=>h.scheduler.scheduleMessage(body));
  const persisted=JSON.parse(JSON.stringify(h.state));h=harness({initial:persisted,clock:200000});h.scheduler.processScheduled();assert.equal(h.delivered,1);assert.equal(h.state.conversations[0].messages.length,1);
  const afterDelivery=JSON.parse(JSON.stringify(h.state));const restarted=harness({initial:afterDelivery,clock:300000});restarted.scheduler.processScheduled();assert.equal(restarted.delivered,0);assert.equal(restarted.state.conversations[0].messages.length,1);
  const sameJob=restarted.tx(()=>restarted.scheduler.scheduleMessage(body));assert.equal(sameJob.status,'sent');assert.equal(restarted.state.scheduledMessages.length,1);
});

test('pausa mantém agendamento vencido pendente e retomada entrega uma vez',()=>{
  const h=harness();h.tx(()=>h.scheduler.scheduleMessage(body));h.state.conversations[0].paused=true;
  h.scheduler.processScheduled({now:120000});assert.equal(h.state.scheduledMessages[0].status,'pending');assert.equal(h.delivered,0);
  h.scheduler.processScheduled({now:180000});assert.equal(h.delivered,0);
  h.state.conversations[0].paused=false;h.scheduler.processScheduled({now:180000});assert.equal(h.delivered,1);assert.equal(h.state.scheduledMessages[0].status,'sent');h.scheduler.processScheduled({now:180001});assert.equal(h.delivered,1);
});

test('execução substituída, etapa alterada, conversa ausente ou encerrada cancelam sem enviar',()=>{
  for(const change of [c=>{c.runId='run-b';},c=>{c.nodeId='other';},c=>{c.completed=true;},c=>{c.sessionEnded=true;},c=>{c.endedAt='1970-01-01T00:01:00.000Z';},(_,s)=>{s.conversations=[];}]){
    const h=harness();h.tx(()=>h.scheduler.scheduleMessage(body));change(h.state.conversations[0],h.state);h.scheduler.processScheduled({now:120000});assert.equal(h.state.scheduledMessages[0].status,'cancelled');assert.equal(h.delivered,0);assert.equal(h.continued,0);assert(h.state.scheduledMessages[0].reason);
  }
});

test('cancelar execução preserva histórico e não cancela outras conversas ou execuções',()=>{
  const h=harness();h.state.conversations.push({id:'c-b',runId:'run-b',nodeId:'later',messages:[]});h.tx(()=>h.scheduler.scheduleMessage(body));h.tx(()=>h.scheduler.scheduleMessage({...body,conversationId:'c-b',runId:'run-b'}));
  assert.equal(h.tx(()=>h.scheduler.cancelForConversation('c-a','run-wrong','não deve cancelar')),0);
  assert.equal(h.tx(()=>h.scheduler.cancelForConversation('c-a','run-a','Retorno ao menu.')),1);assert.equal(h.state.scheduledMessages[0].reason,'Retorno ao menu.');assert.equal(h.state.scheduledMessages[1].status,'pending');
  h.scheduler.processScheduled({now:120000});assert.equal(h.delivered,1);assert.equal(h.state.scheduledMessages.length,2);assert.equal(h.state.scheduledMessages[0].status,'cancelled');assert.equal(h.state.scheduledMessages[1].status,'sent');
});

test('chave explícita permite nova visita ao mesmo nó sem duplicar reentrega da visita',()=>{
  const h=harness();const first=h.tx(()=>h.scheduler.scheduleMessage({...body,idempotencyKey:'later:visit-1'}));h.scheduler.processScheduled({now:120000});h.state.conversations[0].nodeId='later';h.setTime(120000);
  assert.equal(h.tx(()=>h.scheduler.scheduleMessage({...body,idempotencyKey:'later:visit-1'})).id,first.id);
  const second=h.tx(()=>h.scheduler.scheduleMessage({...body,idempotencyKey:'later:visit-2'}));assert.notEqual(second.id,first.id);assert.equal(h.state.scheduledMessages.length,2);h.scheduler.processScheduled({now:240000});assert.equal(h.delivered,2);
});

test('lote respeita prazo e ordem de criação; atraso zero só entrega no próximo processamento',()=>{
  const h=harness();h.state.conversations.push({id:'c-b',runId:'run-b',nodeId:'later',messages:[]},{id:'c-c',runId:'run-c',nodeId:'later',messages:[]});
  h.tx(()=>h.scheduler.scheduleMessage({...body,delayMinutes:0}));assert.equal(h.delivered,0);h.tx(()=>h.scheduler.scheduleMessage({...body,conversationId:'c-b',runId:'run-b',delayMinutes:0}));h.tx(()=>h.scheduler.scheduleMessage({...body,conversationId:'c-c',runId:'run-c',delayMinutes:1}));
  h.scheduler.processScheduled({now:60000,limit:1});assert.equal(h.state.scheduledMessages[0].status,'sent');assert.equal(h.state.scheduledMessages[1].status,'pending');assert.equal(h.delivered,1);h.scheduler.processScheduled({now:60000});assert.equal(h.delivered,3);
});

test('entrega sem confirmação permanece pendente e falha na continuação reverte a transação local',()=>{
  const failed=harness({deliverFailure:true});failed.tx(()=>failed.scheduler.scheduleMessage(body));failed.scheduler.processScheduled({now:120000});assert.equal(failed.state.scheduledMessages[0].status,'pending');assert.match(failed.state.scheduledMessages[0].lastError,/não confirmada/);assert.equal(failed.continued,0);
  const h=harness({continuationFailure:true});h.tx(()=>h.scheduler.scheduleMessage(body));assert.throws(()=>h.scheduler.processScheduled({now:120000}),/falha de continuação/);assert.equal(h.state.scheduledMessages[0].status,'pending');assert.equal(h.state.conversations[0].messages.length,0);assert.equal(h.state.conversations[0].nodeId,'later');
});

test('valida contexto, atraso, texto, relógio e tamanho do lote sem depender de espera real',()=>{
  const h=harness();
  for(const invalid of [{...body,runId:'ausente'},{...body,conversationId:'ausente'},{...body,delayMinutes:-1},{...body,delayMinutes:Infinity},{...body,delayMinutes:null},{...body,text:'x'.repeat(20001)},{...body,idempotencyKey:'\n'}])assert.throws(()=>h.tx(()=>h.scheduler.scheduleMessage(invalid)));
  assert.equal(h.state.scheduledMessages.length,0);
  for(const args of [{now:NaN},{limit:0},{limit:1.5},{limit:1001}])assert.throws(()=>h.scheduler.processScheduled(args));
  h.state.conversations[0].completed=true;assert.throws(()=>h.tx(()=>h.scheduler.scheduleMessage(body)),/encerrada/);
});


test('uma conversa pausada não bloqueia outras mensagens vencidas no mesmo lote',()=>{
  const h=harness();h.state.conversations.push({id:'c-b',runId:'run-b',nodeId:'later',messages:[]});
  h.tx(()=>h.scheduler.scheduleMessage(body));h.tx(()=>h.scheduler.scheduleMessage({...body,conversationId:'c-b',runId:'run-b'}));h.state.conversations[0].paused=true;
  h.scheduler.processScheduled({now:120000,limit:1});assert.equal(h.delivered,1);assert.equal(h.state.scheduledMessages[0].status,'pending');assert.equal(h.state.scheduledMessages[1].status,'sent');
  h.state.conversations[0].paused=false;h.scheduler.processScheduled({now:180000,limit:1});assert.equal(h.delivered,2);assert.equal(h.state.scheduledMessages[0].status,'sent');
});
