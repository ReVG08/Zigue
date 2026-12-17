#!/usr/bin/env node
// Synthetic HTTP release check. No real WhatsApp provider, account, or destination.
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { makePNG, makePDF } from '../test/helpers.js';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const PASSWORD = () => 'Synthetic-' + randomBytes(24).toString('hex') + '!';
const FLOW = 'release-smoke-order';
const SCHEDULE = 'release-smoke-delay';
const DELIVERY = 'Synthetic delivery confirmed by a human.';
const CONTINUATION = 'Only the configured finalization route.';
const FOLLOWUP = 'Synthetic delayed message; never sent to a telephone.';

function localBase(input) {
  const url = new URL(input);
  assert.equal(url.protocol, 'http:', 'Smoke only accepts local HTTP.');
  assert(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), 'Smoke refuses non-loopback targets.');
  assert(!url.username && !url.password && !url.search && !url.hash && url.pathname === '/', 'Use a plain local origin.');
  return url.origin;
}
function client(base, initialCookie = '') {
  let cookie = initialCookie;
  async function request(path, { method = 'GET', body, expected = 200, useCookie = true } = {}) {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(useCookie && cookie ? { Cookie: cookie } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json', 'X-Zigue': '1', Origin: base }),
        'X-Zigue-Locale': 'en'
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10000)
    });
    assert.equal(response.status, expected, method + ' ' + path + ' returned HTTP ' + response.status);
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    const bytes = Buffer.from(await response.arrayBuffer());
    let value;
    try { value = JSON.parse(bytes.toString('utf8')); } catch { value = bytes; }
    return value;
  }
  return { request, getCookie: () => cookie };
}
async function waitFor(check, { timeout = 20000, description = 'condition' } = {}) {
  const until = Date.now() + timeout;
  let result;
  do {
    result = await check();
    if (result) return result;
    await delay(200);
  } while (Date.now() < until);
  throw new Error('Timed out waiting for ' + description);
}
async function waitHealth(base) {
  await waitFor(async () => {
    try {
      const r = await fetch(base + '/health', { signal: AbortSignal.timeout(2000) });
      return r.ok && (await r.json()).ok === true;
    } catch { return false; }
  }, { timeout: 90000, description: 'the local health endpoint' });
}
async function publish(api, flow) {
  await api('/api/flows', { method: 'POST', body: flow, expected: 201 });
  await api('/api/flows/' + flow.id + '/publish', { method: 'POST', body: {} });
}
const orderFlow = () => ({
  id: FLOW, name: 'Synthetic release order',
  draft: {
    start: 'menu',
    nodes: [
      { id: 'menu', type: 'ask', label: 'Synthetic menu', prompt: 'Choose 2 to create a synthetic order.' },
      {
        id: 'order', type: 'order', label: 'Synthetic grouped order', next: 'ready', afterFinish: 'configured',
        steps: [
          { id: 'brief', label: 'Synthetic brief', prompt: 'Describe the synthetic item.', responseType: 'message' },
          { id: 'photo', label: 'Synthetic photo', prompt: 'Upload the generated test image.', responseType: 'image' },
          { id: 'document', label: 'Synthetic document', prompt: 'Upload the generated test PDF.', responseType: 'document' }
        ]
      },
      { id: 'ready', type: 'end', label: 'Ready for human delivery', prompt: 'Synthetic collection is ready.' },
      { id: 'configured', type: 'message', label: 'Explicit finalization route', prompt: CONTINUATION, next: 'wait' },
      { id: 'wait', type: 'ask', label: 'Wait after delivery', prompt: 'Waiting for the next synthetic input.', next: 'menu' },
      { id: 'unconfigured', type: 'end', label: 'Must never run', prompt: 'UNCONFIGURED ROUTE MUST NOT RUN' }
    ],
    edges: [{ id: 'order-edge', source: 'menu', target: 'order', condition: { type: 'exact', value: '2' } }, { id: 'other-edge', source: 'menu', target: 'unconfigured', condition: { type: 'exact', value: '3' } }]
  }
});
const scheduledFlow = () => ({
  id: SCHEDULE, name: 'Synthetic pause and scheduled delivery',
  draft: { start: 'later', nodes: [
    { id: 'later', type: 'message', label: 'Short synthetic delay', prompt: FOLLOWUP, sendMode: 'delay', delayMinutes: 0.04, next: 'wait' },
    { id: 'wait', type: 'ask', label: 'Wait after follow-up', prompt: 'Waiting after the synthetic scheduled message.', next: 'later' }
  ] }
});
const conversation = (state, contactId) => state.conversations.find(c => c.contactId === contactId);
const outgoing = (c, text) => c.messages.filter(m => m.direction === 'out' && m.text === text);
const order = (state, id) => state.orders.find(o => o.id === id);

export async function smokeBefore({ baseURL = 'http://127.0.0.1:3222', stateFile = '.artifacts/compose-smoke.json' } = {}) {
  const base = localBase(baseURL), statePath = resolve(stateFile);
  assert(!existsSync(statePath), 'Choose a fresh private smoke state file.');
  await waitHealth(base);
  const primary = client(base), api = primary.request;
  const session = await api('/api/session');
  assert.equal(session.provider, 'mock', 'Smoke refuses a non-mock provider.');
  assert.equal(session.outboundEnabled, false, 'Real outbound must remain disabled.');
  assert.equal(session.setupRequired, true, 'Use a fresh, isolated smoke instance; existing data is never modified.');
  const password = PASSWORD(), username = 'synthetic-admin';
  await api('/api/setup', { method: 'POST', body: { username, name: 'Synthetic release operator', password }, expected: 201 });
  await api('/api/settings', { method: 'PATCH', body: { ordersEnabled: true } });
  await publish(api, orderFlow());
  await publish(api, scheduledFlow());

  let seq = 0;
  const inbound = (contactId, flowId, text, media, eventId) => api('/api/simulate', {
    method: 'POST', body: { contactId, name: 'Synthetic contact ' + contactId, flowId, text, ...(media ? { media } : {}), eventId: eventId || 'smoke-event-' + (++seq) }
  });
  await inbound('synthetic-order', FLOW, 'hello');
  await inbound('synthetic-order', FLOW, '2');
  await inbound('synthetic-order', FLOW, 'Synthetic brief preserved after restart.');
  const pngBytes = makePNG({ width: 64, height: 48 }), pdfBytes = makePDF();
  const png = await api('/api/uploads', { method: 'POST', body: { name: 'synthetic-release.png', mime: 'image/png', data: pngBytes.toString('base64') }, expected: 201 });
  const pdf = await api('/api/uploads', { method: 'POST', body: { name: 'synthetic-release.pdf', mime: 'application/pdf', data: pdfBytes.toString('base64') }, expected: 201 });
  const photoEvent = { contactId: 'synthetic-order', name: 'Synthetic contact synthetic-order', flowId: FLOW, text: 'Synthetic image caption.', media: png, eventId: 'smoke-persisted-photo' };
  await api('/api/simulate', { method: 'POST', body: photoEvent });
  const duplicate = await api('/api/simulate', { method: 'POST', body: photoEvent });
  assert.equal(duplicate.duplicate, true);
  await inbound('synthetic-order', FLOW, 'Synthetic PDF caption.', pdf);
  let state = await api('/api/state');
  assert.equal(state.orders.length, 1);
  const savedOrder = state.orders[0], savedConversation = conversation(state, 'synthetic-order');
  assert.equal(savedOrder.status, 'ready');
  assert.equal(savedOrder.number, 1);
  assert.equal(savedOrder.fieldValues.brief.value, 'Synthetic brief preserved after restart.');
  assert.equal(savedOrder.fieldValues.photo.media.id, png.id);
  assert.equal(savedOrder.fieldValues.document.media.id, pdf.id);
  assert.equal(savedConversation.messages.filter(m => m.media?.id === png.id).length, 1);
  const unauthorized = client(base);
  await unauthorized.request(png.url, { expected: 401 });
  assert.equal(hash(await api(png.url)), hash(pngBytes));
  assert.equal(hash(await api(pdf.url + '?download=1')), hash(pdfBytes));

  await inbound('synthetic-delay', SCHEDULE, 'hello');
  state = await api('/api/state');
  const scheduledConversation = conversation(state, 'synthetic-delay');
  await api('/api/conversations/' + scheduledConversation.id, { method: 'PATCH', body: { paused: true } });
  const job = state.scheduledMessages.find(j => j.conversationId === scheduledConversation.id);
  assert.equal(job.status, 'pending');
  await waitFor(() => Date.now() >= Date.parse(job.dueAt) + 1200, { description: 'a due scheduled message under human control' });
  state = await api('/api/state');
  assert.equal(state.scheduledMessages.find(j => j.id === job.id).status, 'pending');
  assert.equal(outgoing(conversation(state, 'synthetic-delay'), FOLLOWUP).length, 0);
  mkdirSync(dirname(statePath), { recursive: true, mode: 0o700 });
  writeFileSync(statePath, JSON.stringify({
    version: 1, base, username, password, cookie: primary.getCookie(),
    orderId: savedOrder.id, orderNumber: savedOrder.number, conversationId: savedConversation.id,
    png: { id: png.id, url: png.url, hash: hash(pngBytes) }, pdf: { id: pdf.id, url: pdf.url, hash: hash(pdfBytes) },
    photoEvent, scheduledId: scheduledConversation.id, jobId: job.id, dueAt: job.dueAt
  }), { mode: 0o600, flag: 'wx' });
  console.log('Smoke before passed: synthetic order/media and paused schedule reserved for restart.');
  return { phase: 'before', mock: true, privateMedia: true, deduplicated: true, pausedDueMessage: true };
}

export async function smokeAfter({ baseURL = 'http://127.0.0.1:3222', stateFile = '.artifacts/compose-smoke.json' } = {}) {
  const base = localBase(baseURL), saved = JSON.parse(readFileSync(resolve(stateFile), 'utf8'));
  assert.equal(saved.version, 1);
  assert.equal(saved.base, base, 'After phase must target the same isolated instance.');
  await waitHealth(base);
  const primary = client(base, saved.cookie), api = primary.request;
  const session = await api('/api/session');
  assert.equal(session.authenticated, true, 'A session must persist over container restart.');
  assert.equal(session.provider, 'mock');
  let state = await api('/api/state');
  assert.equal(state.orders.length, 1);
  assert.equal(order(state, saved.orderId).status, 'ready');
  assert.equal(order(state, saved.orderId).number, saved.orderNumber);
  assert.equal(order(state, saved.orderId).fieldValues.photo.media.id, saved.png.id);
  assert.equal(order(state, saved.orderId).fieldValues.document.media.id, saved.pdf.id);
  assert.equal(hash(await api(saved.png.url)), saved.png.hash);
  assert.equal(hash(await api(saved.pdf.url + '?download=1')), saved.pdf.hash);
  const replay = await api('/api/simulate', { method: 'POST', body: saved.photoEvent });
  assert.equal(replay.duplicate, true, 'Photo receipt must survive restart.');
  state = await api('/api/state');
  assert.equal(state.orders.length, 1);
  assert.equal(conversation(state, 'synthetic-order').messages.filter(m => m.media?.id === saved.png.id).length, 1);

  const key = 'synthetic-human-finalization';
  state = await api('/api/orders/' + saved.orderId + '/finalize', { method: 'POST', body: { text: DELIVERY, idempotencyKey: key, simulateFailure: true } });
  assert.equal(order(state, saved.orderId).status, 'ready');
  assert.equal(order(state, saved.orderId).finalization.status, 'failed');
  assert.equal(outgoing(conversation(state, 'synthetic-order'), DELIVERY).length, 0);
  assert.equal(outgoing(conversation(state, 'synthetic-order'), CONTINUATION).length, 0);
  const finalize = () => api('/api/orders/' + saved.orderId + '/finalize', { method: 'POST', body: { text: DELIVERY, idempotencyKey: key } });
  await Promise.all([finalize(), finalize()]);
  await finalize();
  state = await api('/api/state');
  assert.equal(order(state, saved.orderId).status, 'done');
  assert.equal(outgoing(conversation(state, 'synthetic-order'), DELIVERY).length, 1);
  assert.equal(outgoing(conversation(state, 'synthetic-order'), CONTINUATION).length, 1);
  assert.equal(conversation(state, 'synthetic-order').nodeId, 'wait');
  assert.equal(conversation(state, 'synthetic-order').messages.some(m => m.text === 'UNCONFIGURED ROUTE MUST NOT RUN'), false);

  assert.equal(state.scheduledMessages.find(j => j.id === saved.jobId).status, 'pending');
  assert.equal(state.scheduledMessages.find(j => j.id === saved.jobId).dueAt, saved.dueAt);
  assert.equal(outgoing(conversation(state, 'synthetic-delay'), FOLLOWUP).length, 0);
  await api('/api/conversations/' + saved.scheduledId, { method: 'PATCH', body: { paused: false, resumeMode: 'continue' } });
  await waitFor(async () => {
    state = await api('/api/state');
    return state.scheduledMessages.find(j => j.id === saved.jobId).status === 'sent';
  }, { description: 'a single mock follow-up after explicit return to automation' });
  assert.equal(outgoing(conversation(state, 'synthetic-delay'), FOLLOWUP).length, 1);
  await delay(1200);
  state = await api('/api/state');
  assert.equal(outgoing(conversation(state, 'synthetic-delay'), FOLLOWUP).length, 1);

  const temporary = PASSWORD(), permanent = PASSWORD();
  const created = await api('/api/users', { method: 'POST', body: { username: 'synthetic-colleague', name: 'Synthetic colleague', password: temporary }, expected: 201 });
  const secondary = client(base);
  await secondary.request('/api/login', { method: 'POST', body: { username: 'synthetic-colleague', password: temporary } });
  await secondary.request('/api/account/password', { method: 'POST', body: { currentPassword: temporary, newPassword: permanent } });
  await secondary.request('/api/state');
  await api('/api/users/' + created.user.id + '/deactivate', { method: 'POST', body: {} });
  await secondary.request('/api/state', { expected: 401 });
  assert.equal((await api('/api/session')).authenticated, true);
  console.log('Smoke after passed: restart persistence, finalization failure/idempotency/route, takeover, session revocation.');
  return { phase: 'after', mock: true, restartPersistence: true, mediaIntegrity: true, dedupAcrossRestart: true, finalizationFailureKeptOpen: true, configuredRouteOnce: true, takeoverSuppressedDueMessage: true, resumedOnce: true, sessionRevoked: true };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = name => { const at = process.argv.indexOf(name); return at >= 0 ? process.argv[at + 1] : undefined; };
  const phase = arg('--phase');
  assert(['before', 'after'].includes(phase), 'Use --phase before, restart the isolated app, then --phase after.');
  const options = { baseURL: process.env.SMOKE_BASE_URL || 'http://127.0.0.1:3222', stateFile: arg('--state-file') || process.env.SMOKE_STATE_FILE || '.artifacts/compose-smoke.json' };
  try { await (phase === 'before' ? smokeBefore : smokeAfter)(options); }
  catch (error) { console.error('Synthetic smoke failed: ' + error.message); process.exitCode = 1; }
}
