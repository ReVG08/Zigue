import { randomUUID } from 'node:crypto';

const fail = message => { throw new Error(message); };
const clean = (value,limit=500) => typeof value==='string' ? value.slice(0,limit).trim() : '';
const validTime = value => typeof value==='number' && Number.isFinite(value) && Number.isFinite(new Date(value).getTime());
const activeStatus=job=>['pending','dispatching'].includes(job.status);

export function ensureSchedulerState(state) {
  if (!state || typeof state!=='object') fail('Estado do agendador inválido.');
  if (!Array.isArray(state.scheduledMessages)) state.scheduledMessages=[];
  return state;
}

/** Synchronous domain scheduler. External I/O is owned by the durable dispatcher.
 * A deferred local message is not delivery: only completeExternal can acknowledge
 * it. All callbacks stay synchronous and share the engine's SQLite transaction.
 */
export function createScheduler({getRawState,tx,snapshot,now=()=>Date.now(),deliver=()=>({simulated:true}),onDelivered=()=>{}}) {
  const instant=value=>{const ms=value===undefined?now():value;if(!validTime(ms))fail('Relógio inválido para o agendador.');return ms;};
  const cancellationReason=(job,conversation,activeProvider)=>{
    if(!conversation)return 'A conversa não existe mais.';
    if(conversation.runId!==job.runId)return 'A execução da conversa foi substituída.';
    if(conversation.completed||conversation.sessionEnded||conversation.endedAt)return 'A execução da conversa foi encerrada.';
    if(conversation.nodeId!==job.nodeId)return 'A conversa já está em outra etapa.';
    const provider=job.provider||conversation.provider;
    if(job.provider&&conversation.provider!==job.provider)return 'O provedor da conversa mudou.';
    if(activeProvider!==undefined&&provider&&provider!=='mock'&&provider!==activeProvider)return 'O provedor da conversa mudou.';
    return null;
  };
  const cancel=(job,reason,at)=>{job.status='cancelled';job.cancelledAt=new Date(at).toISOString();job.reason=clean(reason)||'Execução encerrada.';};
  const finish=(job,conversation,at)=>{
    job.status='sent';job.sentAt=new Date(at).toISOString();delete job.lastError;delete job.lastAttemptAt;
    const continuation=onDelivered(job,conversation);
    if(continuation&&typeof continuation.then==='function')fail('A continuação do agendador deve ser síncrona no domínio local.');
  };
  const api={
    scheduleMessage(input) {
      if (!input || typeof input!=='object') fail('Agendamento inválido.');
      const state=ensureSchedulerState(getRawState());
      const conversationId=clean(input.conversationId,200),runId=clean(input.runId,200),nodeId=clean(input.nodeId,200);
      if (!conversationId || !runId || !nodeId) fail('O agendamento precisa de conversa, execução e etapa.');
      const conversation=state.conversations?.find(c=>c.id===conversationId);
      if (!conversation || conversation.runId!==runId) fail('A execução do agendamento não está ativa nesta conversa.');
      if (conversation.completed || conversation.sessionEnded || conversation.endedAt) fail('A conversa já foi encerrada para esta execução.');
      if (typeof input.text!=='string' || input.text.length>20000) fail('A mensagem agendada precisa ser um texto de até 20.000 caracteres.');
      if (input.delayMinutes===null || input.delayMinutes===undefined || input.delayMinutes==='') fail('Defina o atraso em minutos.');
      const delay=Number(input.delayMinutes);
      if (!Number.isFinite(delay) || delay<0) fail('O atraso deve ser um número de minutos maior ou igual a zero.');
      const at=instant(),due=at+delay*60000;
      if (!validTime(due)) fail('O atraso informado ultrapassa uma data válida.');
      const idempotencyKey=clean(input.idempotencyKey ?? nodeId,300);
      if (!idempotencyKey || /[\x00-\x1f]/.test(idempotencyKey)) fail('Chave de agendamento inválida.');
      const existing=state.scheduledMessages.find(job=>job.conversationId===conversationId&&job.runId===runId&&(job.idempotencyKey||job.nodeId)===idempotencyKey);
      if (existing) return existing;
      const job={id:randomUUID(),conversationId,runId,nodeId,idempotencyKey,text:input.text,next:clean(input.next,200)||null,delayMinutes:delay,createdAt:new Date(at).toISOString(),dueAt:new Date(due).toISOString(),status:'pending'};
      if(conversation.provider)job.provider=conversation.provider;
      state.scheduledMessages.push(job);return job;
    },
    cancelForConversation(conversationId,runId,reason='Execução encerrada.') {
      const state=ensureSchedulerState(getRawState());let count=0;const at=instant();
      for(const job of state.scheduledMessages){
        if(!activeStatus(job)||job.conversationId!==conversationId||(runId!==undefined&&job.runId!==runId))continue;
        cancel(job,reason,at);count++;
      }
      return count;
    },
    // Invoke only after a durable provider receipt, never merely after queuing.
    completeExternal(messageId,options={}) {
      const state=ensureSchedulerState(getRawState()),job=state.scheduledMessages.find(j=>j.status==='dispatching'&&j.dispatchMessageId===messageId);
      if(!job)return snapshot();
      return tx(()=>{
        const current=ensureSchedulerState(getRawState()),currentJob=current.scheduledMessages.find(j=>j.id===job.id);
        if(currentJob.status!=='dispatching')return snapshot();
        const at=instant(options.now),conversation=current.conversations?.find(c=>c.id===currentJob.conversationId),reason=cancellationReason(currentJob,conversation,options.activeProvider);
        if(reason){cancel(currentJob,reason,at);return snapshot();}
        currentJob.externalConfirmedAt||=new Date(at).toISOString();
        if(!conversation.paused)finish(currentJob,conversation,at);
        return snapshot();
      });
    },
    processScheduled(options={}) {
      const at=instant(options.now),limit=options.limit===undefined?100:Number(options.limit);
      if (!Number.isInteger(limit)||limit<1||limit>1000) fail('O lote do agendador deve conter de 1 a 1.000 mensagens.');
      const dueJobs=state=>state.scheduledMessages.map((job,index)=>({job,index})).filter(({job})=>{
        if(!activeStatus(job))return false;
        const conversation=state.conversations?.find(c=>c.id===job.conversationId);
        if(cancellationReason(job,conversation,options.activeProvider)!==null)return true;
        if(conversation.paused)return false;
        if(job.status==='dispatching')return !!job.externalConfirmedAt;
        return Number.isFinite(Date.parse(job.dueAt))&&Date.parse(job.dueAt)<=at;
      }).sort((a,b)=>Date.parse(a.job.dueAt)-Date.parse(b.job.dueAt)||a.index-b.index).slice(0,limit).map(({job})=>job);
      const state=ensureSchedulerState(getRawState());if(!dueJobs(state).length)return snapshot();
      return tx(()=>{
        const current=ensureSchedulerState(getRawState());
        for(const job of dueJobs(current)){
          const conversation=current.conversations?.find(c=>c.id===job.conversationId),reason=cancellationReason(job,conversation,options.activeProvider);
          if(reason){cancel(job,reason,at);continue;}
          if(conversation.paused)continue;
          if(job.status==='dispatching'){if(job.externalConfirmedAt)finish(job,conversation,at);continue;}
          const receipt=deliver(job,conversation);
          if(receipt&&typeof receipt.then==='function')fail('O agendador aceita apenas entrega síncrona no domínio local.');
          if(receipt===false){job.lastAttemptAt=new Date(at).toISOString();job.lastError='Entrega local não confirmada.';continue;}
          if(receipt?.deferred===true){
            if(typeof receipt.messageId!=='string'||!receipt.messageId||receipt.messageId.length>200)fail('Identificador inválido.');
            job.status='dispatching';job.dispatchMessageId=receipt.messageId;job.dispatchStartedAt=new Date(at).toISOString();continue;
          }
          finish(job,conversation,at);
        }
        return snapshot();
      });
    }
  };
  return api;
}
