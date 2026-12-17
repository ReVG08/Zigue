import {test as base,expect} from '@playwright/test';
import {once} from 'node:events';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createApp} from '../../server.js';
import {makePNG,makePDF} from '../helpers.js';

const initial=Date.parse('2026-12-18T02:25:00.000Z');
const test=base.extend({zigue:[async({},use)=>{
 const oldTZ=process.env.TZ;process.env.TZ='UTC';const root=resolve('.artifacts/localization-state');mkdirSync(root,{recursive:true});const dataDir=mkdtempSync(join(root,'run-'));let clock=initial;
 const app=createApp({dataDir,provider:'mock',engineClock:()=>clock});app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
 try{await use({...app,url:'http://127.0.0.1:'+app.server.address().port,setClock:value=>{clock=value}});}finally{await app.close();rmSync(dataDir,{recursive:true,force:true});if(oldTZ===undefined)delete process.env.TZ;else process.env.TZ=oldTZ;}
},{scope:'test'}]});
const account={username:'locale-ficticio',password:'Locale ficticio seguro 2026!',name:'Equipe fictícia de idiomas'};
async function api(page,zigue,path,data,method='POST'){const r=await page.request.fetch(zigue.url+path,{method,headers:{'X-Zigue':'1'},...(data===undefined?{}:{data})});expect(r.ok(),path+' '+r.status()+' '+await r.text()).toBe(true);return r.json();}
async function state(page,zigue){return api(page,zigue,'/api/state',undefined,'GET');}
async function ui(page,source,params={}){return page.evaluate(async({source,params})=>(await import('/i18n.js')).t(source,params),{source,params});}
async function chooseLocale(page,locale){
 let select=page.locator('[data-locale-select]:visible').first();
 if(!await select.count()){await page.locator('[data-action=mobile-more]:visible').click();select=page.locator('[data-locale-select]:visible').first();}
 const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/account/locale'&&r.request().method()==='PATCH');
 await select.selectOption(locale);expect((await response).status()).toBe(200);await expect(page.locator('html')).toHaveAttribute('lang',locale);
 if(await page.locator('#mobile-more-dialog[open]').count())await page.keyboard.press('Escape');
}
async function navigate(page,view){
 if(page.viewportSize().width<=767){const back=page.locator('[data-action=mobile-inbox-back]:visible');if(await back.count())await back.click();await expect(page.locator('.mobile-bottom-nav')).toBeVisible();if(await page.locator('#mobile-more-dialog[open]').count())await page.keyboard.press('Escape');const button=page.locator('.mobile-bottom-nav [data-view="'+view+'"]');if(await button.count())await button.click();else{await page.locator('[data-action=mobile-more]:visible').click();await page.locator('#mobile-more-dialog [data-view="'+view+'"]').click();}}
 else await page.locator('[data-action=nav][data-view="'+view+'"]:visible').click();
 await expect(page.locator('.shell')).toHaveClass(new RegExp('view-'+view));
}
async function setup(page,zigue){await api(page,zigue,'/api/setup',{...account,locale:'pt-BR'});await page.goto(zigue.url);await expect(page.locator('.shell')).toBeVisible();}
async function send(page,text){await page.locator('#sim-text').fill(text);const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/simulate'&&r.request().method()==='POST');await page.locator('form[data-form=simulate] button[type=submit]').click();expect((await response).status()).toBe(200);await expect(page.locator('#sim-text')).toHaveValue('');}
async function upload(page,name,mimeType,buffer,caption){const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/uploads');await page.locator('#sim-file').setInputFiles({name,mimeType,buffer});expect((await response).status()).toBe(201);await send(page,caption);}
async function noOverflow(page){expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width+1);}
async function screenshot(page,name){const dir=resolve('.artifacts/localization-evidence');mkdirSync(dir,{recursive:true});await page.screenshot({path:join(dir,name+'.png')});}
const flow=id=>({id,name:'Conversas',draft:{start:'menu',nodes:[
 {id:'menu',type:'ask',label:'Pedidos',prompt:'Mensagem a enviar\n1. Nome\n2. Finalizar pedido',options:[{value:'1',label:'Nome',next:'end'},{value:'2',label:'Finalizar pedido',next:'order'}]},
 {id:'order',type:'order',label:'Configurações',steps:[{id:'name',prompt:'Mensagem a enviar',responseType:'message',label:'Nome'},{id:'photo',prompt:'Enviar mensagem',responseType:'image',label:'Foto do pet'},{id:'pdf',prompt:'Confirmar',responseType:'document',label:'Documento original'}],next:'end'},
 {id:'end',type:'end',label:'Concluído',prompt:'Finalizar pedido'}
]}});
for(const locale of ['pt-BR','en','es','ru','id'])test('Localized app journey preserves flow/chat/order data: '+locale,async({page,zigue})=>{
 const pageErrors=[];page.on('pageerror',error=>pageErrors.push(error.message));await setup(page,zigue);await chooseLocale(page,locale);await page.reload();await expect(page.locator('html')).toHaveAttribute('lang',locale);expect((await api(page,zigue,'/api/session',undefined,'GET')).user.locale).toBe(locale);
 const name=await ui(page,'Conversas');if(locale!=='pt-BR')expect(name).not.toBe('Conversas');
 const id='locale-'+locale.toLowerCase();await api(page,zigue,'/api/flows',flow(id));await api(page,zigue,'/api/flows/'+id+'/publish',{});await page.reload();await navigate(page,'simulator');await page.locator('#sim-contact').fill('contact-'+id);await page.locator('#sim-contact').dispatchEvent('change');await page.locator('#sim-name').fill('Concluído');await page.locator('#sim-name').dispatchEvent('change');await page.locator('#sim-flow').selectOption(id);
 await send(page,'oi');await expect(page.locator('.messages')).toContainText('Mensagem a enviar');await send(page,'2');await send(page,'Finalizar pedido');await send(page,'sim');let s=await state(page,zigue);expect(s.orders).toHaveLength(1);expect(s.conversations.find(c=>c.contactId==='contact-'+id).orderStepIndex).toBe(1);expect(s.orders[0].status).toBe('collecting');
 await upload(page,'imagem-ficticia.png','image/png',makePNG(),'Legenda não traduzida 0000123');await upload(page,'documento-ficticio.pdf','application/pdf',makePDF(),'Legenda PDF não traduzida');s=await state(page,zigue);const order=s.orders[0];expect(order.status).toBe('ready');expect(order.fields.map(f=>f.label)).toEqual(['Nome','Foto do pet','Documento original']);expect(order.fields[0].value).toBe('Finalizar pedido');expect(order.fields[1].caption).toBe('Legenda não traduzida 0000123');const snapshot=JSON.stringify({flows:s.flows,orders:s.orders,conversations:s.conversations});
 await navigate(page,'orders');await page.locator('[data-action=open-order][data-id="'+order.id+'"]').click();await expect(page.locator('.detail-grid')).toContainText('Finalizar pedido');await expect(page.locator('.detail-grid')).toContainText('Foto do pet');await screenshot(page,locale+'-order-desktop');await noOverflow(page);
 await navigate(page,'flows');await page.locator('#flow-select').selectOption(id);await expect(page.locator('#flow-select option:checked')).toHaveText('Conversas');await page.locator('.graph-node[data-id=order] .node-body').click();await screenshot(page,locale+'-editor-desktop');
 await page.setViewportSize({width:390,height:844});await navigate(page,'inbox');await expect(page.locator('.contact-item').filter({hasText:'Concluído'})).toBeVisible();await page.locator('.contact-item').filter({hasText:'Concluído'}).click();await expect(page.locator('.chat-panel')).toContainText('Mensagem a enviar');await expect(page.locator('.chat-panel')).toContainText('Finalizar pedido');await noOverflow(page);await screenshot(page,locale+'-thread-390');
 await navigate(page,'flows');await expect(page.locator('.mobile-stage-list')).toBeVisible();await expect(page.locator('.mobile-stage[data-node-id=order] h3')).toHaveText('Configurações');await noOverflow(page);await screenshot(page,locale+'-editor-390');
 if(locale==='ru')for(const width of [360,430]){await page.setViewportSize({width,height:844});await navigate(page,'inbox');await noOverflow(page);await screenshot(page,'ru-inbox-'+width);await navigate(page,'orders');await noOverflow(page);await screenshot(page,'ru-orders-'+width);await navigate(page,'flows');await noOverflow(page);await screenshot(page,'ru-editor-'+width);await navigate(page,'settings');await noOverflow(page);await screenshot(page,'ru-settings-'+width);}
 await page.setViewportSize({width:1440,height:1000});await chooseLocale(page,locale==='en'?'ru':'en');await page.reload();s=await state(page,zigue);expect(JSON.stringify({flows:s.flows,orders:s.orders,conversations:s.conversations})).toBe(snapshot);await chooseLocale(page,locale);await page.reload();s=await state(page,zigue);expect(JSON.stringify({flows:s.flows,orders:s.orders,conversations:s.conversations})).toBe(snapshot);expect(pageErrors).toEqual([]);
});

test('login/setup device language and authenticated user language remain separate across reload',async({page,zigue})=>{
 await page.goto(zigue.url);await page.locator('form[data-form=auth] [name=username]').fill('Nome');await page.locator('[data-locale-select]:visible').first().selectOption('id');await expect(page.locator('form[data-form=auth] [name=username]')).toHaveValue('Nome');await expect(page.locator('html')).toHaveAttribute('lang','id');await page.reload();await expect(page.locator('html')).toHaveAttribute('lang','id');const passwordField=page.locator('form[data-form=auth] [name=password]');expect(await passwordField.evaluate(el=>el.reportValidity())).toBe(false);expect(await passwordField.evaluate(el=>el.validationMessage)).toBe(await ui(page,'Preencha este campo.'));
 await page.locator('form[data-form=auth] [name=username]').fill(account.username);await page.locator('form[data-form=auth] [name=password]').fill(account.password);await page.locator('form[data-form=auth] button[type=submit]').click();await expect(page.locator('.shell')).toBeVisible();expect((await api(page,zigue,'/api/session',undefined,'GET')).user.locale).toBe('id');
 await chooseLocale(page,'en');await page.locator('[data-action=logout]:visible').click();await expect(page.locator('form[data-form=auth]')).toBeVisible();await page.locator('[data-locale-select]:visible').first().selectOption('ru');await page.reload();await expect(page.locator('html')).toHaveAttribute('lang','ru');
 await page.locator('form[data-form=auth] [name=username]').fill(account.username);await page.locator('form[data-form=auth] [name=password]').fill(account.password);await page.locator('form[data-form=auth] button[type=submit]').click();await expect(page.locator('.shell')).toBeVisible();await expect(page.locator('html')).toHaveAttribute('lang','en');expect((await api(page,zigue,'/api/session',undefined,'GET')).user.locale).toBe('en');
});

test('scheduled Sao Paulo midnight boundary survives pt-BR→id and Jakarta browser reload with server UTC',async({browser,zigue},testInfo)=>{
 expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('UTC');
 const context=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/Sao_Paulo',locale:'pt-BR'});let page=await context.newPage();
 try{
  await setup(page,zigue);await api(page,zigue,'/api/settings',{businessTimezone:'America/Sao_Paulo'},'PATCH');
  await api(page,zigue,'/api/flows',{id:'timezone-safe',name:'Não traduzir o agendamento',draft:{start:'later',nodes:[{id:'later',type:'message',label:'Nome',prompt:'Mensagem agendada 0000123',sendMode:'delay',delayMinutes:30,next:'end'},{id:'end',type:'end',label:'Fim',prompt:'Fim fictício'}]}});await api(page,zigue,'/api/flows/timezone-safe/publish',{});await api(page,zigue,'/api/simulate',{contactId:'timezone-contact',name:'Contato de fuso fictício',flowId:'timezone-safe',text:'oi',eventId:'timezone-once'});
  let s=await state(page,zigue);expect(s.scheduledMessages).toHaveLength(1);const job=s.scheduledMessages[0],due='2026-12-18T02:55:00.000Z';expect(job.dueAt).toBe(due);await page.goto(zigue.url+'/#inbox');await page.reload();await expect(page.locator('.chat-panel')).toContainText('17/12/2026');await expect(page.locator('.chat-panel')).toContainText('23:55');
  await chooseLocale(page,'id');const storage=await context.storageState();const jakarta=await browser.newContext({storageState:storage,viewport:{width:1280,height:900},timezoneId:'Asia/Jakarta',locale:'id-ID'});try{const p=await jakarta.newPage();await p.goto(zigue.url+'/#inbox');await expect(p.locator('html')).toHaveAttribute('lang','id');expect(await p.evaluate(()=>Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe('Asia/Jakarta');const expected=await p.evaluate(async()=>{const m=await import('/i18n.js');return m.formatDate('2026-12-18T02:55:00.000Z',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});});await expect(p.locator('.chat-panel')).toContainText(expected);expect(expected).toMatch(/17\/12\/26/);expect(expected).toMatch(/23[.:]55/);s=await state(p,zigue);expect(s.scheduledMessages[0].dueAt).toBe(due);expect(s.settings.businessTimezone).toBe('America/Sao_Paulo');await screenshot(p,'timezone-id-jakarta');
   zigue.engine.processScheduled({now:Date.parse(due)-1});expect(zigue.engine.getState().scheduledMessages[0].status).toBe('pending');zigue.setClock(Date.parse(due));zigue.engine.processScheduled({now:Date.parse(due)});zigue.engine.processScheduled({now:Date.parse(due)+1});const after=zigue.engine.getState();expect(after.scheduledMessages[0].dueAt).toBe(due);expect(after.scheduledMessages[0].status).toBe('sent');expect(after.conversations[0].messages.filter(m=>m.text==='Mensagem agendada 0000123')).toHaveLength(1);
   const policy={server:new Intl.DateTimeFormat().resolvedOptions().timeZone,browser:await p.evaluate(()=>Intl.DateTimeFormat().resolvedOptions().timeZone),locale:await p.locator('html').getAttribute('lang'),businessTimezone:after.settings.businessTimezone,displayed:expected,storedInstant:after.scheduledMessages[0].dueAt,status:after.scheduledMessages[0].status,deliveries:after.conversations[0].messages.filter(m=>m.text==='Mensagem agendada 0000123').length};writeFileSync(resolve('.artifacts/localization-evidence/timezone-policy.json'),JSON.stringify(policy,null,2));await testInfo.attach('timezone-policy',{body:JSON.stringify(policy,null,2),contentType:'application/json'});
  }finally{await jakarta.close();}
 }finally{await context.close();}
});
