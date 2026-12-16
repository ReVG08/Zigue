import { randomUUID } from 'node:crypto';

const fail = message => { throw new Error(message); };
const clean = (value,limit=500) => typeof value==='string' ? value.slice(0,limit).trim() : '';
const validTime = value => typeof value==='number' && Number.isFinite(value) && Number.isFinite(new Date(value).getTime());

export function ensureSchedulerState(state) {
  if (!state || typeof state!=='object') fail('Estado do agendador inválido.');
  if (!Array.isArray(state.scheduledMessages)) state.scheduledMessages=[];
  return state;
}

/**
 * Agendador de domínio síncrono. scheduleMessage/cancelForConversation participam
 * da transação que já executa o fluxo; processScheduled abre sua própria transação.
 * Os callbacks só podem gravar no domínio local, nunca executar envio externo.
 */
export function createScheduler({getRawState,tx,snapshot,now=()=>Date.now(),deliver=()=>({simulated:true}),onDelivered=()=>{}}) {
  const instant=value=>{const ms=value===undefined?now():value;if(!validTime(ms))fail('Relógio inválido para o agendador.');return ms;};
  const cancellationReason=(job,conversation)=>{
    if(!conversation)return 'A conversa não existe mais.';
    if(conversation.runId!==job.runId)return 'A execução da conversa foi substituída.';
    if(conversation.completed||conversation.sessionEnded||conversation.endedAt)return 'A execução da conversa foi encerrada.';
    if(conversation.nodeId!==job.nodeId)return 'A conversa já está em outra etapa.';
    return null;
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
      state.scheduledMessages.push(job);
      return job;
    },
    cancelForConversation(conversationId,runId,reason='Execução encerrada.') {
      const state=ensureSchedulerState(getRawState());let count=0;
      const at=new Date(instant()).toISOString();
      for(const job of state.scheduledMessages) {
        if(job.status!=='pending'||job.conversationId!==conversationId||(runId!==undefined&&job.runId!==runId))continue;
        job.status='cancelled';job.cancelledAt=at;job.reason=clean(reason)||'Execução encerrada.';count++;
      }
      return count;
    },
    processScheduled(options={}) {
      const at=instant(options.now);
      const limit=options.limit===undefined?100:Number(options.limit);
      if (!Number.isInteger(limit)||limit<1||limit>1000) fail('O lote do agendador deve conter de 1 a 1.000 mensagens.');
      const dueJobs=state=>state.scheduledMessages.map((job,index)=>({job,index})).filter(({job})=>{if(job.status!=='pending'||Date.parse(job.dueAt)>at||!Number.isFinite(Date.parse(job.dueAt)))return false;const conversation=state.conversations?.find(c=>c.id===job.conversationId);return cancellationReason(job,conversation)!==null||!conversation.paused;}).sort((a,b)=>Date.parse(a.job.dueAt)-Date.parse(b.job.dueAt)||a.index-b.index).slice(0,limit).map(({job})=>job);
      const state=ensureSchedulerState(getRawState());
      if(!dueJobs(state).length)return snapshot();
      return tx(()=>{
        const current=ensureSchedulerState(getRawState());
        for(const job of dueJobs(current)) {
          const conversation=current.conversations?.find(c=>c.id===job.conversationId);
          const reason=cancellationReason(job,conversation);
          if(reason){job.status='cancelled';job.cancelledAt=new Date(at).toISOString();job.reason=reason;continue;}
          if(conversation.paused)continue;
          const receipt=deliver(job,conversation);
          if(receipt && typeof receipt.then==='function')fail('O agendador aceita apenas entrega síncrona no domínio local.');
          if(receipt===false){job.lastAttemptAt=new Date(at).toISOString();job.lastError='Entrega local não confirmada.';continue;}
          job.status='sent';job.sentAt=new Date(at).toISOString();delete job.lastError;delete job.lastAttemptAt;
          const continuation=onDelivered(job,conversation);
          if(continuation && typeof continuation.then==='function')fail('A continuação do agendador deve ser síncrona no domínio local.');
        }
        return snapshot();
      });
    }
  };
  return api;
}
