import {test as base,expect} from '@playwright/test';
import{mkdirSync,mkdtempSync,rmSync}from'node:fs';
import{resolve,join}from'node:path';
import{once}from'node:events';
import{createApp}from'../../server.js';
import{makePNG}from'../helpers.js';
  const test=base.extend({integration:[async({},use)=>{
    const root=resolve('.artifacts/integration-ui-state');mkdirSync(root,{recursive:true});const dir=mkdtempSync(join(root,'run-'));
    const calls={bootstrap:0,qr:0,subscribe:0,validate:0,removed:[],ensure:0,templates:[]};let subscribed=false,cleanupFailed=true,wahaStatus='STOPPED',templateFailure=false;
    const png=makePNG(),config={token:'synthetic-ui-meta-token',appSecret:'synthetic-ui-app-secret',verifyToken:'synthetic-ui-verify-token',phoneNumberId:'30003',wabaId:'20002',appId:'10001',webhookUrl:'https://zigue.example.test/api/webhooks/meta'};
    const ready=()=>({ready:subscribed,identityVerified:true,scopesVerified:true,subscribed,webhookVerified:true,phoneReady:true,issues:subscribed?[]:['META_WABA_NOT_SUBSCRIBED']});
    const meta={validateConfiguration:async()=>{calls.validate++;return ready();},subscribeWebhook:async({confirm})=>{expect(confirm).toBe(true);calls.subscribe++;subscribed=true;return{success:true};},verifyChallenge:query=>query.get('hub.verify_token')===config.verifyToken?query.get('hub.challenge'):null,sendText:async()=>({confirmed:true,id:'synthetic-ui-text'}),sendMedia:async()=>({confirmed:true,id:'synthetic-ui-media'}),sendTemplate:async payload=>{calls.templates.push(payload);if(templateFailure){const error=new Error('META_TEMPLATE_NOT_APPROVED');error.code='META_TEMPLATE_NOT_APPROVED';throw error;}return{confirmed:true,id:'synthetic-ui-template'};}};
    const waha={bootstrapSession:async()=>{calls.bootstrap++;wahaStatus='SCAN_QR_CODE';return{status:wahaStatus};},getSession:async()=>({status:wahaStatus}),getQr:async()=>{calls.qr++;return{buffer:png,mime:'image/png'};},sendText:async()=>({confirmed:true,id:'synthetic-ui-waha'}),sendMedia:async()=>({confirmed:true,id:'synthetic-ui-waha-media'})};
    const app=createApp({dataDir:dir,provider:'waha',wahaUrl:'http://waha:3000',wahaApiKey:'synthetic-ui-waha-key',webhookSecret:'synthetic-ui-webhook-secret',wahaManaged:true,providerClients:{waha,meta},hostBridge:{ensureWaha:async()=>{calls.ensure++;return{status:'present',managed:true};},removeWaha:async input=>{calls.removed.push(input);return{status:cleanupFailed?'failed':'removed',managed:true};}}});
    app.server.listen(0,'127.0.0.1');await once(app.server,'listening');const url='http://127.0.0.1:'+app.server.address().port;
    try{await use({app,url,config,calls,png,setCleanupFailure:value=>{cleanupFailed=value;},setWahaStatus:value=>{wahaStatus=value;},setTemplateFailure:value=>{templateFailure=value;}});}finally{await app.close();rmSync(dir,{recursive:true,force:true});}
  },{scope:'test'}]});
  async function setup(page,f,locale='pt-BR'){const response=await page.request.post(f.url+'/api/setup',{headers:{'X-Zigue':'1'},data:{username:'synthetic-operator',name:'Synthetic operator',password:'Synthetic UI password 2026!',locale}});expect(response.status()).toBe(201);await page.goto(f.url+'/#settings');await page.locator('#whatsapp-integrations-settings').waitFor({state:'attached'});if(page.viewportSize().width<=767){const parent=page.locator('details.mobile-settings-section').filter({has:page.locator('#whatsapp-integrations-settings')});if(await parent.count()&&!await parent.evaluate(el=>el.open))await parent.locator('summary').first().click();}await page.locator('[data-active-provider]').waitFor();}
  async function openSettings(page,f){await page.goto(f.url+'/#settings');await page.reload();await page.locator('#whatsapp-integrations-settings').waitFor({state:'attached'});if(page.viewportSize().width<=767){const parent=page.locator('details.mobile-settings-section').filter({has:page.locator('#whatsapp-integrations-settings')});if(await parent.count()&&!await parent.evaluate(el=>el.open))await parent.locator('summary').first().click();}await page.locator('[data-active-provider]').waitFor();}
  async function fillMeta(page,f){const form=page.locator('[data-integration-form=meta]');for(const[key,value]of Object.entries(f.config))await form.locator(`[name="${key}"]`).fill(value);await form.locator('button[type=submit]').click();await expect(form.locator('[name=token]')).toHaveValue('');await expect(page.locator('[data-integration-readiness]')).toContainText('Configuração ainda não pronta');}
  async function handshake(page,f){const response=await page.request.get(f.url+'/api/webhooks/meta?'+new URLSearchParams({'hub.mode':'subscribe','hub.verify_token':f.config.verifyToken,'hub.challenge':'synthetic-challenge'}));expect(response.status()).toBe(200);}
  test('Integração real na UI: QR autenticado, Meta explícita, limpeza recuperável e retorno WAHA sem migrar dados',async({page,integration:f})=>{
    await setup(page,f);expect(f.calls.qr).toBe(0);await page.locator('[data-integration-action=bootstrap-waha]').click();await expect(page.locator('#integration-switch-dialog')).toContainText('Nenhum serviço externo será alterado');await page.locator('[data-integration-action=cancel-switch]').click();expect(f.calls.bootstrap).toBe(0);
    await page.locator('[data-integration-action=bootstrap-waha]').click();await page.locator('#integration-switch-dialog [name=confirm]').check();await page.locator('#integration-switch-dialog button[type=submit]').click();await expect.poll(()=>f.calls.bootstrap).toBe(1);
    await page.locator('[data-integration-action=show-qr]').click();await expect(page.locator('.integration-qr img')).toHaveAttribute('src','data:image/png;base64,'+f.png.toString('base64'));expect(f.calls.qr).toBe(1);const unauth=await page.context().browser().newContext();expect((await unauth.request.get(f.url+'/api/integrations/waha/qr')).status()).toBe(401);await unauth.close();await page.locator('[data-integration-action=hide-qr]').click();await expect(page.locator('.integration-qr img')).toHaveCount(0);
    await fillMeta(page,f);const safe=await(await page.request.get(f.url+'/api/integrations')).json();for(const secret of[f.config.token,f.config.appSecret,f.config.verifyToken]){expect(JSON.stringify(safe)).not.toContain(secret);expect(await page.locator('#whatsapp-integrations-settings').innerHTML()).not.toContain(secret);}
    await page.locator('.integration-webhook-help summary').click();await page.locator('[data-integration-action=subscribe-meta]').click();expect(f.calls.subscribe).toBe(0);await expect(page.locator('.integration-feedback.error')).toContainText('Confirme a autorização');
    await page.locator('[data-subscribe-consent]').check();await page.locator('[data-integration-action=subscribe-meta]').click();await expect.poll(()=>f.calls.subscribe).toBe(1);await handshake(page,f);await page.locator('[data-integration-action=validate-meta]').click();await expect(page.locator('[data-integration-readiness]')).toContainText('Configuração validada');
    await page.locator('[data-integration-action=request-meta]').click();const dialog=page.locator('#integration-switch-dialog');await expect(dialog).toContainText('Os volumes não serão excluídos');await expect(dialog).toContainText('Um WAHA externo não será alterado');await expect(dialog).toContainText('Não há migração automática de número');await expect(dialog).toContainText('O Zigue preservará as conversas e os pedidos');expect(f.calls.removed).toHaveLength(0);await page.locator('[data-integration-action=cancel-switch]').click();expect(f.calls.removed).toHaveLength(0);
    await page.locator('[data-integration-action=request-meta]').click();await dialog.locator('[name=confirm]').check();await dialog.locator('button[type=submit]').click();await expect(page.locator('[data-active-provider=meta]')).toBeVisible();await expect(page.locator('.integration-cleanup')).toContainText('Falha na limpeza');expect(f.calls.removed).toHaveLength(1);
    f.setCleanupFailure(false);await page.locator('[data-integration-action=retry-cleanup]').click();await expect(page.locator('.integration-cleanup')).toContainText('Limpeza concluída');expect(f.calls.removed).toHaveLength(2);expect(f.calls.removed[0].operationId).toBe(f.calls.removed[1].operationId);
    f.setWahaStatus('WORKING');await page.locator('[data-integration-action=request-waha]').click();await expect(dialog).toContainText('somente seu próprio contêiner WAHA');await dialog.locator('[name=confirm]').check();const switched=page.waitForRequest(r=>r.url().endsWith('/api/integrations/waha/activate'));await dialog.locator('button[type=submit]').click();expect((await switched).postDataJSON()).toEqual({confirm:true,confirmOwnership:true});await expect(page.locator('[data-active-provider=waha]')).toBeVisible();
  });
  test('Integrações nos cinco idiomas e três temas, sem segredos nem overflow em 360/390/430',async({page,integration:f},info)=>{
    test.setTimeout(180000);await setup(page,f);const labels={'pt-BR':'Salvar e validar Meta',en:'Save and validate Meta',es:'Guardar y validar Meta',ru:'Сохранить и проверить Meta',id:'Simpan dan validasi Meta'};
    for(const locale of Object.keys(labels)){expect((await page.request.patch(f.url+'/api/account/locale',{headers:{'X-Zigue':'1'},data:{locale}})).status()).toBe(200);await openSettings(page,f);await expect(page.locator('[data-integration-form=meta] button[type=submit]')).toHaveText(labels[locale]);for(const input of await page.locator('[data-integration-secret]').all())await expect(input).toHaveValue('');}
    await page.request.patch(f.url+'/api/account/locale',{headers:{'X-Zigue':'1'},data:{locale:'ru'}});
    for(const width of[360,390,430])for(const theme of['glass','neobrutal','classic']){await page.setViewportSize({width,height:844});await page.request.patch(f.url+'/api/appearance',{headers:{'X-Zigue':'1'},data:{theme}});await openSettings(page,f);await expect(page.locator('html')).toHaveAttribute('data-theme',theme);const bounds=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));expect(bounds.scroll).toBeLessThanOrEqual(bounds.width+1);await page.locator('#whatsapp-integrations-settings').scrollIntoViewIfNeeded();await page.screenshot({path:info.outputPath(`integrations-${theme}-${width}.png`)});}
    expect(f.calls.bootstrap).toBe(0);expect(f.calls.qr).toBe(0);expect(f.calls.removed).toHaveLength(0);
  });

  test('Modelo Meta é composto por humano, exige consentimento e mantém a mesma chave na falha e no duplo envio',async({page,integration:f})=>{
    await setup(page,f);
    expect((await page.request.put(f.url+'/api/integrations/meta',{headers:{'X-Zigue':'1'},data:f.config})).status()).toBe(200);
    await handshake(page,f);
    expect((await page.request.post(f.url+'/api/integrations/meta/subscribe',{headers:{'X-Zigue':'1'},data:{confirm:true}})).status()).toBe(200);
    const checked=await(await page.request.post(f.url+'/api/integrations/meta/validate',{headers:{'X-Zigue':'1'},data:{}})).json();
    expect(checked.meta.validation.ready).toBe(true);
    expect((await page.request.post(f.url+'/api/integrations/meta/activate',{headers:{'X-Zigue':'1'},data:{confirm:true,confirmationRevision:checked.meta.confirmationRevision}})).status()).toBe(200);
    f.app.engine.inbound({provider:'meta',providerAccount:f.config.phoneNumberId,eventId:'synthetic-ui-template-contact',contactId:'15550000001',name:'Synthetic template contact',flowId:'pet',text:'oi'});
    const c=f.app.engine.getState().conversations.find(c=>c.contactId==='15550000001');
    await page.goto(f.url+'/#inbox');await page.reload();
    await expect(page.locator('[data-integration-action=compose-template]')).toHaveCount(0);
    await page.locator('[data-action=toggle-pause]').click();
    await expect(page.locator('[data-integration-action=compose-template]')).toBeVisible();
    await page.locator('[data-integration-action=compose-template]').click();
    const dialog=page.locator('#integration-switch-dialog'),form=dialog.locator('form');
    await expect(dialog).toContainText('Não há envio alternativo de texto livre');
    await form.locator('[name=name]').fill('approved_fixture');await form.locator('[name=language]').fill('en_US');await form.locator('[name=bodyParameters]').fill('Nome original\nEntrega amanhã');
    await form.locator('button[type=submit]').click();expect(f.calls.templates).toHaveLength(0);
    await form.locator('[name=contactOptIn]').check();f.setTemplateFailure(true);
    const rejected=page.waitForResponse(r=>r.url().endsWith('/template')&&r.request().method()==='POST');
    await form.locator('button[type=submit]').click();const first=await rejected;expect(first.status()).toBeGreaterThanOrEqual(400);const firstBody=first.request().postDataJSON();
    await expect(dialog).toBeVisible();await expect(dialog.locator('[data-integration-modal-feedback]')).not.toBeEmpty();await expect(form.locator('[name=bodyParameters]')).toHaveValue('Nome original\nEntrega amanhã');expect(f.calls.templates).toHaveLength(1);
    f.setTemplateFailure(false);const accepted=page.waitForResponse(r=>r.url().endsWith('/template')&&r.request().method()==='POST');
    await form.evaluate(el=>{el.requestSubmit();el.requestSubmit();});const second=await accepted;expect(second.status()).toBe(200);expect(second.request().postDataJSON().idempotencyKey).toBe(firstBody.idempotencyKey);
    await expect(dialog).toHaveCount(0);expect(f.calls.templates).toHaveLength(2);expect(f.calls.templates[1].optInConfirmed).toBe(true);expect(f.calls.templates[1].template).toEqual({name:'approved_fixture',language:'en_US',components:[{type:'body',parameters:[{type:'text',text:'Nome original'},{type:'text',text:'Entrega amanhã'}]}]});
    const duplicated=await page.request.post(f.url+'/api/conversations/'+c.id+'/template',{headers:{'X-Zigue':'1'},data:firstBody});expect(duplicated.status()).toBe(200);expect(f.calls.templates).toHaveLength(2);
    const after=await(await page.request.get(f.url+'/api/state')).json(),conversation=after.conversations.find(item=>item.id===c.id);
    expect(conversation.paused).toBe(true);expect(conversation.messages.filter(m=>m.transportKey==='template:'+c.id+':'+firstBody.idempotencyKey)).toHaveLength(1);
  });

  test('Falha ao carregar integração permanece visível e só tenta novamente após ação explícita',async({page,integration:f})=>{
    const ready=await page.request.post(f.url+'/api/setup',{headers:{'X-Zigue':'1'},data:{username:'synthetic-operator',password:'Synthetic UI password 2026!',locale:'pt-BR'}});expect(ready.status()).toBe(201);
    let attempts=0;await page.route('**/api/integrations',route=>{attempts++;return route.abort('failed');});
    await page.goto(f.url+'/#settings');await expect(page.locator('.integration-feedback.error')).toContainText('Não foi possível atualizar a integração');
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));expect(attempts).toBe(1);expect(f.calls.qr).toBe(0);expect(f.calls.bootstrap).toBe(0);
    await page.unroute('**/api/integrations');await page.locator('[data-integration-action=refresh]').click();await expect(page.locator('[data-active-provider=waha]')).toBeVisible();expect(f.calls.qr).toBe(0);expect(f.calls.bootstrap).toBe(0);
  });
