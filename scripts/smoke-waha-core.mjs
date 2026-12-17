// Run only against the disposable CI Compose service; never print/store the QR.
// stdin usage is supported from /app, with no scripts copied into the image.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const {createWahaProvider}=await import(new URL('./src/providers.js','file://'+process.cwd()+'/'));

export async function smokeWahaCore({baseUrl,apiKey,secret,isolated=false,fetchImpl=fetch,now=Date.now,wait=ms=>new Promise(r=>setTimeout(r,ms))}={}){
  assert.equal(isolated,true,'An explicitly disposable empty-session environment is required.');
  const base=new URL(baseUrl);
  assert.equal(base.origin,'http://waha:3000','Only the private Compose waha service is accepted.');
  assert.equal(base.href,base.origin+'/');
  assert(typeof apiKey==='string'&&apiKey.length>=32,'A private API key is required.');
  assert(typeof secret==='string'&&secret.length>=32,'A private HMAC key is required.');
  async function api(path,key=apiKey){
    const response=await fetchImpl(new URL(path,base),{headers:key?{'X-Api-Key':key}:{},redirect:'error',signal:AbortSignal.timeout(8000)});
    return response;
  }
  const denied=await api('/api/sessions?all=true',null);assert([401,403].includes(denied.status),'The upstream session API must reject a missing key.');
  const versionResponse=await api('/api/server/version');assert.equal(versionResponse.status,200);
  const info=await versionResponse.json();assert.equal(info.version,'2026.11.1');assert.equal(info.engine,'WEBJS');assert.equal(info.tier,'CORE');
  const listResponse=await api('/api/sessions?all=true');assert.equal(listResponse.status,200);
  const sessions=await listResponse.json();assert(Array.isArray(sessions)&&sessions.length===0,'Smoke refuses any existing session, including STOPPED sessions.');
  const p=createWahaProvider({baseUrl,apiKey,secret,fetchImpl});let created=false,latestStatus='ABSENT';
  try{
    const session=await p.bootstrapSession({webhookUrl:'http://app:3210/api/webhooks/waha'});created=true;latestStatus=session.status;
    assert.notEqual(latestStatus,'WORKING','Smoke refuses a paired account.');
    const rawSessionResponse=await api('/api/sessions/default');assert.equal(rawSessionResponse.status,200);
    const stored=await rawSessionResponse.json();
    assert(stored.config.webhooks.some(h=>h.url==='http://app:3210/api/webhooks/waha'&&h.events.includes('message')&&h.hmac?.key===secret),'The signed callback must be stored by upstream.');
    const deadline=now()+60000;let verified=false;
    while(now()<deadline){
      const current=await p.getSession();latestStatus=current.status;assert.notEqual(latestStatus,'WORKING','Smoke refuses a paired account.');
      if(latestStatus==='SCAN_QR_CODE'){
        const qr=await p.getQr();assert.equal(qr.mime,'image/png');assert(qr.buffer.length>0);verified=true;break;
      }
      if(latestStatus==='FAILED')throw new Error('Upstream engine reached FAILED before providing an unpaired QR.');
      await wait(1000);
    }
    assert.equal(verified,true,'The unpaired upstream QR was not available before the controlled deadline.');
    return {version:info.version,engine:info.engine,tier:info.tier,apiAuthentication:true,signedCallback:true,qrPngVerified:true,paired:false};
  }finally{
    // Stop only the empty session created here. Never log out, delete or touch volumes.
    if(created&&latestStatus!=='WORKING')await p.stopSession();
  }
}
const direct=!process.argv[1]||resolve(process.argv[1])===fileURLToPath(import.meta.url);
if(direct){
  try{
    const result=await smokeWahaCore({baseUrl:process.env.WAHA_URL,apiKey:process.env.WAHA_API_KEY,secret:process.env.WEBHOOK_SECRET,isolated:process.env.ZIGUE_CORE_SMOKE==='isolated-empty-session'});
    console.log('Upstream Core smoke passed: '+JSON.stringify(result));
  }catch(error){console.error('Upstream Core smoke failed: '+String(error.message).slice(0,200));process.exitCode=1;}
}
