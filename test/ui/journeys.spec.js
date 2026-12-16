import {test,expect,enter,navigate,readState,contact,say,file} from './fixtures.js';
import {makePNG,makePDF} from '../helpers.js';
import {mkdirSync} from 'node:fs';
const PNG=makePNG(),PDF=makePDF();
const simA={id:'cliente-a-ficticio',name:'Cliente A fictício',flow:'pet'},simB={id:'cliente-b-ficticio',name:'Cliente B fictício',flow:'flowers'};
async function openOrder(page,name){await navigate(page,'orders');const back=page.getByRole('button',{name:'Voltar para a fila',exact:true});if(await back.count())await back.click();await page.locator('#order-filter').selectOption('all');const row=page.getByRole('row').filter({hasText:name});await row.getByRole('button',{name:'Ver pedido',exact:true}).click();}

test('UI: Pet, flores, FIFO, foto/PDF, opcionais, dedup, refresh e dez esclarecimentos',async({page,zigue})=>{
  await enter(page,zigue);await contact(page,simA);await say(page,'oi');await say(page,'2');await say(page,'1');
  let state=await readState(page,zigue);const a=state.orders.find(o=>o.contactName===simA.name);expect(a.number).toBe(1);const createdA=a.createdAt;
  await say(page,'isto é texto, não uma foto');state=await readState(page,zigue);expect(state.conversations.find(c=>c.contactId===simA.id).nodeId).toBe('photo');expect(state.orders[0].status).not.toBe('ready');
  await contact(page,simB);for(const value of ['oi','2','2','1','Cartinha fictícia: feliz dia, com carinho.','1'])await say(page,value);
  await say(page,'sim');state=await readState(page,zigue);expect(state.conversations.find(c=>c.contactId===simB.id).nodeId).toBe('couple_image');
  await file(page,'flores-ficticias.png','image/png',PNG,'Legenda fictícia da imagem da cartinha');await say(page,'1');
  state=await readState(page,zigue);let b=state.orders.find(o=>o.contactName===simB.name);expect(b.number).toBe(2);expect(b.status).toBe('ready');expect(state.orders.find(o=>o.id===a.id).status).toBe('collecting');
  await navigate(page,'orders');await page.locator('#order-filter').selectOption('ready');await expect(page.getByRole('row').filter({hasText:simB.name})).toBeVisible();await expect(page.getByRole('row').filter({hasText:simA.name})).toHaveCount(0);
  await openOrder(page,simB.name);await expect(page.getByText('Cartinha fictícia: feliz dia, com carinho.',{exact:true}).first()).toBeVisible();await expect(page.locator('.answer-card img').first()).toBeVisible();
  mkdirSync('.artifacts/evidence',{recursive:true});await page.screenshot({path:'.artifacts/evidence/flores-com-imagem.png',fullPage:true});
  await openOrder(page,simA.name);
  for(let i=1;i<=10;i++){
    const form=page.locator('form[data-form="clarify"]');await form.locator('[name="text"]').fill(`Esclarecimento fictício ${i}: qual detalhe adicional?`);await form.locator('[name="expectedType"]').selectOption('text');const pending=page.waitForResponse(r=>r.url().includes('/actions')&&r.request().method()==='POST');await form.getByRole('button',{name:'Solicitar retorno'}).click();expect((await pending).status()).toBe(200);
    await contact(page,simA);await say(page,`Detalhe fictício ${i}`);await openOrder(page,simA.name);
  }
  state=await readState(page,zigue);const clarified=state.orders.find(o=>o.id===a.id);expect(clarified.number).toBe(1);expect(clarified.createdAt).toBe(createdA);expect(clarified.timeline.filter(t=>t.text.startsWith('Esclarecimento recebido:')).length).toBe(10);expect(state.conversations.find(c=>c.contactId===simA.id).nodeId).toBe('photo');
  await contact(page,simA);await file(page,'pet-ficticio.png','image/png',PNG,'Legenda fictícia do pet, separada do texto');
  state=await readState(page,zigue);const beforeRepeat=state.conversations.find(c=>c.contactId===simA.id).messages.length;await page.getByText('Testar eventos duplicados',{exact:true}).click();const repeated=page.waitForResponse(r=>r.url().endsWith('/api/simulate'));await page.getByRole('button',{name:'Repetir último evento',exact:true}).click();expect((await repeated).status()).toBe(200);state=await readState(page,zigue);expect(state.conversations.find(c=>c.contactId===simA.id).messages.length).toBe(beforeRepeat);
  await page.reload();await contact(page,simA);state=await readState(page,zigue);expect(state.conversations.find(c=>c.contactId===simA.id).nodeId).toBe('authorization');
  await say(page,'sim');state=await readState(page,zigue);expect(state.conversations.find(c=>c.contactId===simA.id).nodeId).toBe('authorization');
  await file(page,'autorizacao-ficticia.pdf','application/pdf',PDF,'Autorização fictícia original em PDF');await say(page,'1');await say(page,'Nina & família — texto fictício da gravação');await say(page,'1');
  state=await readState(page,zigue);const completeA=state.orders.find(o=>o.id===a.id);expect(completeA.status).toBe('ready');expect(completeA.number).toBe(1);expect(completeA.createdAt).toBe(createdA);expect(completeA.fields.find(f=>f.label==='Foto do pet').media.mime).toBe('image/png');expect(completeA.fields.some(f=>f.media?.mime==='application/pdf')).toBe(true);expect(completeA.answers.some(a=>a.value==='Nina & família — texto fictício da gravação')).toBe(true);
  await openOrder(page,simA.name);await expect(page.getByText('Nina & família — texto fictício da gravação',{exact:true}).first()).toBeVisible();await expect(page.getByRole('link',{name:/autorizacao-ficticia.pdf/}).first()).toBeVisible();await page.screenshot({path:'.artifacts/evidence/pet-foto-pdf-esclarecimentos.png',fullPage:true});
  await contact(page,{id:'flores-sem-opcionais',name:'Sem opcionais fictício',flow:'flowers'});for(const value of ['oi','2','2','2','2','1'])await say(page,value);state=await readState(page,zigue);expect(state.orders.find(o=>o.contactName==='Sem opcionais fictício').status).toBe('ready');
});

test('UI: módulo Pedidos desligado mantém preços, suporte, inbox e retorno explícito',async({page,zigue})=>{
  await enter(page,zigue);await navigate(page,'settings');const changed=page.waitForResponse(r=>r.url().endsWith('/api/settings'));await page.locator('#orders-enabled').uncheck();expect((await changed).status()).toBe(200);await navigate(page,'dashboard');await expect(page.getByRole('heading',{name:'Visão geral',exact:true})).toBeVisible();await expect(page.locator('[data-action="nav"][data-view="orders"]')).toHaveCount(0);
  const original=(await readState(page,zigue)).orders.length;await contact(page,{id:'precos-sem-pedidos',name:'Preços fictícios',flow:'pet'});await say(page,'oi');await say(page,'1');await expect(page.locator('.messages')).toContainText('R$ 40');expect((await readState(page,zigue)).orders.length).toBe(original);
  await contact(page,{id:'suporte-sem-pedidos',name:'Suporte fictício',flow:'pet'});await say(page,'oi');await say(page,'3');let s=await readState(page,zigue);const c=s.conversations.find(c=>c.contactId==='suporte-sem-pedidos');expect(c.paused).toBe(true);await say(page,'mensagem para atendimento humano');await page.getByRole('button',{name:'Abrir na caixa de conversas'}).click();await expect(page.getByRole('button',{name:'Devolver à automação',exact:true})).toBeVisible();const form=page.locator('form[data-form="manual"]');await form.locator('[name="text"]').fill('Resposta manual fictícia');await form.getByRole('button',{name:'Registrar resposta'}).click();await expect(page.locator('.messages')).toContainText('Resposta manual fictícia');await page.getByRole('button',{name:'Devolver à automação',exact:true}).click();await page.locator('[data-action=return-continue]').click();s=await readState(page,zigue);expect(s.conversations.find(x=>x.id===c.id).paused).toBe(false);expect(s.orders.length).toBe(original);
  await navigate(page,'settings');await page.locator('#orders-enabled').check();await expect.poll(async()=>(await readState(page,zigue)).settings.ordersEnabled).toBe(true);
});
