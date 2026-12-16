import {test,expect,enter,navigate,readState,contact,say,file} from './fixtures.js';
import {makePNG,makePDF} from '../helpers.js';
import {mkdirSync} from 'node:fs';

const labels=['Nome livre','Referência livre','Endereço de exemplo','Foto do cliente','PDF de cadastro'];
const prompts=['Qual nome você quer registrar?','Qual referência devemos registrar?','Qual endereço de exemplo?','Mande a foto do cliente fictício.','Mande o PDF de cadastro fictício.'];
const kind=['message','message','message','image','document'];
const card=(page,id)=>page.locator(`.graph-node[data-id="${id}"]`);
const ids=async locator=>Promise.all((await locator.all()).map(el=>el.getAttribute('data-id')));
async function selectNode(page,id){await card(page,id).locator('.node-body').click();}
async function addByDrag(page,type,x,y){
  const before=await ids(page.locator('.graph-node'));const board=page.locator('.editor-board');
  await page.locator(`.palette-item[data-node-type="${type}"]`).dragTo(board,{targetPosition:{x:x+20,y:y+20}});
  await expect.poll(async()=>(await page.locator('.graph-node').count())).toBe(before.length+1);
  const added=(await ids(page.locator('.graph-node'))).find(id=>!before.includes(id));expect(added).toBeTruthy();return added;
}
async function reposition(page,id,x,y){
  const board=page.locator('.editor-board');await board.scrollIntoViewIfNeeded();await card(page,id).scrollIntoViewIfNeeded();
  const b=await board.boundingBox(),n=await card(page,id).locator('.node-body').boundingBox();
  await page.mouse.move(n.x+30,n.y+20);await page.mouse.down();await page.mouse.move(b.x+x+30,b.y+y+20,{steps:12});await page.mouse.up();
}
async function configureRegular(page,id,{label,type,prompt}){
  await selectNode(page,id);const form=page.locator('#node-form');
  if(type)await form.locator('[name="type"]').selectOption(type);
  if(label)await page.locator('#node-form [name="label"]').first().fill(label);
  if(prompt!==undefined)await page.locator('#node-form [name="prompt"]').first().fill(prompt);
}
async function edgeIds(page){return Promise.all((await page.locator('g.edge-hit[data-edge-id]').all()).map(el=>el.getAttribute('data-edge-id')));}
async function connect(page,source,target,value=null){
  const before=await edgeIds(page);const out=card(page,source).locator('.connector-out');
  let port=out.first();if(value!==null){const matched=card(page,source).locator(`.connector-out[data-condition="${value}"]`);if(await matched.count())port=matched.first();}
  await port.dragTo(card(page,target).locator('.connector-in'));
  await expect.poll(async()=>(await edgeIds(page)).filter(id=>!before.includes(id)).length).toBe(1);
  const edgeId=(await edgeIds(page)).find(id=>!before.includes(id));
  if(value!==null){
    // Deliberately click the drawn wire, then set its own condition.
    if(await page.locator('#edge-form').isVisible())await page.locator('#edge-form').getByRole('button',{name:/Cancelar|Fechar/}).click();
    await page.locator(`g.edge-hit[data-edge-id="${edgeId}"] rect`).click();
    await expect(page.locator('#edge-form')).toBeVisible();await page.locator('#edge-form [name="conditionType"]').selectOption('exact');await page.locator('#edge-form [name="value"]').fill(value);await page.locator('#edge-form button[type="submit"]').click();
  }
  return edgeId;
}
async function publish(page){const response=page.waitForResponse(r=>/\/api\/flows\/[^/]+\/publish$/.test(r.url()));await page.locator('[data-action="publish-flow"]').click();const result=await response;expect(await result.json()).not.toHaveProperty('error');expect(result.status()).toBe(200);}

test('Autoria real: quatro setas condicionais e um pedido agrupado com cinco informações',async({page,zigue})=>{
  test.setTimeout(240000);await page.setViewportSize({width:2240,height:1500});await enter(page,zigue);await navigate(page,'flows');
  const created=page.waitForResponse(r=>r.url().endsWith('/api/flows')&&r.request().method()==='POST');await page.locator('[data-action="new-flow"]').click();expect((await created).status()).toBe(201);
  await page.locator('#flow-name').fill('Mapa de autoria fictício — cinco informações');const flowId=await page.locator('#flow-select').inputValue();
  await configureRegular(page,'inicio',{label:'Menu com quatro caminhos',type:'ask',prompt:'Olá! Escolha: 1 preços, 2 contratar, 3 suporte, 4 outras informações.'});
  await reposition(page,'inicio',35,35);await reposition(page,'fim',1040,35);
  const prices=await addByDrag(page,'message',360,35);await configureRegular(page,prices,{label:'Preços fictícios',prompt:'Serviço de exemplo: R$ 40. Prazo conforme combinação.'});
  const order=await addByDrag(page,'order',360,215);await selectNode(page,order);
  await page.locator('#order-step-count').fill('5');await page.locator('#order-step-count').dispatchEvent('change');await expect(page.locator('.order-step')).toHaveCount(5);
  for(let i=0;i<5;i++){
    const step=page.locator('.order-step').nth(i);await expect(step.locator('textarea,input,select')).toHaveCount(3);
    await step.locator('[name="prompt"]').fill(prompts[i]);await step.locator('[name="responseType"]').selectOption(kind[i]);await step.locator('[name="label"]').fill(labels[i]);
  }
  const confirm=await addByDrag(page,'message',680,215);await configureRegular(page,confirm,{label:'Confirmação após a coleta',prompt:'As cinco informações chegaram. O pedido está pronto para atendimento.'});
  const human=await addByDrag(page,'human',360,395);await configureRegular(page,human,{label:'Atendimento humano',prompt:'Vamos continuar com uma pessoa. A automação está pausada.'});
  const other=await addByDrag(page,'message',360,575);await configureRegular(page,other,{label:'Outras informações',prompt:'Outras informações fictícias para este exemplo.'});
  for(const [value,target]of [['1',prices],['2',order],['3',human],['4',other]])await connect(page,'inicio',target,value);
  await connect(page,prices,'fim');await connect(page,other,'fim');await connect(page,order,confirm);await connect(page,confirm,'fim');
  await publish(page);const saved=(await readState(page,zigue)).flows.find(f=>f.id===flowId);const menuEdges=saved.published.edges.filter(e=>e.source==='inicio'&&e.condition.type==='exact');expect(menuEdges.map(e=>e.condition.value).sort()).toEqual(['1','2','3','4']);expect(new Set(menuEdges.map(e=>e.target)).size).toBe(4);expect(saved.published.nodes.find(n=>n.id===order).steps).toHaveLength(5);
  mkdirSync('.artifacts/evidence',{recursive:true});await page.locator('.editor-board').screenshot({path:'.artifacts/evidence/editor-four-edges.png'});
  await contact(page,{id:'autoria-cinco-ficticio',name:'Cadastro fictício via editor',flow:flowId});await say(page,'oi');await say(page,'9');let state=await readState(page,zigue);expect(state.conversations.find(c=>c.contactId==='autoria-cinco-ficticio').nodeId).toBe('inicio');expect(state.orders).toHaveLength(0);
  await say(page,'2');state=await readState(page,zigue);expect(state.orders).toHaveLength(1);expect(state.orders[0].status).toBe('collecting');const orderId=state.orders[0].id;const queue=state.orders[0].number;
  for(const answer of ['Cliente totalmente fictício','00000000000','Rua de exemplo, 123 — cidade fictícia'])await say(page,answer);
  state=await readState(page,zigue);const beforeWrong=state.conversations.find(c=>c.contactId==='autoria-cinco-ficticio');expect(beforeWrong.orderStepIndex).toBe(3);
  await say(page,'texto onde se espera foto');state=await readState(page,zigue);expect(state.conversations.find(c=>c.contactId==='autoria-cinco-ficticio').orderStepIndex).toBe(3);expect(state.orders[0].fields.find(f=>f.label===labels[3]).filled).toBe(false);
  await file(page,'foto-ficticia-do-cliente.png','image/png',makePNG(),'Legenda fictícia preservada separadamente');state=await readState(page,zigue);expect(state.conversations.find(c=>c.contactId==='autoria-cinco-ficticio').orderStepIndex).toBe(4);expect(state.orders[0].fields.find(f=>f.label===labels[4]).filled).toBe(false);
  await say(page,'sim não é documento');state=await readState(page,zigue);expect(state.conversations.find(c=>c.contactId==='autoria-cinco-ficticio').orderStepIndex).toBe(4);
  await file(page,'cadastro-ficticio-original.pdf','application/pdf',makePDF(),'Legenda fictícia do documento');state=await readState(page,zigue);expect(state.orders).toHaveLength(1);const collected=state.orders.find(o=>o.id===orderId);expect(collected.status).toBe('ready');expect(collected.number).toBe(queue);expect(collected.fields.map(f=>f.label)).toEqual(labels);expect(collected.fields.every(f=>f.filled)).toBe(true);expect(collected.fields.find(f=>f.label===labels[1]).value).toBe('00000000000');expect(collected.fields.find(f=>f.label===labels[3]).media.mime).toBe('image/png');expect(collected.fields.find(f=>f.label===labels[4]).media.mime).toBe('application/pdf');expect(collected.messages.some(m=>m.media?.mime==='image/png'&&m.text==='Legenda fictícia preservada separadamente')).toBe(true);
  await expect(page.locator('.messages')).toContainText('As cinco informações chegaram.');await navigate(page,'orders');await page.getByRole('row').filter({hasText:'Cadastro fictício via editor'}).getByRole('button',{name:'Ver pedido'}).click();await expect(page.locator('.answer-card img').first()).toBeVisible();await expect(page.getByRole('link',{name:'cadastro-ficticio-original.pdf',exact:true}).first()).toBeVisible();
  const original=collected.fields.find(f=>f.label===labels[4]).media;const download=await page.request.get(zigue.url+original.url+'?download=1');expect(download.status()).toBe(200);expect(download.headers()['content-disposition']).toMatch(/^attachment/);expect(Buffer.from(await download.body()).subarray(0,5).toString()).toBe('%PDF-');
  await page.screenshot({path:'.artifacts/evidence/order-five-fields-photo-pdf.png',fullPage:true});
});

test('Gatilhos visuais preservam a coleta e transferem para atendimento humano uma única vez',async({page,zigue})=>{
  test.setTimeout(180000);await page.setViewportSize({width:2240,height:1500});await enter(page,zigue);await navigate(page,'flows');
  const created=page.waitForResponse(r=>r.url().endsWith('/api/flows')&&r.request().method()==='POST');await page.locator('[data-action="new-flow"]').click();expect((await created).status()).toBe(201);
  await page.locator('#flow-name').fill('Gatilhos visuais fictícios');const flowId=await page.locator('#flow-select').inputValue();await configureRegular(page,'inicio',{label:'Menu de retomada',type:'ask',prompt:'Olá! Digite 2 para contratar. Se precisar, 0 volta ao menu e retomar continua a coleta.'});await reposition(page,'inicio',35,35);await reposition(page,'fim',1040,35);
  const order=await addByDrag(page,'order',360,35);await selectNode(page,order);await page.locator('#order-step-count').fill('2');await page.locator('#order-step-count').dispatchEvent('change');
  const questions=[['Informe a referência fictícia.','message','Referência preservada'],['Envie a imagem fictícia.','image','Imagem preservada']];
  for(let i=0;i<2;i++){const step=page.locator('.order-step').nth(i);await step.locator('[name="prompt"]').fill(questions[i][0]);await step.locator('[name="responseType"]').selectOption(questions[i][1]);await step.locator('[name="label"]').fill(questions[i][2]);}
  const human=await addByDrag(page,'human',680,35);await configureRegular(page,human,{label:'Transferência humana explícita',prompt:'Vamos continuar com uma pessoa. Aguarde o atendimento.'});
  const resume=await addByDrag(page,'resume',680,520);await configureRegular(page,resume,{label:'Retomar coleta de onde parou'});
  async function trigger({label,matchText,mode,priority,x,y,target}){const node=await addByDrag(page,'trigger',x,y);await selectNode(page,node);await page.locator('#node-form [name="label"]').fill(label);await page.locator('#node-form [name="matchText"]').fill(matchText);await page.locator('#node-form [name="matchMode"]').selectOption(mode);await page.locator('#node-form [name="priority"]').fill(priority);await page.locator('#node-form [name="enabled"]').check();await expect(card(page,node).locator('.connector-in')).toHaveCount(0);await connect(page,node,target);return node;}
  await trigger({label:'Zero volta ao menu',matchText:'0',mode:'exact',priority:'10',x:35,y:340,target:'inicio'});
  await trigger({label:'Retomar explicitamente',matchText:'retomar',mode:'exact',priority:'10',x:360,y:340,target:resume});
  await trigger({label:'Pedir agente',matchText:'agente',mode:'phrase',priority:'20',x:680,y:340,target:human});
  await connect(page,'inicio',order,'2');await connect(page,order,'fim');await connect(page,resume,order);await publish(page);
  mkdirSync('.artifacts/evidence',{recursive:true});await page.locator('.editor-board').screenshot({path:'.artifacts/evidence/editor-trigger-cards.png'});
  await contact(page,{id:'gatilhos-no-pedido-ficticio',name:'Gatilhos fictícios',flow:flowId});for(const value of ['oi','2','Referência fictícia mantida'])await say(page,value);
  let state=await readState(page,zigue);const active=state.conversations.find(c=>c.contactId==='gatilhos-no-pedido-ficticio');const orderId=active.orderId;const initial=state.orders.find(o=>o.id===orderId);expect(active.orderStepIndex).toBe(1);expect(initial.fields.filter(f=>f.filled)).toHaveLength(1);
  await say(page,'0');state=await readState(page,zigue);expect(state.conversations.find(c=>c.id===active.id).nodeId).toBe('inicio');expect(state.orders.find(o=>o.id===orderId).fields.filter(f=>f.filled)).toHaveLength(1);
  await say(page,'retomar');state=await readState(page,zigue);expect(state.conversations.find(c=>c.id===active.id).nodeId).toBe(order);expect(state.conversations.find(c=>c.id===active.id).orderStepIndex).toBe(1);expect(state.orders.find(o=>o.id===orderId).number).toBe(initial.number);
  await say(page,'reagente não é a palavra reservada');state=await readState(page,zigue);expect(state.conversations.find(c=>c.id===active.id).paused).toBe(false);expect(state.conversations.find(c=>c.id===active.id).orderStepIndex).toBe(1);
  await say(page,'quero falar com um agente');state=await readState(page,zigue);let transferred=state.conversations.find(c=>c.id===active.id);expect(transferred.paused).toBe(true);expect(state.orders.find(o=>o.id===orderId).fields.filter(f=>f.filled)).toHaveLength(1);const outbound=transferred.messages.filter(m=>m.direction==='out').length;
  await say(page,'0');state=await readState(page,zigue);transferred=state.conversations.find(c=>c.id===active.id);expect(transferred.messages.filter(m=>m.direction==='out')).toHaveLength(outbound);expect(transferred.paused).toBe(true);
  await page.getByRole('button',{name:'Abrir na caixa de conversas'}).click();await expect(page.getByRole('button',{name:/^(Retomar automação|Devolver à automação)$/})).toBeVisible();await page.getByRole('button',{name:/^(Retomar automação|Devolver à automação)$/}).click();const continueButton=page.getByRole('button',{name:'Continuar de onde parou',exact:true});if(await continueButton.isVisible())await continueButton.click();await expect.poll(async()=>(await readState(page,zigue)).conversations.find(c=>c.id===active.id).paused).toBe(false);
  state=await readState(page,zigue);expect(state.orders.find(o=>o.id===orderId).fields.filter(f=>f.filled)).toHaveLength(1);expect(state.orders.filter(o=>o.conversationId===active.id)).toHaveLength(1);
  await contact(page,{id:'gatilhos-no-pedido-ficticio',name:'Gatilhos fictícios',flow:flowId});await file(page,'retomada-ficticia.png','image/png',makePNG(),'Legenda na retomada');state=await readState(page,zigue);expect(state.orders.find(o=>o.id===orderId).status).toBe('ready');expect(state.orders.find(o=>o.id===orderId).fields.find(f=>f.label==='Referência preservada').value).toBe('Referência fictícia mantida');
});
