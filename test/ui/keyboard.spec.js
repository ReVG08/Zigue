import {test,expect,enter,readState} from './fixtures.js';

test('Canvas pelo teclado: Enter conecta portas e edita a condição da seta publicada',async({page,zigue})=>{
  await enter(page,zigue);
  const flows=page.locator('[data-action="nav"][data-view="flows"]');await flows.focus();await flows.press('Enter');
  const newFlow=page.locator('[data-action="new-flow"]');const created=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/flows'&&r.request().method()==='POST');await newFlow.focus();await newFlow.press('Enter');expect((await created).status()).toBe(201);
  const flowId=await page.locator('#flow-select').inputValue();await page.locator('#flow-name').fill('Fluxo fictício por teclado');await page.locator('#node-form [name="type"]').selectOption('ask');await page.locator('#node-form [name="label"]').fill('Pergunta pelo teclado');await page.locator('#node-form [name="prompt"]').fill('Digite 4 para continuar.');
  const output=page.locator('.connector-out[data-id="inicio"][data-condition="2"]');await output.focus();await output.press('Enter');await expect(page.locator('.graph')).toHaveClass(/connecting/);await expect(output).toBeFocused();
  const focus=await output.evaluate(el=>({visible:el.matches(':focus-visible'),width:getComputedStyle(el).outlineWidth,style:getComputedStyle(el).outlineStyle}));expect(focus.visible).toBe(true);expect(parseFloat(focus.width)).toBeGreaterThan(0);expect(focus.style).not.toBe('none');
  const input=page.locator('.connector-in[data-id="fim"]');await input.focus();await input.press('Enter');
  const wire=page.locator('g.edge-hit[data-source-id="inicio"][data-target-id="fim"]');await expect(wire).toHaveCount(1);await wire.focus();await wire.press('Enter');await expect(page.locator('#edge-form')).toBeVisible();
  await page.locator('#edge-form [name="conditionType"]').selectOption('exact');await page.locator('#edge-form [name="value"]').fill('4');const saveCondition=page.locator('#edge-form button[type="submit"]');await saveCondition.focus();await saveCondition.press('Enter');await expect(page.locator('#edge-form')).not.toBeVisible();await expect(page.locator('g.edge-hit[data-source-id="inicio"] text')).toHaveText('4');
  const publish=page.locator('[data-action="publish-flow"]');const published=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/flows/'+flowId+'/publish'&&r.request().method()==='POST');await publish.focus();await publish.press('Enter');const result=await published;expect(result.status()).toBe(200);
  const flow=(await readState(page,zigue)).flows.find(f=>f.id===flowId);expect(flow.version).toBe(1);expect(flow.published.edges).toHaveLength(1);expect(flow.published.edges[0]).toMatchObject({source:'inicio',target:'fim',condition:{type:'exact',value:'4'}});
});
