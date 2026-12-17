import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const failure=code=>Object.assign(new Error(code),{code});
/** Durable, single-provider outbox. An ambiguous network result is held for review, never automatically replayed. */
export function createDispatcher({dataDir,engine,media,integrations,getProvider,getProviderAccount=null,now=()=>Date.now()}){
  const db=new DatabaseSync(join(dataDir,'outbox.sqlite'));
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS outbox(id TEXT PRIMARY KEY,provider TEXT NOT NULL,epoch INTEGER NOT NULL,conversation_id TEXT NOT NULL,message_id TEXT,kind TEXT NOT NULL,fingerprint TEXT NOT NULL,status TEXT NOT NULL,receipt TEXT,error TEXT,created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS outbox_meta(id INTEGER PRIMARY KEY CHECK(id=1),epoch INTEGER NOT NULL);`);
  db.prepare("UPDATE outbox SET status='uncertain',error='delivery_uncertain' WHERE status='sending'").run();
  const epoch=()=>integrations.epoch();
  const active=()=>integrations.active();
  const conversation=id=>engine.getState().conversations.find(c=>c.id===id);
  const insert=(id,c,message,kind='automatic',status='pending',fingerprint='')=>db.prepare('INSERT OR IGNORE INTO outbox VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(id,c.provider,epoch(),c.id,message?.id||null,kind,fingerprint,status,null,null,now());
  function baseline(){
    engine.cancelExternalSchedules?.();
    const state=engine.getState();
    for(const c of state.conversations)for(const m of c.messages||[])if(m.direction==='out')insert('message:'+m.id,c,m,'automatic','historical');
    db.prepare("UPDATE outbox SET status='cancelled',error='provider_changed' WHERE epoch<>? AND status IN ('pending','failed')").run(epoch());
    db.prepare('INSERT INTO outbox_meta VALUES(1,?) ON CONFLICT(id) DO UPDATE SET epoch=excluded.epoch').run(epoch());
  }
  const previous=db.prepare('SELECT epoch FROM outbox_meta WHERE id=1').get();
  if(!previous||previous.epoch!==epoch())baseline();
  function synchronize(){
    if(db.prepare('SELECT epoch FROM outbox_meta WHERE id=1').get()?.epoch!==epoch())baseline();
    for(const c of engine.getState().conversations)for(const m of c.messages||[])if(m.direction==='out')insert('message:'+m.id,c,m,'automatic',c.provider===active()&&c.provider!=='mock'?'pending':'historical');
  }
  function lastInboundAt(c){const inbound=[...(c.messages||[])].reverse().find(m=>m.direction==='in');return inbound?.sourceTimestamp||inbound?.createdAt||null;}
  async function perform(row,{text,attachment,template,simulateFailure=false}={}){
    const c=conversation(row.conversation_id);
    if(!c||c.provider!==row.provider||row.epoch!==epoch()||(row.provider!=='mock'&&row.provider!==active())||(getProviderAccount&&c.provider!=='mock'&&c.providerAccount!==getProviderAccount(c.provider)))throw failure('provider_changed');
    const provider=getProvider(row.provider);
    db.prepare("UPDATE outbox SET status='sending',error=NULL WHERE id=?").run(row.id);
    let receipt;
    try{
      const args={contactId:c.contactId,text,idempotencyKey:row.id,lastInboundAt:lastInboundAt(c),simulateFailure};
      if(template)receipt=await provider.sendTemplate({...args,...template});
      else if(attachment){const file=media.get(attachment.id);if(!file)throw failure('media_missing');receipt=await provider.sendMedia({...args,buffer:media.read(file.id),mime:file.mime,name:file.name,caption:text});}
      else receipt=await provider.sendText(args);
      if(!receipt?.confirmed||!receipt.id)throw Object.assign(failure('delivery_uncertain'),{deliveryUncertain:true});
      db.prepare("UPDATE outbox SET status='sent',receipt=?,error=NULL WHERE id=?").run(String(receipt.id).slice(0,500),row.id);
    }catch(error){
      const uncertain=error.deliveryUncertain===true||error.uncertain===true;
      const code=uncertain?'delivery_uncertain':error.code==='provider_changed'?'provider_changed':['service_window_closed','META_CUSTOMER_WINDOW_CLOSED'].includes(error.code)?'service_window_closed':'delivery_failed';
      db.prepare('UPDATE outbox SET status=?,error=? WHERE id=?').run(uncertain?'uncertain':'failed',code,row.id);
      throw failure(code);
    }
    // Continuation persistence may fail after the transport accepted the message.
    // Keep the durable acknowledgement; never turn that into a retryable send.
    if(row.message_id)engine.completeScheduledDispatch?.(row.message_id,{activeProvider:active(),now:now()});
    return receipt;
  }
  return {
    synchronize,
    boundary(){if(db.prepare('SELECT epoch FROM outbox_meta WHERE id=1').get()?.epoch!==epoch())baseline();},
    lastInboundAt,
    async flush(){
      for(const job of engine.getState().scheduledMessages||[])if(job.status==='dispatching'&&job.dispatchMessageId){const ack=db.prepare("SELECT status FROM outbox WHERE message_id=? AND epoch=?").get(job.dispatchMessageId,epoch());if(ack?.status==='sent')engine.completeScheduledDispatch?.(job.dispatchMessageId,{activeProvider:active(),now:now()});}
      synchronize();const blocked=new Set();
      const jobs=db.prepare("SELECT * FROM outbox WHERE kind='automatic' AND status IN ('pending','failed','uncertain','sending') ORDER BY created_at,rowid").all();
      for(const row of jobs){
        if(blocked.has(row.conversation_id))continue;
        if(row.provider!==active()||row.epoch!==epoch()){if(row.status==='pending'||row.status==='failed')db.prepare("UPDATE outbox SET status='cancelled',error='provider_changed' WHERE id=?").run(row.id);continue;}
        const c=conversation(row.conversation_id);
        if(row.status!=='pending'||!c||c.paused){blocked.add(row.conversation_id);continue;}
        const m=c.messages.find(m=>m.id===row.message_id);
        if(!m||m.runId!==c.runId){db.prepare("UPDATE outbox SET status='cancelled' WHERE id=?").run(row.id);continue;}
        try{await perform(row,{text:m.text,attachment:m.media});}catch{blocked.add(row.conversation_id);}
      }
    },
    async sendDirect({id,conversationId,text,attachment,template,simulateFailure=false}){
      const c=conversation(conversationId);if(!c)throw failure('conversation_missing');
      if(c.provider!=='mock'&&(c.provider!==active()||(getProviderAccount&&c.providerAccount!==getProviderAccount(c.provider))))throw failure('provider_changed');
      const fingerprint=digest({text,attachment:attachment?.id||null,template:template||null});
      let row=db.prepare('SELECT * FROM outbox WHERE id=?').get(id);
      if(!row&&db.prepare("SELECT id FROM outbox WHERE conversation_id=? AND status IN ('uncertain','sending') LIMIT 1").get(c.id))throw failure('delivery_uncertain');
      if(!row){insert(id,c,null,'direct','pending',fingerprint);row=db.prepare('SELECT * FROM outbox WHERE id=?').get(id);}
      if(row.fingerprint!==fingerprint||row.conversation_id!==conversationId)throw failure('dispatch_key_conflict');
      if(row.provider!=='mock'&&(row.provider!==active()||row.epoch!==epoch()))throw failure('provider_changed');
      if(row.status==='sent')return {confirmed:true,id:row.receipt,duplicate:true};
      if(['uncertain','sending'].includes(row.status))throw failure('delivery_uncertain');
      if(row.status==='cancelled'||row.status==='historical')throw failure('provider_changed');
      return perform(row,{text,attachment,template,simulateFailure});
    },
    acknowledgeMessage(messageId){const state=engine.getState();for(const c of state.conversations){const m=c.messages.find(m=>m.id===messageId);if(m){insert('message:'+m.id,c,m,'automatic','sent');break;}}},
    async retry(id,{confirm=false}={}){
      if(confirm!==true)throw failure('dispatch_retry_confirmation_required');
      const row=db.prepare('SELECT * FROM outbox WHERE id=?').get(id);
      if(!row||row.kind!=='automatic'||row.status!=='failed')throw failure('dispatch_retry_unavailable');
      if(row.provider!==active()||row.epoch!==epoch())throw failure('provider_changed');
      db.prepare("UPDATE outbox SET status='pending',error=NULL WHERE id=?").run(id);await this.flush();return this.status();
    },
    status(){return db.prepare("SELECT id,provider,epoch,conversation_id AS conversationId,message_id AS messageId,kind,status,error,created_at AS createdAt FROM outbox WHERE status IN ('failed','uncertain','pending','sending') ORDER BY created_at DESC LIMIT 100").all();},
    close(){db.close();}
  };
}
