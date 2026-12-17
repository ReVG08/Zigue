import {test,expect,enter,navigate,readState,contact,say,file} from './fixtures.js';
import {makePNG,makePDF} from '../helpers.js';

// Each case starts a private mock instance on port 0. No preview or real transport is used.
const headers={'X-Zigue':'1'};
async function request(page,zigue,path,data,method='POST',status=200){
 const response=await page.request.fetch(zigue.url+path,{method,headers,data});
 expect(response.status(),await response.text()).toBe(status);
 return response.json();
}
function mobileFlow(id){
 return {id,name:'Fluxo mobile fictício',draft:{start:'menu',nodes:[
  {id:'menu',type:'ask',label:'Menu inicial',prompt:'Bem-vindo ao teste fictício.\n1. Preços\n2. Contratar\n3. Suporte\n4. Horários',x:70,y:80},
  {id:'precos',type:'message',label:'Preços',prompt:'Preço fictício: R$ 10.',x:390,y:40},
  {id:'pedido',type:'order',label:'Criar pedido',steps:[
   {id:'referencia',prompt:'Qual a referência?',responseType:'message',label:'Referência'},
   {id:'variante',prompt:'Qual a variante?',responseType:'message',label:'Variante'},
   {id:'foto',prompt:'Envie a foto fictícia.',responseType:'image',label:'Foto do pet'},
   {id:'pdf',prompt:'Envie a autorização fictícia em PDF.',responseType:'document',label:'Autorização assinada'},
   {id:'observacoes',prompt:'Escreva uma observação fictícia.',responseType:'message',label:'Observações'}
  ],x:390,y:200},
  {id:'suporte',type:'end',label:'Suporte',prompt:'Suporte fictício.',x:390,y:380},
  {id:'horarios',type:'end',label:'Horários',prompt:'Horários fictícios.',x:390,y:540},
  {id:'pronto',type:'end',label:'Coleta pronta',prompt:'Coleta pronta. Aguarde atendimento.',x:730,y:200}
 ],edges:[
  {id:'rota-precos',source:'menu',target:'precos',condition:{type:'exact',value:'1'}},
  {id:'rota-pedido',source:'menu',target:'pedido',condition:{type:'exact',value:'2'}},
  {id:'rota-suporte',source:'menu',target:'suporte',condition:{type:'exact',value:'3'}},
  {id:'rota-horarios',source:'menu',target:'horarios',condition:{type:'exact',value:'4'}},
  {id:'precos-menu',source:'precos',target:'menu',condition:{type:'always'}},
  {id:'coleta-pronta',source:'pedido',target:'pronto',condition:{type:'always'}},
  {id:'entrega-menu',source:'pedido',sourcePort:'afterFinish',target:'menu',condition:{type:'always'}}
 ]}};
}
async function seedFlow(page,zigue,id='mobile-ficticio'){
 await request(page,zigue,'/api/settings',{ordersEnabled:true},'PATCH');
 await request(page,zigue,'/api/flows',mobileFlow(id),'POST',201);
 await request(page,zigue,`/api/flows/${id}/publish`,{});
 return id;
}
let eventSequence=0;
async function inbound(page,zigue,flowId,contactId,name,text){
 return request(page,zigue,'/api/simulate',{eventId:'mobile-event-'+(++eventSequence),flowId,contactId,name,text});
}
async function noHorizontalOverflow(page){
 const dimensions=await page.evaluate(()=>({width:window.innerWidth,scroll:document.documentElement.scrollWidth}));
 expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.width+1);
}
async function threadControl(page,name){
 await page.locator('[data-action="mobile-thread-actions"]').click();
 const dialog=page.locator('#mobile-thread-dialog');
 await expect(dialog).toBeVisible();
 await dialog.getByRole('button',{name,exact:true}).click();
 if(await dialog.isVisible())await page.keyboard.press('Escape');
}
async function refreshInbox(page){
 await page.reload();
 await expect(page.locator('[data-mobile-inbox="list"]')).toBeVisible();
}
for(const width of [360,390,430]){
 test.describe(`Mobile ${width}px`,()=>{
  test.use({viewport:{width,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});

  test('lista pesquisável, conversa integral e controle humano preservam a coleta',async({page,zigue},testInfo)=>{
   await enter(page,zigue);
   await expect(page.locator('[data-mobile-inbox="list"]')).toBeVisible();
   const flow=await seedFlow(page,zigue);
   const customer={id:'ana-mobile',name:'Ana fictícia'};
   for(const value of ['oi','2','Referência preservada','Variante preservada'])await inbound(page,zigue,flow,customer.id,customer.name,value);
   await inbound(page,zigue,flow,'bia-mobile','Bia fictícia','oi');
   await refreshInbox(page);
   await expect(page.locator('[data-action="mobile-inbox-filter"]')).toHaveCount(3);
   await page.locator('#inbox-search').fill('Ana');
   await expect(page.locator('[data-action="select-conversation"]:visible')).toHaveCount(1);
   await page.locator('[data-action="select-conversation"]:visible').click();
   await expect(page.locator('[data-mobile-inbox="thread"]')).toBeVisible();
   await expect(page.locator('.chat-heading')).toContainText(customer.name);
   await expect(page.locator('.chat-heading')).toBeInViewport({ratio:1});
   await expect(page.locator('.chat-compose')).toBeInViewport({ratio:1});
   await expect(page.locator('[data-action="mobile-more"]:visible')).toHaveCount(0);
   await expect(page.getByRole('button',{name:'Assumir conversa',exact:true})).toHaveCount(0);
   await noHorizontalOverflow(page);
   const before=await readState(page,zigue),orderId=before.orders[0].id;
   expect(before.orders[0].fields[2].filled).toBe(false);
   await threadControl(page,'Assumir conversa');
   const composer=page.locator('form[data-form="manual"] [name="text"]');
   await expect(composer).toBeEnabled();
   await composer.fill('Resposta manual fictícia, sem preencher foto.');
   const sent=page.waitForResponse(r=>r.url().endsWith('/messages')&&r.request().method()==='POST');
   await page.locator('form[data-form="manual"] button[type="submit"]').click();
   expect((await sent).status()).toBe(200);
   await inbound(page,zigue,flow,customer.id,customer.name,'Esta resposta é só do atendimento humano');
   let state=await readState(page,zigue),conversation=state.conversations.find(c=>c.contactId===customer.id);
   expect(conversation.paused).toBe(true);
   expect(conversation.orderStepIndex).toBe(2);
   expect(state.orders.find(o=>o.id===orderId).fields[2].filled).toBe(false);
   expect(conversation.answers.some(a=>a.value==='Esta resposta é só do atendimento humano')).toBe(false);
   await page.locator('[data-action="mobile-inbox-back"]').click();
   await expect(page.locator('#inbox-search')).toHaveValue('Ana');
   await expect(page.locator('[data-action="select-conversation"]:visible')).toBeFocused();
   await page.locator('[data-action="mobile-inbox-filter"][data-filter="manual"]').click();
   await expect(page.locator('[data-action="select-conversation"]:visible')).toHaveCount(1);
   await page.locator('[data-action="select-conversation"]:visible').click();
   await threadControl(page,'Devolver à automação');
   await page.locator('[data-action="return-continue"]').click();
   state=await readState(page,zigue);conversation=state.conversations.find(c=>c.contactId===customer.id);
   expect(conversation.paused).toBe(false);
   expect(conversation.orderStepIndex).toBe(2);
   expect(state.orders.find(o=>o.id===orderId).fields[0].value).toBe('Referência preservada');
   await threadControl(page,'Assumir conversa');
   await threadControl(page,'Devolver à automação');
   await page.locator('[data-action="return-restart"]').click();
   state=await readState(page,zigue);conversation=state.conversations.find(c=>c.contactId===customer.id);
   expect(conversation.nodeId).toBe('menu');
   expect(conversation.answers).toHaveLength(0);
   expect(state.orders).toHaveLength(1);
   expect(state.orders[0].id).toBe(orderId);
   expect(state.orders[0].fields[0].value).toBe('Referência preservada');
   await noHorizontalOverflow(page);
   await page.screenshot({path:testInfo.outputPath(`inbox-thread-${width}.png`)});
   await page.locator('[data-action="mobile-inbox-back"]').click();
   await expect(page.locator('#inbox-search')).toHaveValue('Ana');
   await page.locator('[data-action="mobile-inbox-filter"][data-filter="automation"]').click();
   await expect(page.locator('[data-action="select-conversation"]:visible')).toHaveCount(1);
   // A long list checks restoration of actual scroll, independently of the search-only case.
   for(let index=0;index<14;index++)await inbound(page,zigue,flow,'lista-'+index,'Pessoa fictícia '+index,'oi');
   await page.getByRole('button',{name:'Atualizar dados',exact:true}).click();
   await page.locator('#inbox-search').fill('fictícia');
   const lowerContact=page.locator('[data-action="select-conversation"]:visible').nth(10);
   await lowerContact.scrollIntoViewIfNeeded();
   const listScroll=await page.evaluate(()=>window.scrollY),lowerId=await lowerContact.getAttribute('data-id');expect(listScroll).toBeGreaterThan(200);
   await lowerContact.click();await expect(page.locator('[data-mobile-inbox="thread"]')).toBeVisible();
   await page.locator('[data-action="mobile-inbox-back"]').click();
   await expect(page.locator('#inbox-search')).toHaveValue('fictícia');
   await expect(page.locator(`[data-action="select-conversation"][data-id="${lowerId}"]`)).toBeFocused();
   await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBeGreaterThan(listScroll-2);
   expect(await page.evaluate(()=>window.scrollY)).toBeLessThan(listScroll+2);
   await noHorizontalOverflow(page);
  });

  test('simulador coleta cinco rótulos, foto e PDF; fila e finalização humana funcionam',async({page,zigue},testInfo)=>{
   await enter(page,zigue);const flow=await seedFlow(page,zigue);await page.reload();
   const customer={id:'pedido-mobile',name:'Pedido mobile fictício',flow};
   await contact(page,customer);
   for(const value of ['oi','2','Referência cinco campos','Variante de teste'])await say(page,value);
   const initial=(await readState(page,zigue)).orders[0];
   await say(page,'Isto é texto, não foto');
   let state=await readState(page,zigue);
   expect(state.conversations[0].orderStepIndex).toBe(2);
   expect(state.orders[0].fields[2].filled).toBe(false);
   await file(page,'pet-ficticio.png','image/png',makePNG(),'Legenda independente da foto');
   state=await readState(page,zigue);
   expect(state.orders[0].fields[2].media.mime).toBe('image/png');
   expect(state.orders[0].fields[3].filled).toBe(false);
   expect(state.orders[0].fields[4].filled).toBe(false);
   await file(page,'autorizacao-ficticia.pdf','application/pdf',makePDF());
   await say(page,'Observação escrita no campo correto');
   state=await readState(page,zigue);const order=state.orders[0];
   expect(state.orders).toHaveLength(1);
   expect(order.id).toBe(initial.id);
   expect(order.createdAt).toBe(initial.createdAt);
   expect(order.number).toBe(initial.number);
   expect(order.status).toBe('ready');
   expect(order.fields.map(f=>f.label)).toEqual(['Referência','Variante','Foto do pet','Autorização assinada','Observações']);
   expect(order.fields.every(f=>f.filled)).toBe(true);
   expect(order.fields[3].media.mime).toBe('application/pdf');
   expect(order.fields[4].value).toBe('Observação escrita no campo correto');
   await navigate(page,'orders');
   await expect(page.locator('.mobile-order-card[data-order-card]')).toHaveCount(1);
   await expect(page.locator('table:visible')).toHaveCount(0);
   await page.locator('[data-action="mobile-order-filter"][data-filter="waiting"]').click();
   await expect(page.locator('.mobile-order-card[data-order-card]')).toHaveCount(0);
   await page.locator('[data-action="mobile-order-filter"][data-filter="ready"]').click();
   const card=page.locator('.mobile-order-card[data-order-card]');
   await expect(card).toContainText(customer.name);
   await card.locator('[data-action="open-order"]').click();
   await expect(page.getByRole('heading',{name:`Pedido #${order.number}`,exact:true})).toBeVisible();
   for(const label of ['Referência','Variante','Foto do pet','Autorização assinada','Observações'])await expect(page.getByText(label,{exact:true}).first()).toBeVisible();
   await expect(page.locator('.answer-card img').first()).toBeVisible();
   const download=page.locator('.answer-card a').filter({hasText:'Baixar original'});
   await expect(download).toHaveCount(2);
   const pdf=await page.request.get(zigue.url+'/api/media/'+order.fields[3].media.id+'?download=1');
   expect(pdf.status()).toBe(200);expect(pdf.headers()['content-type']).toContain('application/pdf');
   await noHorizontalOverflow(page);
   await page.screenshot({path:testInfo.outputPath(`pedido-ficha-${width}.png`),fullPage:true});
   await page.getByRole('button',{name:'Finalizar pedido',exact:true}).click();
   const form=page.locator('#finalize-dialog form');
   await expect(form.locator('[name="text"]')).toHaveValue('');
   await form.locator('[name="text"]').fill('Entrega fictícia confirmada pela pessoa atendente.');
   await form.locator('[name="simulateFailure"]').check();
   const failed=page.waitForResponse(r=>r.url().endsWith('/finalize'));
   await form.getByRole('button',{name:'Enviar e finalizar',exact:true}).click();expect((await failed).status()).toBe(200);
   state=await readState(page,zigue);expect(state.orders[0].status).toBe('ready');expect(state.orders[0].finalization.status).toBe('failed');
   await expect(page.locator('#finalize-dialog')).toBeVisible();
   await form.locator('[name="simulateFailure"]').uncheck();
   const confirmed=page.waitForResponse(r=>r.url().endsWith('/finalize'));
   await form.getByRole('button',{name:'Enviar e finalizar',exact:true}).dblclick();expect((await confirmed).status()).toBe(200);
   await expect(page.locator('#finalize-dialog')).not.toBeVisible();
   state=await readState(page,zigue);expect(state.orders[0].status).toBe('done');expect(state.conversations[0].nodeId).toBe('menu');
   expect(state.conversations[0].messages.filter(m=>m.text==='Entrega fictícia confirmada pela pessoa atendente.')).toHaveLength(1);
   expect(state.orders[0].fields[3].media.id).toBe(order.fields[3].media.id);
   await page.locator('[data-action="back-orders"]').click();
   await expect(page.locator('.mobile-order-card[data-order-card]')).toHaveCount(0);
   await noHorizontalOverflow(page);
  });

  test('editor básico seleciona sem alterar, cria etapa e publica condições do grafo real',async({page,zigue},testInfo)=>{
   await enter(page,zigue);const flow=await seedFlow(page,zigue);await page.reload();await navigate(page,'flows');
   await page.locator('#flow-select').selectOption(flow);
   await expect(page.locator('.mobile-stage-list')).toBeVisible();
   await expect(page.locator('.mobile-stage')).toHaveCount(6);
   await expect(page.getByText('Edição básica por etapas',{exact:true})).toBeVisible();
   await expect(page.getByText(/Para configurar automações avançadas, abra no computador/)).toBeVisible();
   await expect(page.locator('[data-action="mobile-nav"][data-view="flows"]:visible')).toHaveCount(0);
   const stage=id=>page.locator(`.mobile-stage[data-node-id="${id}"]`);
   await expect(stage('menu').locator('.mobile-route')).toHaveCount(4);
   await expect(page.locator('.flow-toolbar')).toContainText('Publicado · versão 1');
   await stage('pedido').locator('[data-mobile-editor-action="select-node"]').click();
   await expect(page.locator('#mobile-node-sheet')).toHaveCount(0);
   await expect(page.locator('.flow-toolbar .dirty')).toHaveCount(0);
   await stage('menu').locator('[data-mobile-editor-action="edit-node"]').click();
   let sheet=page.locator('#mobile-node-sheet');
   await expect(sheet).toBeVisible();
   await expect(sheet.locator('#node-form [name="prompt"]')).toHaveValue(/Bem-vindo ao teste fictício/);
   await page.keyboard.press('Escape');
   await expect(sheet).toHaveCount(0);
   await expect(stage('menu').locator('[data-mobile-editor-action="edit-node"]')).toBeFocused();
   await expect(page.locator('.flow-toolbar .dirty')).toHaveCount(0);
   await stage('menu').locator('[data-mobile-editor-action="edit-node"]').click();
   sheet=page.locator('#mobile-node-sheet');
   await sheet.locator('#node-form [name="prompt"]').fill('Menu editado no celular.\n1. Preços\n8. Contratar\n3. Suporte\n4. Horários\n5. Informação');
   await sheet.locator('[data-mobile-editor-action="close-sheet"]').first().click();
   await expect(page.locator('.flow-toolbar .dirty')).toContainText('Rascunho com alterações');
   await page.locator('.mobile-route[data-edge-id="rota-pedido"]').click();
   const edge=page.locator('#edge-form');await expect(edge).toBeVisible();
   await edge.locator('[name="value"]').fill('8');
   await edge.getByRole('button',{name:'Salvar condição',exact:true}).click();
   await expect(page.locator('.mobile-route[data-edge-id="rota-pedido"]')).toContainText('8');
   await page.locator('#mobile-new-node-type').selectOption('message');
   await page.locator('[data-mobile-editor-action="add-node"]').click();
   const newStage=page.locator('.mobile-stage.is-selected');const newId=await newStage.getAttribute('data-node-id');
   expect(newId).not.toBe('menu');
   await newStage.locator('[data-mobile-editor-action="edit-node"]').click();
   sheet=page.locator('#mobile-node-sheet');
   await sheet.locator('#node-form [name="label"]').fill('Informação mobile criada');
   await sheet.locator('#node-form [name="prompt"]').fill('Mensagem criada pelo celular.');
   await sheet.locator('[data-mobile-editor-action="close-sheet"]').first().click();
   async function connect(source,target,value=null){
    await stage(source).locator('[data-mobile-editor-action="add-route"]').click();
    const form=page.locator('[data-mobile-editor-form="route"]');await expect(form).toBeVisible();
    await form.locator('[name="target"]').selectOption(target);
    await form.locator('[name="conditionType"]').selectOption(value===null?'always':'exact');
    if(value!==null)await form.locator('[name="value"]').fill(value);
    await form.getByRole('button',{name:'Criar conexão',exact:true}).click();
    await expect(page.locator('#mobile-route-sheet')).toHaveCount(0);
   }
   await connect(newId,'menu');await connect('menu',newId,'5');
   await page.locator('[data-action="publish-flow"]').click();
   await expect(page.locator('.flow-toolbar')).toContainText('Publicado · versão 2');
   const saved=(await readState(page,zigue)).flows.find(f=>f.id===flow);
   expect(saved.published.edges.filter(e=>e.source==='menu'&&e.condition.type==='exact').map(e=>e.condition.value).sort()).toEqual(['1','3','4','5','8']);
   expect(saved.published.edges.find(e=>e.id==='rota-pedido')).toMatchObject({target:'pedido',condition:{type:'exact',value:'8'}});
   expect(saved.published.nodes.find(n=>n.id==='pedido').steps).toHaveLength(5);
   expect(saved.published.nodes.find(n=>n.id===newId)).toMatchObject({type:'message',label:'Informação mobile criada',prompt:'Mensagem criada pelo celular.'});
   expect(saved.published.edges.some(e=>e.source===newId&&e.target==='menu'&&e.condition.type==='always')).toBe(true);
   await noHorizontalOverflow(page);
   await page.screenshot({path:testInfo.outputPath(`editor-etapas-${width}.png`),fullPage:true});
   await page.locator('[data-mobile-editor-action="view-map"]').click();
   const map=page.locator('.mobile-map-viewport');await expect(map).toBeVisible();
   await expect(map.locator('.graph-node')).toHaveCount(7);
   await page.locator('[data-mobile-editor-action="map-fit"]').click();
   const transform=await page.locator('.mobile-map-content').evaluate(el=>el.style.transform);
   await page.locator('[data-mobile-editor-action="map-zoom-in"]').click();
   expect(await page.locator('.mobile-map-content').evaluate(el=>el.style.transform)).not.toBe(transform);
   await map.focus();const beforePan=await page.locator('.mobile-map-content').evaluate(el=>el.style.transform);
   await page.keyboard.press('ArrowRight');
   expect(await page.locator('.mobile-map-content').evaluate(el=>el.style.transform)).not.toBe(beforePan);
   await page.keyboard.press('Home');await noHorizontalOverflow(page);
   expect(await page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
   await page.locator('[data-mobile-editor-action="view-list"]').click();
   await expect(page.locator('.flow-toolbar .dirty')).toHaveCount(0);
   await contact(page,{id:'rota-mobile',name:'Rota fictícia mobile',flow});
   await say(page,'oi');await say(page,'2');
   expect((await readState(page,zigue)).orders).toHaveLength(0);
   await say(page,'5');await expect(page.locator('.messages')).toContainText('Mensagem criada pelo celular.');
   expect((await readState(page,zigue)).conversations[0].nodeId).toBe('menu');
   await say(page,'8');expect((await readState(page,zigue)).orders).toHaveLength(1);
  });


  test('Novo fluxo do zero permite autoria básica, conexão, publicação e simulação',async({page,zigue},testInfo)=>{
   await enter(page,zigue);await navigate(page,'flows');
   const created=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/flows'&&r.request().method()==='POST');
   await page.locator('[data-action="new-flow"]').click();expect((await created).status()).toBe(201);
   const flow=await page.locator('#flow-select').inputValue();
   const stage=id=>page.locator(`.mobile-stage[data-node-id="${id}"]`);
   await expect(stage('inicio')).toContainText('Perguntar');
   await stage('inicio').locator('[data-mobile-editor-action="edit-node"]').click();
   let sheet=page.locator('#mobile-node-sheet');await expect(sheet.locator('#node-form')).toBeVisible();
   await expect(sheet.locator('[data-mobile-editor-action="advanced-inspector"]')).toBeVisible();
   await sheet.locator('#node-form [name="prompt"]').fill('Olá, este é um fluxo fictício novo.\n9. Receber informações');
   await sheet.locator('[data-mobile-editor-action="close-sheet"]').first().click();
   await page.locator('#mobile-new-node-type').selectOption('message');
   await page.locator('[data-mobile-editor-action="add-node"]').click();
   const selected=page.locator('.mobile-stage.is-selected'),newId=await selected.getAttribute('data-node-id');
   await selected.locator('[data-mobile-editor-action="edit-node"]').click();sheet=page.locator('#mobile-node-sheet');
   await sheet.locator('#node-form [name="label"]').fill('Mensagem criada no novo fluxo');
   await sheet.locator('#node-form [name="prompt"]').fill('Informação fictícia criada pela interface móvel.');
   await sheet.locator('[data-mobile-editor-action="close-sheet"]').first().click();
   // Redirect the initial connection, rather than leaving an unused branch behind.
   await stage('inicio').locator('.mobile-route').click();
   const edge=page.locator('#edge-form');
   await edge.locator('[name="conditionType"]').selectOption('exact');
   await edge.locator('[name="value"]').fill('9');await edge.locator('[name="target"]').selectOption(newId);
   await edge.getByRole('button',{name:'Salvar condição',exact:true}).click();
   await stage(newId).locator('[data-mobile-editor-action="add-route"]').click();
   const route=page.locator('[data-mobile-editor-form="route"]');
   await route.locator('[name="conditionType"]').selectOption('always');
   await route.locator('[name="target"]').selectOption('fim');
   await route.getByRole('button',{name:'Criar conexão',exact:true}).click();
   await page.locator('[data-action="publish-flow"]').click();
   await expect(page.locator('.flow-toolbar')).toContainText('Publicado · versão 1');
   const saved=(await readState(page,zigue)).flows.find(f=>f.id===flow);
   expect(saved.published.nodes.find(n=>n.id==='inicio').type).toBe('ask');
   expect(saved.published.edges.find(e=>e.source==='inicio')).toMatchObject({target:newId,condition:{type:'exact',value:'9'}});
   expect(saved.published.edges.find(e=>e.source===newId)).toMatchObject({target:'fim',condition:{type:'always'}});
   await noHorizontalOverflow(page);
   await contact(page,{id:'fluxo-novo-mobile',name:'Cliente fictício do novo fluxo',flow});
   await say(page,'oi');await expect(page.locator('.messages')).toContainText('Olá, este é um fluxo fictício novo.');
   await say(page,'9');await expect(page.locator('.messages')).toContainText('Informação fictícia criada pela interface móvel.');
   const state=await readState(page,zigue);expect(state.orders).toHaveLength(0);
   expect(state.conversations[0].flowId).toBe(flow);expect(state.conversations[0].completed).toBe(true);
   expect(state.conversations[0].messages.filter(m=>m.direction==='out'&&m.text==='Informação fictícia criada pela interface móvel.')).toHaveLength(1);
   await noHorizontalOverflow(page);await page.screenshot({path:testInfo.outputPath(`novo-fluxo-runtime-${width}.png`)});
  });

  test('Agenda opcional aparece na navegação e abre evento em sua própria tela',async({page,zigue},testInfo)=>{
   await enter(page,zigue);const flow=await seedFlow(page,zigue);
   await expect(page.locator('[data-action="mobile-nav"][data-view="agenda"]')).toHaveCount(0);
   for(const value of ['oi','2'])await inbound(page,zigue,flow,'agenda-mobile','Agenda fictícia',value);
   const order=(await readState(page,zigue)).orders[0];
   await request(page,zigue,'/api/settings',{agendaEnabled:true},'PATCH');
   await request(page,zigue,'/api/calendar',{orderId:order.id,title:'Retirada fictícia mobile',kind:'pickup',startAt:'2027-02-02T17:00:00.000Z',endAt:'2027-02-02T17:30:00.000Z',timezone:'America/Sao_Paulo',resource:'retiradas'});
   await page.reload();
   await expect(page.locator('.mobile-bottom-nav button')).toHaveText(['Conversas','Pedidos','Agenda','Mais']);
   await navigate(page,'agenda');
   await expect(page.getByRole('heading',{name:'Agenda',exact:true})).toBeVisible();
   await page.locator('[data-action="open-calendar-event"]').click();
   await expect(page.getByRole('heading',{name:'Evento',exact:true})).toBeVisible();
   await expect(page.locator('.mobile-calendar-detail')).toContainText('Retirada fictícia mobile');
   await expect(page.locator('.mobile-calendar-detail')).toContainText('America/Sao_Paulo');
   await expect(page.locator('.mobile-event-card')).toHaveCount(0);
   await noHorizontalOverflow(page);
   await page.screenshot({path:testInfo.outputPath(`agenda-evento-${width}.png`)});
   await page.locator('[data-action="back-agenda"]').click();
   await expect(page.locator('.mobile-event-card')).toHaveCount(1);
   await page.locator('[data-action="open-calendar-event"]').click();
   await page.getByRole('button',{name:'Abrir pedido vinculado',exact:true}).click();
   await expect(page.getByRole('heading',{name:`Pedido #${order.number}`,exact:true})).toBeVisible();
   expect((await readState(page,zigue)).calendarEvents).toHaveLength(1);
   await noHorizontalOverflow(page);
  });
 });
}
