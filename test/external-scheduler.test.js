import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createScheduler } from '../src/scheduler.js';
import { createEngine } from '../src/engine.js';

const input={conversationId:'c',runId:'run',nodeId:'later',text:'Synthetic scheduled reply',delayMinutes:2,next:'ask'};
function harness(initial){
 let state=initial?structuredClone(initial):{conversations:[{id:'c',provider:'waha',runId:'run',nodeId:'later',paused:false,completed:false,messages:[]}],scheduledMessages:[]};
 let continuations=0,deliveries=0,time=0;
 const snapshot=()=>structuredClone(state),tx=fn=>{const before=snapshot();try{return fn();}catch(error){state=before;throw error;}};
 const scheduler=createScheduler({getRawState:()=>state,tx,snapshot,now:()=>time,deliver:(job,c)=>{deliveries++;const message={id:'dispatch-'+deliveries,text:job.text};c.messages.push(message);return {deferred:true,messageId:message.id};},onDelivered:(job,c)=>{continuations++;c.nodeId=job.next;}});
 return {scheduler,tx,snapshot,get state(){return state;},get continuations(){return continuations;},get deliveries(){return deliveries;},set time(value){time=value;},schedule(){return tx(()=>scheduler.scheduleMessage(input));},queue(){scheduler.processScheduled({now:120000,activeProvider:'waha'});return state.scheduledMessages[0].dispatchMessageId;}};
}
const queued=()=>{const h=harness();h.schedule();const id=h.queue();return {h,id};};

test('external schedule creates one local outbox message and stays dispatching without advancing',()=>{
 const {h,id}=queued();assert(id);assert.equal(h.state.scheduledMessages[0].status,'dispatching');assert.equal(h.state.scheduledMessages[0].sentAt,undefined);assert.equal(h.state.conversations[0].nodeId,'later');assert.equal(h.continuations,0);assert.equal(h.deliveries,1);
});
test('external pending receipt is not sent or locally queued a second time by repeated ticks',()=>{
 const {h}=queued();for(let n=0;n<10;n++)h.scheduler.processScheduled({now:120000+n,activeProvider:'waha'});assert.equal(h.deliveries,1);assert.equal(h.state.conversations[0].messages.length,1);assert.equal(h.continuations,0);
});
test('only confirmed external receipt marks sent and follows the configured continuation once',()=>{
 const {h,id}=queued();h.time=130000;h.scheduler.completeExternal(id,{activeProvider:'waha'});assert.equal(h.state.scheduledMessages[0].status,'sent');assert.equal(h.state.scheduledMessages[0].sentAt,'1970-01-01T00:02:10.000Z');assert.equal(h.state.conversations[0].nodeId,'ask');assert.equal(h.continuations,1);
});
test('duplicate external receipt and unknown receipt are harmless and cannot advance twice',()=>{
 const {h,id}=queued();h.scheduler.completeExternal('unknown');h.scheduler.completeExternal(id);const state=h.snapshot();h.scheduler.completeExternal(id);h.scheduler.processScheduled({now:999999,activeProvider:'waha'});assert.deepEqual(h.snapshot(),state);assert.equal(h.continuations,1);
});
test('failed or uncertain external send without a confirmed receipt never advances the timer node',()=>{
 const {h}=queued();h.scheduler.processScheduled({now:999999});assert.equal(h.state.scheduledMessages[0].status,'dispatching');assert.equal(h.state.conversations[0].nodeId,'later');assert.equal(h.continuations,0);
});
test('restart preserves dispatch message identity and does not duplicate the external queue',()=>{
 const {h,id}=queued();const resumed=harness(JSON.parse(JSON.stringify(h.state)));resumed.scheduler.processScheduled({now:999999,activeProvider:'waha'});assert.equal(resumed.deliveries,0);assert.equal(resumed.state.scheduledMessages[0].dispatchMessageId,id);resumed.scheduler.completeExternal(id,{activeProvider:'waha'});assert.equal(resumed.continuations,1);
});
test('takeover before the due time suppresses external queueing',()=>{
 const h=harness();h.schedule();h.state.conversations[0].paused=true;h.scheduler.processScheduled({now:120000,activeProvider:'waha'});assert.equal(h.deliveries,0);assert.equal(h.state.scheduledMessages[0].status,'pending');h.state.conversations[0].paused=false;h.queue();assert.equal(h.deliveries,1);
});
test('takeover after local queueing holds a confirmed receipt until control explicitly returns',()=>{
 const {h,id}=queued();h.state.conversations[0].paused=true;h.scheduler.completeExternal(id,{activeProvider:'waha'});assert(h.state.scheduledMessages[0].externalConfirmedAt);assert.equal(h.state.scheduledMessages[0].status,'dispatching');assert.equal(h.continuations,0);h.scheduler.processScheduled({now:130000});assert.equal(h.continuations,0);h.state.conversations[0].paused=false;h.scheduler.processScheduled({now:140000,activeProvider:'waha'});assert.equal(h.continuations,1);assert.equal(h.deliveries,1);
});
test('a confirmed receipt held under human control survives restart and resumes only once',()=>{
 const {h,id}=queued();h.state.conversations[0].paused=true;h.scheduler.completeExternal(id);const resumed=harness(h.snapshot());resumed.scheduler.processScheduled({now:130000});assert.equal(resumed.continuations,0);resumed.state.conversations[0].paused=false;resumed.scheduler.processScheduled({now:140000});resumed.scheduler.completeExternal(id);assert.equal(resumed.continuations,1);assert.equal(resumed.deliveries,0);
});
test('explicit cancellation includes dispatching jobs and ignores delayed receipts',()=>{
 const {h,id}=queued();assert.equal(h.tx(()=>h.scheduler.cancelForConversation('c','run','Explicit restart')),1);h.scheduler.completeExternal(id);assert.equal(h.state.scheduledMessages[0].status,'cancelled');assert.equal(h.continuations,0);
});
for(const [name,change]of[
 ['run replaced',c=>{c.runId='new-run';}],['node changed',c=>{c.nodeId='other';}],['session ended',c=>{c.completed=true;}],['conversation provider changed',c=>{c.provider='meta';}]
])test('external receipt cancels stale schedule when '+name,()=>{
 const {h,id}=queued();change(h.state.conversations[0]);h.scheduler.completeExternal(id,{activeProvider:'waha'});assert.equal(h.state.scheduledMessages[0].status,'cancelled');assert.equal(h.continuations,0);
});
test('provider cutover cancels future external jobs immediately without waiting for their due time',()=>{
 const h=harness();h.schedule();h.scheduler.processScheduled({now:1,activeProvider:'meta'});assert.equal(h.state.scheduledMessages[0].status,'cancelled');assert.equal(h.deliveries,0);
});
test('provider cutover cancels dispatching jobs and old provider receipts cannot continue',()=>{
 const {h,id}=queued();h.scheduler.completeExternal(id,{activeProvider:'meta'});h.scheduler.completeExternal(id,{activeProvider:'waha'});assert.equal(h.state.scheduledMessages[0].status,'cancelled');assert.equal(h.continuations,0);
});

function engineSetup(t,provider='waha'){
 const dir=mkdtempSync(join(tmpdir(),'zigue-external-schedule-')),dbPath=join(dir,'state.sqlite');let time=0,engine=createEngine({dbPath,now:()=>time,externalDelivery:true});
 engine.saveFlow({id:'external-delay',name:'Synthetic external schedule',draft:{start:'later',nodes:[{id:'later',type:'message',label:'Later',prompt:'Synthetic delayed delivery',sendMode:'delay',delayMinutes:2,next:'ask'},{id:'ask',type:'text',label:'After',prompt:'Synthetic next question',next:'end'},{id:'end',type:'end',label:'End',prompt:'Synthetic end'}]}});engine.publishFlow('external-delay');
 engine.inbound({provider,eventId:'synthetic-first',contactId:'synthetic-contact',flowId:'external-delay',text:'hello'});
 t.after(()=>{engine.close();rmSync(dir,{recursive:true,force:true});});
 return {get engine(){return engine;},set time(value){time=value;},restart(){engine.close();engine=createEngine({dbPath,now:()=>time,externalDelivery:true});}};
}
test('engine nonmock runtime waits for confirmation across restart; extra inbound cannot bypass the timer',t=>{
 const h=engineSetup(t);let state=h.engine.getState();const id=state.conversations[0].id;h.engine.inbound({provider:'waha',eventId:'synthetic-extra',contactId:'synthetic-contact',text:'do not skip the timer'});assert.equal(h.engine.getState().conversations[0].nodeId,'later');h.time=120000;state=h.engine.processScheduled({activeProvider:'waha'});const messageId=state.scheduledMessages[0].dispatchMessageId;assert.equal(state.conversations[0].nodeId,'later');assert.equal(state.conversations[0].messages.filter(m=>m.direction==='out').length,1);h.restart();assert.equal(h.engine.processScheduled({activeProvider:'waha'}).scheduledMessages[0].dispatchMessageId,messageId);state=h.engine.completeScheduledDispatch(messageId,{activeProvider:'waha'});assert.equal(state.conversations[0].nodeId,'ask');assert.equal(state.conversations[0].messages.filter(m=>m.text==='Synthetic next question').length,1);h.engine.completeScheduledDispatch(messageId);assert.equal(h.engine.getState().conversations.find(c=>c.id===id).messages.filter(m=>m.text==='Synthetic next question').length,1);
});
test('engine mock schedules retain local semantics while externalDelivery is enabled',t=>{
 const h=engineSetup(t,'mock');h.time=120000;const state=h.engine.processScheduled({activeProvider:'meta'});assert.equal(state.scheduledMessages[0].status,'sent');assert.equal(state.conversations[0].nodeId,'ask');
});
test('manual PNG/PDF replies keep caption, original metadata and transport-key deduplication without feeding collection',t=>{
 const h=engineSetup(t),id=h.engine.getState().conversations[0].id;h.engine.setConversation(id,{paused:true});
 const png={id:'synthetic-photo',mime:'image/png',name:'photo.png',size:120},pdf={id:'synthetic-pdf',mime:'application/pdf',name:'original.pdf',size:250};
 h.engine.manualMessage(id,'Synthetic photo caption','manual-photo',png);h.engine.manualMessage(id,'Synthetic PDF caption','manual-pdf',pdf);h.engine.manualMessage(id,'Synthetic photo caption','manual-photo',png);h.engine.manualMessage(id,'','manual-attachment-only',pdf);
 const state=h.engine.getState(),c=state.conversations[0],messages=c.messages.filter(m=>m.transportKey);assert.equal(messages.length,3);assert.equal(messages[0].media.id,png.id);assert.equal(messages[0].text,'Synthetic photo caption');assert.equal(messages[1].media.id,pdf.id);assert.equal(messages[2].text,'');assert.equal(c.answers.length,0);assert.equal(c.nodeId,'later');
 const before=JSON.stringify(state);assert.throws(()=>h.engine.manualMessage(id,'','invalid',{id:'synthetic-invalid',mime:'text/html'}));assert.equal(JSON.stringify(h.engine.getState()),before);
});
