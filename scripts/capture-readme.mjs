#!/usr/bin/env node
// Rebuild documentation screenshots from an isolated instance and generated demo data.
// No existing instance, account, WhatsApp session or environment file is used.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { createApp } from '../server.js';
import { makePDF } from '../test/helpers.js';

if (!process.env.PLAYWRIGHT_BROWSERS_PATH) process.env.PLAYWRIGHT_BROWSERS_PATH = resolve('.cache/playwright');
const { chromium } = await import('@playwright/test');
const output = resolve('docs/screenshots');
const scratch = resolve('.artifacts/readme-capture');
mkdirSync(output, { recursive: true });
mkdirSync(scratch, { recursive: true });
const dataDir = mkdtempSync(join(scratch, 'synthetic-'));
const app = createApp({ dataDir, provider: 'mock' });
app.server.listen(0, '127.0.0.1');
await once(app.server, 'listening');
const base = 'http://127.0.0.1:' + app.server.address().port;
const browser = await chromium.launch({ channel: 'chromium', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'en-US', timezoneId: 'America/Sao_Paulo', reducedMotion: 'reduce' });
const page = await context.newPage();
page.setDefaultTimeout(15000);
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const api = async (path, data, method = 'POST') => {
  const response = await context.request.fetch(base + path, { method, headers: { 'X-Zigue': '1', 'X-Zigue-Locale': 'en' }, ...(data === undefined ? {} : { data }) });
  assert(response.ok(), path + ' returned ' + response.status());
  return response.json();
};
async function capture(filename) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].filter(image => {
      const rect = image.getBoundingClientRect();
      return rect.bottom > 0 && rect.top < innerHeight;
    }).map(image => image.decode().catch(() => {})));
  });
  assert.equal(await page.locator('.locale-control > span').first().textContent(), 'Language', 'Language selector was not localized');
  const dimensions = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));
  assert(dimensions.document <= dimensions.viewport + 1, filename + ' has page overflow');
  await page.screenshot({ path: join(output, filename) });
  console.log('Captured ' + filename);
}
try {
  await api('/api/setup', { username: 'docs-demo', name: 'Demo operator', password: randomBytes(24).toString('base64url'), locale: 'en' });
  await api('/api/account/locale', { locale: 'en' }, 'PATCH');
  const illustration = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 480;
    const c = canvas.getContext('2d');
    c.fillStyle = '#e6f1ec'; c.fillRect(0, 0, 640, 480);
    c.fillStyle = '#a9d9c6'; c.beginPath(); c.arc(320, 216, 154, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#123f43'; c.beginPath(); c.ellipse(228, 200, 43, 87, -.35, 0, Math.PI * 2); c.ellipse(412, 200, 43, 87, .35, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff8e9'; c.beginPath(); c.ellipse(320, 240, 105, 112, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#123f43'; c.beginPath(); c.arc(283, 218, 9, 0, Math.PI * 2); c.arc(357, 218, 9, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(320, 263, 18, 13, 0, 0, Math.PI * 2); c.fill();
    c.lineWidth = 6; c.lineCap = 'round'; c.beginPath(); c.moveTo(320, 276); c.lineTo(320, 291); c.moveTo(299, 292); c.quadraticCurveTo(320, 311, 341, 292); c.strokeStyle = '#123f43'; c.stroke();
    c.font = '600 18px system-ui'; c.textAlign = 'center'; c.fillStyle = '#42675c'; c.fillText('ILLUSTRATED DEMO · NO REAL CUSTOMER MEDIA', 320, 430);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  const image = await api('/api/uploads', { name: 'pet-illustration-demo.png', mime: 'image/png', data: illustration });
  const document = await api('/api/uploads', { name: 'authorization-demo.pdf', mime: 'application/pdf', data: makePDF().toString('base64') });
  const flow = {
    id: 'docs-demo', name: 'Demo studio',
    draft: {
      start: 'welcome',
      nodes: [
        { id: 'welcome', type: 'ask', label: 'Welcome', prompt: 'Hello! Choose an option:\n1. Prices\n2. Create an order\n3. Talk to a person\n4. About this demo', position: { x: 30, y: 30 } },
        { id: 'prices', type: 'message', label: 'Send prices', prompt: 'Demo prices start at 40. This is synthetic content.', next: 'end', position: { x: 360, y: 30 } },
        { id: 'order', type: 'order', label: 'Personalized pet tag', position: { x: 360, y: 220 }, steps: [
          { id: 'name', prompt: 'What name should appear on the tag?', responseType: 'message', label: 'Name on tag' },
          { id: 'shape', prompt: 'Would you like a round or square tag?', responseType: 'message', label: 'Shape' },
          { id: 'photo', prompt: 'Send a sample image of the pet.', responseType: 'image', label: 'Pet photo' },
          { id: 'authorization', prompt: 'Send the sample authorization PDF.', responseType: 'document', label: 'Authorization PDF' },
          { id: 'note', prompt: 'Add a delivery note for this demo.', responseType: 'message', label: 'Delivery note' }
        ], next: 'confirm', afterFinish: 'followup' },
        { id: 'support', type: 'human', label: 'Human handoff', prompt: 'An operator will continue. Automation is paused.', position: { x: 360, y: 440 } },
        { id: 'about', type: 'message', label: 'About the demo', prompt: 'This is a deterministic flow with no AI. No real message is sent.', next: 'end', position: { x: 360, y: 650 } },
        { id: 'confirm', type: 'message', label: 'Collection complete', prompt: 'The sample order is ready for an operator to review.', next: 'end', position: { x: 700, y: 220 } },
        { id: 'followup', type: 'message', label: 'After finalization', prompt: 'Thank you. This demo has no real delivery.', next: 'end', position: { x: 700, y: 440 } },
        { id: 'end', type: 'end', label: 'End', prompt: 'Demo complete.', position: { x: 1040, y: 220 } }
      ],
      edges: [
        { id: 'edge-prices', source: 'welcome', target: 'prices', condition: { type: 'exact', value: '1' } },
        { id: 'edge-order', source: 'welcome', target: 'order', condition: { type: 'exact', value: '2' } },
        { id: 'edge-support', source: 'welcome', target: 'support', condition: { type: 'exact', value: '3' } },
        { id: 'edge-about', source: 'welcome', target: 'about', condition: { type: 'exact', value: '4' } }
      ]
    }
  };
  await api('/api/flows', flow);
  await api('/api/flows/' + flow.id + '/publish', {});
  await api('/api/settings', { ordersEnabled: true, agendaEnabled: true, businessTimezone: 'America/Sao_Paulo', defaultFlowId: flow.id }, 'PATCH');
  let seq = 0;
  const incoming = (id, name, text, media) => api('/api/simulate', { contactId: id, name, flowId: flow.id, text, media, eventId: 'docs-event-' + (++seq) });
  for (const text of ['hello', '2', 'Luna', 'Round']) await incoming('demo-maya', 'Maya · demo', text);
  for (const text of ['hello', '2', 'Bento', 'Square']) await incoming('demo-noah', 'Noah · demo', text);
  await incoming('demo-noah', 'Noah · demo', 'Original demo illustration.', image);
  await incoming('demo-noah', 'Noah · demo', 'Synthetic authorization document.', document);
  await incoming('demo-noah', 'Noah · demo', 'Pickup at the demo studio. No real delivery.');
  for (const text of ['hello', '3']) await incoming('demo-lina', 'Lina · demo', text);
  await incoming('demo-lina', 'Lina · demo', 'Thank you. I will wait for the demo operator.');
  await incoming('demo-eli', 'Eli · demo', 'hello');
  const state = await api('/api/state', undefined, 'GET');
  const readyOrder = state.orders.find(order => order.contactName === 'Noah · demo');
  assert(readyOrder && readyOrder.status === 'ready', 'Demo order was not ready');
  const day = new Date(); day.setDate(day.getDate() + 1); day.setUTCHours(17, 0, 0, 0);
  await api('/api/calendar', { orderId: readyOrder.id, kind: 'pickup', title: 'Demo pickup — Noah', startAt: day.toISOString(), endAt: new Date(+day + 1800000).toISOString(), timezone: 'America/Sao_Paulo', resource: 'Demo counter' });

  await page.goto(base + '/#inbox');
  await page.locator('.sidebar').waitFor();
  await page.waitForFunction(() => document.documentElement.lang === 'en');
  await page.locator('.contact-item').filter({ hasText: 'Noah · demo' }).click();
  await capture('inbox-en.png');
  await page.goto(base + '/#flows');
  await page.locator('#flow-select').selectOption(flow.id);
  await page.locator('.graph-node[data-id="order"] .node-body').click();
  assert.equal(await page.locator('.flow-toolbar .dirty').count(), 0, 'Selecting a node changed the draft');
  await page.evaluate(() => scrollTo(0, 0));
  await capture('editor-en.png');
  await page.goto(base + '/#orders');
  await page.locator('[data-action="open-order"][data-id="' + readyOrder.id + '"]').first().click();
  await page.locator('.answer-card').filter({ has: page.getByRole('heading', { name: 'Pet photo', exact: true }) }).scrollIntoViewIfNeeded();
  await capture('order-en.png');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + '/#inbox');
  await page.reload();
  await page.locator('.mobile-bottom-nav').waitFor();
  await capture('mobile-en.png');
  await page.locator('.contact-item').filter({ hasText: 'Noah · demo' }).click();
  await capture('mobile-chat-en.png');
  assert.deepEqual(errors, [], 'Page errors during capture');
  writeFileSync(join(scratch, 'capture-summary.json'), JSON.stringify({ provider: 'mock', syntheticOnly: true, existingInstanceTouched: false, locale: 'en', timeZone: 'America/Sao_Paulo', screenshots: ['inbox-en.png', 'editor-en.png', 'order-en.png', 'mobile-en.png', 'mobile-chat-en.png'], pageErrors: errors }, null, 2));
} finally {
  await browser.close();
  await app.close();
  rmSync(dataDir, { recursive: true, force: true });
}
