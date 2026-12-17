import {test,expect,enter,navigate,readState} from './fixtures.js';
import {makePNG,makePDF} from '../helpers.js';

test.use({locale:'pt-BR'});

test('Localized simulator file control keeps keyboard, blur and PNG/PDF replies with browser in Portuguese',async({page,zigue})=>{
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await enter(page,zigue);
  await page.locator('#account-language').selectOption('ru');
  await expect(page.locator('html')).toHaveAttribute('lang','ru');
  await navigate(page,'simulator');
  await page.locator('#sim-flow').selectOption('pet');

  // Removing a focused input while committing a change must not reenter the DOM render.
  await page.locator('#sim-contact').fill('localized-files-ficticio');
  await page.locator('#sim-contact').dispatchEvent('change');
  await page.locator('#sim-name').fill('Conversas');
  await page.locator('#sim-name').press('Tab');
  await expect(page.locator('#sim-contact')).toHaveValue('localized-files-ficticio');
  await expect(page.locator('#sim-name')).toHaveValue('Conversas');
  await expect(page.locator('.toast.error')).toHaveCount(0);

  async function reply(text){
    await page.locator('#sim-text').fill(text);
    const pending=page.waitForResponse(response=>response.url().endsWith('/api/simulate')&&response.request().method()==='POST');
    await page.locator('form[data-form=simulate] button[type=submit]').click();
    expect((await pending).status()).toBe(200);
    await expect(page.locator('#sim-text')).toHaveValue('');
  }
  async function upload(name,mimeType,buffer,caption){
    const pending=page.waitForResponse(response=>response.url().endsWith('/api/uploads')&&response.request().method()==='POST');
    await page.locator('#sim-file').setInputFiles({name,mimeType,buffer});
    expect((await pending).status()).toBe(201);
    await expect(page.locator('.sim-attachment')).toContainText(name);
    await reply(caption);
  }

  for(const text of ['oi','2','1'])await reply(text);
  await expect(page.locator('#sim-file[data-locale-file]')).toHaveCount(1);
  await expect(page.locator('.locale-file-button')).toHaveText('Выбрать файл');
  await expect(page.locator('.locale-file-name')).toHaveText('Файл не выбран');
  await page.locator('#sim-file').focus();
  await expect(page.locator('#sim-file')).toBeFocused();
  await upload('Conversas.png','image/png',makePNG(),'Finalizar pedido');

  await page.locator('#account-language').selectOption('id');
  await expect(page.locator('html')).toHaveAttribute('lang','id');
  await expect(page.locator('.locale-file-button')).toHaveText('Pilih berkas');
  await expect(page.locator('.locale-file-name')).toHaveText('Belum ada berkas dipilih');
  await upload('Nome.pdf','application/pdf',makePDF(),'Nome');

  const state=await readState(page,zigue);
  expect(state.orders).toHaveLength(1);
  const order=state.orders[0],conversation=state.conversations.find(item=>item.contactId==='localized-files-ficticio');
  expect(order.fields.some(field=>field.media?.name==='Conversas.png')).toBe(true);
  expect(order.fields.some(field=>field.media?.name==='Nome.pdf')).toBe(true);
  expect(conversation.name).toBe('Conversas');
  expect(conversation.messages.some(message=>message.direction==='in'&&message.text==='Finalizar pedido')).toBe(true);
  expect(conversation.messages.some(message=>message.direction==='in'&&message.text==='Nome')).toBe(true);
  await expect(page.locator('.toast.error')).toHaveCount(0);
  expect(errors).toEqual([]);
});
