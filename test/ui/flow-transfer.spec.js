import { test, expect, enter, navigate, readState } from './fixtures.js';
import { readFile } from 'node:fs/promises';

function sampleFlow() {
 const node = (id, type, prompt, next = null, extra = {}) => ({ id, type, prompt, next, label: id, ...extra });
 return { id: 'synthetic-transfer-ui', name: 'Transferência <script>window.__transferInjected=true</script>', draft: { start: 'menu', nodes: [
  node('menu', 'ask', '1 Prices, 2 Order, 3 Help, 4 Other'), node('prices', 'message', 'Prices {{empresa.nome}}', 'end'),
  node('order', 'order', '', 'confirm', { afterFinish: 'later', steps: [
   ['name', 'Nome livre', 'message'], ['note', 'Observação livre', 'message'], ['address', 'Endereço livre', 'message'], ['photo', 'Foto livre', 'image'], ['pdf', 'PDF livre', 'document']
  ].map(([id, label, responseType]) => ({ id, label, responseType, prompt: 'Synthetic ' + label })) }),
  node('confirm', 'message', 'Collection ready', 'end'), node('help', 'human', 'A human will help'), node('other', 'message', 'Other', 'end'),
  node('later', 'message', 'Synthetic follow-up', 'end', { sendMode: 'delay', delayMinutes: 30 }), node('end', 'end', 'Done'),
  node('global', 'trigger', '', 'menu', { enabled: true, matchText: '0', matchMode: 'exact', priority: 10 })
 ], edges: [
  ...[['1', 'prices'], ['2', 'order'], ['3', 'help'], ['4', 'other']].map(([value, target]) => ({ id: 'edge-' + value, source: 'menu', target, condition: { type: 'exact', value } })),
  ...[['prices', 'end'], ['order', 'confirm'], ['confirm', 'end'], ['other', 'end'], ['later', 'end'], ['global', 'menu']].map(([source, target]) => ({ id: source + '-next', source, target, condition: { type: 'always' } })),
  { id: 'after-finalize', source: 'order', sourcePort: 'afterFinish', target: 'later', condition: { type: 'always' } }
 ] } };
}
async function chooseLocale(page, locale) {
 let select = page.locator('[data-locale-select]:visible').first();
 if (!await select.count()) { await page.locator('[data-action=mobile-more]:visible').click(); select = page.locator('[data-locale-select]:visible').first(); }
 const response = page.waitForResponse(r => new URL(r.url()).pathname === '/api/account/locale' && r.request().method() === 'PATCH');
 await select.selectOption(locale); expect((await response).status()).toBe(200);
 await expect(page.locator('html')).toHaveAttribute('lang', locale);
 if (await page.locator('#mobile-more-dialog[open]').count()) await page.keyboard.press('Escape');
}
for (const width of [390, 1440]) test('Settings flow JSON round trip is explicit, private and inactive at ' + width + 'px', async ({ page, zigue }, testInfo) => {
 await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
 await enter(page, zigue); const apiHeaders = { 'X-Zigue': '1', Origin: zigue.url };
 const source = sampleFlow(); const created = await page.request.post(zigue.url + '/api/flows', { headers: apiHeaders, data: source }); expect(created.status()).toBe(201);
 const published = await page.request.post(zigue.url + '/api/flows/' + source.id + '/publish', { headers: apiHeaders, data: {} }); expect(published.status()).toBe(200);
 const before = await readState(page, zigue);
 await page.reload(); await expect(page.getByRole('heading', { name: width <= 767 ? 'Conversas' : 'Visão geral', exact: true })).toBeVisible();
 await navigate(page, 'settings');
 const panel = page.locator('#flow-transfer-settings'); await expect(panel).toBeVisible();
 await panel.locator(':scope > summary').click();
 await page.locator('#flow-transfer-flow').selectOption(source.id);
 await page.locator('#flow-transfer-version').selectOption('published');
 await panel.getByRole('button', { name: 'Prévia da exportação', exact: true }).click();
 await expect(page.locator('#flow-transfer-preview-title')).toBeVisible();
 await expect(page.locator('.flow-transfer-json pre')).toContainText('<script>window.__transferInjected=true</script>');
 expect(await page.evaluate(() => window.__transferInjected)).toBeUndefined();
 const finish = page.locator('#flow-transfer-finish'); await expect(finish).toBeDisabled();
 await page.locator('#flow-transfer-confirm').check(); await expect(finish).toBeEnabled();
 const downloaded = page.waitForEvent('download', { timeout: 10000 }); await finish.click(); const download = await downloaded;
 const text = await readFile(await download.path(), 'utf8'), document = JSON.parse(text);
 expect(document.format).toBe('zigue-flow'); expect(document.flow.graph.edges.filter(edge => edge.condition.type === 'exact')).toHaveLength(4);
 expect(document.flow.graph.nodes.find(node => node.type === 'order').steps).toHaveLength(5);
 expect(text).not.toContain('password'); expect(text).not.toContain('contactId'); expect(text).not.toContain('conversationId');
 const selectedFilename = 'synthetic-<b>&"fluxo-ёж.json';
 await page.locator('#flow-transfer-file').setInputFiles({ name: selectedFilename, mimeType: 'application/json', buffer: Buffer.from(text) });
 const selectedCaption = panel.locator('[data-file-selection]');
 await expect(selectedCaption).toHaveText(selectedFilename);
 expect(await selectedCaption.locator('*').count()).toBe(0);
 // Local selection renders and complete locale renders must use the retained File's exact name.
 await page.locator('#flow-transfer-version').selectOption('draft');
 await expect(selectedCaption).toHaveText(selectedFilename);
 for (const locale of ['ru', 'id', 'pt-BR']) { await chooseLocale(page, locale); await expect(selectedCaption).toHaveText(selectedFilename); }
 expect(await selectedCaption.locator('*').count()).toBe(0);
 await panel.getByRole('button', { name: 'Prévia da importação', exact: true }).click();
 await expect(page.locator('#flow-transfer-preview-title')).toHaveText('Prévia da importação');
 await expect(page.getByText('Ao importar, todos os gatilhos globais ficam desativados para revisão.', { exact: true })).toBeVisible();
 await expect(page.locator('#flow-transfer-finish')).toBeDisabled();
 await page.locator('#flow-transfer-confirm').check();
 await page.locator('#flow-transfer-finish').click();
 await expect(page.getByText('Fluxo importado como novo rascunho. Revise as referências antes de publicar.', { exact: true })).toBeVisible();
 const after = await readState(page, zigue); expect(after.flows).toHaveLength(before.flows.length + 1);
 const copy = after.flows.find(flow => flow.name === source.name && flow.id !== source.id);
 expect(copy.published).toBeNull(); expect(copy.version).toBe(0); expect(copy.draft.nodes.find(node => node.type === 'trigger').enabled).toBe(false);
 expect(copy.draft.nodes.find(node => node.sendMode === 'delay').delayMinutes).toBe(30);
 expect(copy.draft.nodes.find(node => node.type === 'order').steps.map(step => step.label)).toEqual(['Nome livre', 'Observação livre', 'Endereço livre', 'Foto livre', 'PDF livre']);
 expect(after.orders).toEqual(before.orders); expect(after.conversations).toEqual(before.conversations); expect(after.scheduledMessages).toEqual(before.scheduledMessages); expect(after.settings).toEqual(before.settings);
 expect(await page.evaluate(() => window.__transferInjected)).toBeUndefined();
 await page.locator('#flow-transfer-file').setInputFiles({ name: 'invalid-utf8.json', mimeType: 'application/json', buffer: Buffer.from([0xff, 0xfe, 0x7b]) });
 await panel.getByRole('button', { name: 'Prévia da importação', exact: true }).click();
 await expect(panel.getByRole('alert')).toHaveText('Arquivo de fluxo inválido. Use um JSON Zigue válido.');
 expect((await readState(page, zigue)).flows).toHaveLength(after.flows.length);
 expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
 await panel.screenshot({ path: testInfo.outputPath('flow-transfer-panel-' + width + '.png') });
 await page.screenshot({ path: testInfo.outputPath('flow-transfer-' + width + '.png') });
});
