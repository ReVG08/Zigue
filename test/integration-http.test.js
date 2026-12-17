import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { once } from 'node:events';
import { createHmac, createHash } from 'node:crypto';
import { createApp } from '../server.js';
import { makePNG, makePDF } from './helpers.js';

const root = resolve('.artifacts/integration-http-tests'); mkdirSync(root, { recursive: true });
// Protocol fixtures only. No test request leaves providerFetch or this ephemeral HTTP server.
const clock = Date.parse('2026-12-17T12:00:00Z');
const secret = 'synthetic-http-webhook-secret-not-a-live-credential';
const wahaKey = 'synthetic-http-waha-key-not-a-live-credential';
const metaConfig = { token: 'synthetic-http-meta-token', appSecret: 'synthetic-http-app-secret', verifyToken: 'synthetic-http-verification-token',
  appId: '10001', wabaId: '20002', phoneNumberId: '30003', webhookUrl: 'https://zigue.example.test/api/webhooks/meta', graphVersion: 'v27.0' };
const contact = '15550000001';
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
function gateway() {
  const png = makePNG(), pdf = makePDF(), calls = [], sends = [], removals = [];
  let session = null, subscribed = false, metaValid = true, available = true, uncertainMeta = false, qrGate = null;
  const failures = new Set();
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(input), method = init.method || 'GET', path = url.pathname;
    calls.push({ origin: url.origin, path, method });
    assert.equal(init.redirect, 'error'); assert(init.signal instanceof AbortSignal);
    if (url.origin === 'http://waha:3000') {
      assert.equal(init.headers['X-Api-Key'], wahaKey);
      if (path === '/api/sessions/default' && method === 'GET') return session ? json(session) : json({}, 404);
      if (path === '/api/sessions' && method === 'POST') {
        assert.equal(session, null, 'Bootstrap must reuse, not replace, the existing session.');
        const body = JSON.parse(init.body); assert.equal(body.name, 'default'); assert.equal(body.start, false);
        session = { name: 'default', status: 'STOPPED', config: body.config }; return json(session);
      }
      if (path === '/api/sessions/default' && method === 'PUT') { session.config = JSON.parse(init.body).config; return json(session); }
      if (path === '/api/sessions/default/start') { session.status = 'SCAN_QR_CODE'; return json(session); }
      if (path === '/api/default/auth/qr') {
        if (qrGate) { const gate = qrGate; gate.enter(); await gate.wait; qrGate = null; }
        return new Response(png, { headers: { 'content-type': 'image/png' } });
      }
      if (path.startsWith('/api/files/')) {
        if (!available) return json({ error: 'synthetic unavailable media' }, 503);
        const buffer = path.endsWith('.pdf') ? pdf : png, mime = path.endsWith('.pdf') ? 'application/pdf' : 'image/png';
        return new Response(buffer, { headers: { 'content-type': mime, 'content-length': String(buffer.length) } });
      }
      if (path === '/api/sendText') {
        const body = JSON.parse(init.body); sends.push({ provider: 'waha', text: body.text, to: body.chatId });
        if (failures.has(body.text)) return json({ error: 'synthetic rejected message' }, 400);
        return json({ id: 'waha.synthetic.' + sends.length });
      }
      throw new Error('Unexpected synthetic WAHA endpoint ' + method + ' ' + path);
    }
    if (url.origin === 'https://graph.facebook.com') {
      const name = path.replace(/^\/v\d+\.0\//, '');
      if (name === 'debug_token') return json({ data: { app_id: metaConfig.appId, is_valid: metaValid, expires_at: 0, data_access_expires_at: 0,
        scopes: ['whatsapp_business_management', 'whatsapp_business_messaging'] } });
      if (name === '20002/phone_numbers') return json({ data: [{ id: metaConfig.phoneNumberId }] });
      if (name === '30003') return json({ id: metaConfig.phoneNumberId, status: 'CONNECTED', webhook_configuration: { application: metaConfig.webhookUrl } });
      if (name === '20002/subscribed_apps') {
        if (method === 'POST') { assert.equal(JSON.parse(init.body).verify_token, metaConfig.verifyToken); subscribed = true; return json({ success: true }); }
        return json({ data: subscribed ? [{ whatsapp_business_api_data: { id: metaConfig.appId } }] : [] });
      }
      if (name === '10001/subscriptions') return json({ data: [{ object: 'whatsapp_business_account', active: true, callback_url: metaConfig.webhookUrl, fields: [{ name: 'messages', version: 'v27.0' }] }] });
      if (name === '40004' || name === '50005') {
        const buffer = name === '40004' ? png : pdf, mime = name === '40004' ? 'image/png' : 'application/pdf';
        assert.equal(url.searchParams.get('phone_number_id'), metaConfig.phoneNumberId);
        return json({ messaging_product: 'whatsapp', id: name, mime_type: mime, file_size: buffer.length, sha256: createHash('sha256').update(buffer).digest('base64'), url: 'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=' + name });
      }
      if (name === '30003/media') {
        assert(init.body instanceof FormData); assert.equal(init.body.get('messaging_product'), 'whatsapp');
        assert(['image/png', 'application/pdf'].includes(init.body.get('type')));
        return json({ id: '60006' });
      }
      if (name === '20002/message_templates') return json({ data: [{ id: '90009', name: 'synthetic_delivery_notice', language: 'en_US', status: 'APPROVED' }] });
      if (name === '30003/messages') {
        const body = JSON.parse(init.body); sends.push({ provider: 'meta', text: body.text?.body, to: body.to, type: body.type, payload: body[body.type] });
        if (uncertainMeta) throw new Error('Synthetic connection closed after request');
        return json({ messaging_product: 'whatsapp', messages: [{ id: 'wamid.synthetic.accepted.' + sends.length }] });
      }
      throw new Error('Unexpected synthetic Meta endpoint ' + method + ' ' + path);
    }
    if (url.origin === 'https://lookaside.fbsbx.com' && path === '/whatsapp_business/attachments/') {
      assert.equal(init.headers.Authorization, 'Bearer ' + metaConfig.token);
      if (!available) return json({}, 503);
      const document = url.searchParams.get('mid') === '50005';
      return new Response(document ? pdf : png, { headers: { 'content-type': document ? 'application/pdf' : 'image/png' } });
    }
    throw new Error('Outbound destination not mocked: ' + url.origin);
  };
  return { png, pdf, calls, sends, removals, failures, fetchImpl,
    holdQr() {
      let enter, release; const entered = new Promise(resolve => { enter = resolve; }), wait = new Promise(resolve => { release = resolve; });
      qrGate = { enter, wait }; return { entered, release };
    },
    setAvailable(value) { available = value; }, setValid(value) { metaValid = value; }, setUncertainMeta(value) { uncertainMeta = value; },
    hostBridge: { async removeWaha(input) { removals.push(input); return { status: 'removed', managed: true }; }, async ensureWaha() { return { status: 'present', managed: true }; } } };
}
async function fixture() {
  const dataDir = mkdtempSync(join(root, 'run-')), fake = gateway();
  let currentTime = clock;
  const options = { dataDir, provider: 'waha', wahaUrl: 'http://waha:3000', wahaApiKey: wahaKey, webhookSecret: secret,
    wahaManaged: true, providerFetch: fake.fetchImpl, hostBridge: fake.hostBridge, engineClock: () => currentTime };
  let app, base;
  async function start() { app = createApp(options); app.server.listen(0, '127.0.0.1'); await once(app.server, 'listening'); base = 'http://127.0.0.1:' + app.server.address().port; }
  await start();
  const f = { dataDir, fake, get app() { return app; }, advance(ms) { currentTime += ms; },
    async request(path, { method = 'GET', body, cookie, headers = {}, raw } = {}) {
      const response = await fetch(base + path, { method, headers: { ...(body !== undefined || raw !== undefined ? { 'Content-Type': 'application/json', 'X-Zigue': '1' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
      const bytes = Buffer.from(await response.arrayBuffer()); let value; try { value = JSON.parse(bytes.toString()); } catch { value = bytes.toString(); }
      return { status: response.status, headers: response.headers, bytes, value, cookie: response.headers.get('set-cookie')?.split(';')[0] };
    },
    async setup() { const result = await this.request('/api/setup', { method: 'POST', body: { password: 'Synthetic HTTP integration password 2026!', locale: 'en' } }); assert.equal(result.status, 201); return result.cookie; },
    async restart() { await app.close(); await start(); },
    async done() { await app.close(); rmSync(dataDir, { recursive: true, force: true }); } };
  return f;
}
function wahaEvent(id, text, extra = {}) { return { event: 'message', session: 'default', payload: { id, from: contact + '@c.us', fromMe: false, body: text, timestamp: clock / 1000, ...extra } }; }
async function wahaPost(f, event, rawOverride) {
  const raw = JSON.stringify(event), signature = createHmac('sha512', secret).update(raw).digest('hex');
  return f.request('/api/webhooks/waha', { method: 'POST', raw: rawOverride || raw, headers: { 'X-Webhook-Hmac-Algorithm': 'sha512', 'X-Webhook-Hmac': signature } });
}
function metaEnvelope(messages) { return { object: 'whatsapp_business_account', entry: [{ id: metaConfig.wabaId, changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: metaConfig.phoneNumberId }, contacts: [{ wa_id: contact, profile: { name: 'Synthetic Meta contact' } }], messages } }] }] }; }
function metaText(id, text) { return { from: contact, id, timestamp: String(clock / 1000), type: 'text', text: { body: text } }; }
async function metaPost(f, envelope, rawOverride) {
  const raw = JSON.stringify(envelope), signature = 'sha256=' + createHmac('sha256', metaConfig.appSecret).update(raw).digest('hex');
  return f.request('/api/webhooks/meta', { method: 'POST', raw: rawOverride || raw, headers: { 'X-Hub-Signature-256': signature } });
}
async function state(f, cookie) { const r = await f.request('/api/state', { cookie }); assert.equal(r.status, 200); return r.value; }
async function publish(f, cookie, draft, id = 'synthetic-http-flow') {
  assert.equal((await f.request('/api/flows', { method: 'POST', cookie, body: { id, name: 'Synthetic HTTP flow', draft } })).status, 201);
  const published = await f.request('/api/flows/' + id + '/publish', { method: 'POST', cookie, body: {} }); assert.equal(published.status, 200, JSON.stringify(published.value));
  assert.equal((await f.request('/api/settings', { method: 'PATCH', cookie, body: { defaultFlowId: id } })).status, 200);
}
async function readyMeta(f, cookie) {
  assert.equal((await f.request('/api/integrations/meta', { method: 'PUT', cookie, body: metaConfig })).status, 200);
  const challenge = await f.request('/api/webhooks/meta?' + new URLSearchParams({ 'hub.mode': 'subscribe', 'hub.verify_token': metaConfig.verifyToken, 'hub.challenge': '00123' }));
  assert.equal(challenge.status, 200); assert.equal(challenge.value, '00123');
  const subscribed = await f.request('/api/integrations/meta/subscribe', { method: 'POST', cookie, body: { confirm: true } }); assert.equal(subscribed.status, 200, JSON.stringify(subscribed.value));
  const validated = await f.request('/api/integrations/meta/validate', { method: 'POST', cookie, body: {} }); assert.equal(validated.value.meta.validation.ready, true);
  return validated.value.meta.confirmationRevision;
}

 test('HTTP WAHA QR requires authentication, no-store and idempotent session bootstrap without leaking session secrets', async () => {
  const f = await fixture(); try {
    for (const path of ['/api/integrations', '/api/integrations/waha/qr', '/api/integrations/waha/session']) { const denied = await f.request(path); assert.equal(denied.status, 401); assert.equal(denied.headers.get('cache-control'), 'no-store'); }
    assert.equal(f.fake.calls.length, 0);
    const cookie = await f.setup();
    for (let i = 0; i < 2; i++) { const boot = await f.request('/api/integrations/waha/bootstrap', { method: 'POST', cookie, body: {} }); assert.equal(boot.status, 200); assert.equal(boot.value.status, 'SCAN_QR_CODE'); assert(!JSON.stringify(boot.value).includes(secret)); }
    assert.equal(f.fake.calls.filter(c => c.path === '/api/sessions' && c.method === 'POST').length, 1);
    assert.equal(f.fake.calls.filter(c => c.path.endsWith('/start')).length, 1);
    const qr = await f.request('/api/integrations/waha/qr', { cookie }); assert.equal(qr.status, 200); assert.equal(qr.headers.get('cache-control'), 'no-store'); assert.equal(qr.value.dataUrl, 'data:image/png;base64,' + f.fake.png.toString('base64'));
    const status = await f.request('/api/integrations', { cookie }); for (const value of [secret, wahaKey]) assert(!JSON.stringify(status.value).includes(value));
    assert.equal((await f.request('/api/integrations/waha/bootstrap', { method: 'POST', cookie, body: {}, headers: { Origin: 'https://untrusted.example.test' } })).status, 403);
  } finally { await f.done(); }
});

test('HTTP WAHA raw HMAC, missing photo caption, retry and photo/PDF dedup persist through server restart', async () => {
  const f = await fixture(); try {
    const cookie = await f.setup();
    await publish(f, cookie, { start: 'order', nodes: [
      { id: 'order', type: 'order', label: 'Synthetic grouped collection', steps: [{ id: 'photo', label: 'Photo label', prompt: 'Synthetic photo?', responseType: 'image' }, { id: 'pdf', label: 'PDF label', prompt: 'Synthetic PDF?', responseType: 'document' }], next: 'end' },
      { id: 'end', type: 'end', label: 'Ready', prompt: 'Synthetic collection ready' }
    ] });
    const hello = wahaEvent('first', 'hello'); assert.equal((await wahaPost(f, hello, JSON.stringify(hello, null, 1))).status, 401);
    assert.equal((await wahaPost(f, hello)).status, 200);
    assert.equal((await wahaPost(f, wahaEvent('wrong', 'yes is not a photo'))).status, 200);
    let snapshot = await state(f, cookie); assert.equal(snapshot.orders.length, 1); assert.equal(snapshot.orders[0].fields[0].filled, false);
    f.fake.setAvailable(false);
    const photo = wahaEvent('photo', 'Caption must remain separate', { hasMedia: true, media: { url: 'http://waha:3000/api/files/photo.png', mimetype: 'image/png', filename: 'synthetic-photo.png' } });
    assert.equal((await wahaPost(f, photo)).status, 200);
    snapshot = await state(f, cookie); const orderId = snapshot.orders[0].id, orderNumber = snapshot.orders[0].number;
    assert.equal(snapshot.orders[0].fields[0].filled, false); assert.notEqual(snapshot.orders[0].status, 'ready');
    assert.equal(snapshot.conversations[0].messages.filter(m => m.text === 'Caption must remain separate').length, 1);
    const pending = (await f.request('/api/integrations', { cookie })).value.pendingMedia; assert.equal(pending.length, 1);
    await f.restart(); f.fake.setAvailable(true);
    const retried = await f.request('/api/integrations/media/retry', { method: 'POST', cookie, body: { id: pending[0].id } }); assert.equal(retried.status, 200);
    snapshot = await state(f, cookie); assert.equal(snapshot.orders[0].id, orderId); assert.equal(snapshot.orders[0].number, orderNumber); assert.equal(snapshot.orders[0].fields[0].filled, true); assert.equal(snapshot.orders[0].fields[1].filled, false);
    assert.equal(snapshot.conversations[0].messages.filter(m => m.media?.mime === 'image/png').length, 1);
    assert.equal((await wahaPost(f, photo)).value.duplicate, true);
    const document = wahaEvent('pdf', 'Original PDF caption', { hasMedia: true, media: { url: 'http://waha:3000/api/files/original.pdf', mimetype: 'application/pdf', filename: 'synthetic-original.pdf' } });
    const concurrent = await Promise.all([wahaPost(f, document), wahaPost(f, document)]); assert(concurrent.every(x => x.status === 200)); assert.equal(concurrent.filter(x => x.value.duplicate).length, 1);
    snapshot = await state(f, cookie); assert.equal(snapshot.orders.length, 1); assert.equal(snapshot.orders[0].status, 'ready'); assert.equal(snapshot.orders[0].fields[1].media.mime, 'application/pdf');
    const original = await f.request(snapshot.orders[0].fields[1].media.url + '?download=1', { cookie }); assert.deepEqual(original.bytes, f.fake.pdf); assert.match(original.headers.get('content-disposition'), /^attachment/);
    await f.restart(); assert.equal((await wahaPost(f, photo)).value.duplicate, true); assert.equal((await wahaPost(f, document)).value.duplicate, true);
    assert.equal(readdirSync(join(f.dataDir, 'media')).length, 2); assert.equal((await state(f, cookie)).orders.length, 1);
    assert.equal((await f.request('/api/integrations/media/retry', { method: 'POST', cookie, body: { id: pending[0].id } })).status, 409);
  } finally { await f.done(); }
});

test('HTTP Meta validation failure preserves WAHA; confirmed cutover handles every signed message and dedup after restart without replay', async () => {
  const f = await fixture(); try {
    const cookie = await f.setup();
    await publish(f, cookie, { start: 'ask', nodes: [{ id: 'ask', type: 'ask', label: 'Synthetic ask', prompt: 'Synthetic input?', next: 'end' }, { id: 'end', type: 'end', label: 'Done', prompt: 'Synthetic done' }] });
    await wahaPost(f, wahaEvent('old-1', 'hello')); const before = await state(f, cookie), sendsBefore = f.fake.sends.length;
    assert.equal((await f.request('/api/integrations/meta', { method: 'PUT', cookie, body: metaConfig })).status, 200);
    f.fake.setValid(false);
    let validation = await f.request('/api/integrations/meta/validate', { method: 'POST', cookie, body: {} }); assert.equal(validation.value.activeProvider, 'waha'); assert.equal(validation.value.meta.validation.ready, false); assert.equal(f.fake.removals.length, 0);
    assert.equal((await f.request('/api/integrations/meta/activate', { method: 'POST', cookie, body: { confirm: true, confirmationRevision: 'unvalidated' } })).status, 409);
    assert.equal((await f.request('/api/webhooks/meta?hub.mode=subscribe&hub.verify_token=incorrect&hub.challenge=123')).status, 403);
    f.fake.setValid(true); const revision = await readyMeta(f, cookie);
    assert.equal((await f.request('/api/integrations/meta/activate', { method: 'POST', cookie, body: { confirmationRevision: revision } })).status, 409);
    const activations = await Promise.all([1, 2].map(() => f.request('/api/integrations/meta/activate', { method: 'POST', cookie, body: { confirm: true, confirmationRevision: revision } })));
    assert(activations.every(x => x.status === 200)); assert.equal(activations[0].value.epoch, 2); assert.equal(f.fake.removals.length, 1);
    assert.equal(f.fake.sends.length, sendsBefore, 'Cutover must not replay old WAHA output through either transport.');
    const old = await wahaPost(f, wahaEvent('old-2', 'must be ignored')); assert.equal(old.value.ignored, true); assert.equal((await state(f, cookie)).conversations.length, before.conversations.length);
    const bundle = metaEnvelope([
      { ...metaText('wamid.http.reaction', ''), type: 'reaction', reaction: { message_id: 'wamid.earlier', emoji: '👍' } },
      metaText('wamid.http.1', 'hello'),
      { ...metaText('wamid.http.location', ''), type: 'location', location: { latitude: 0, longitude: 0 } },
      metaText('wamid.http.2', 'Answer {{custom.literal}}')
    ]);
    assert.equal((await metaPost(f, bundle, JSON.stringify(bundle, null, 1))).status, 401);
    const accepted = await metaPost(f, bundle); assert.equal(accepted.status, 200, JSON.stringify(accepted.value));
    let snapshot = await state(f, cookie); const conversation = snapshot.conversations.find(c => c.provider === 'meta'); assert(conversation);
    assert.deepEqual(conversation.messages.filter(m => m.direction === 'in').map(m => m.text), ['hello', 'Answer {{custom.literal}}']);
    assert.equal(f.fake.sends.filter(s => s.provider === 'meta').length, 2);
    const count = f.fake.sends.length; await f.restart(); assert.equal((await metaPost(f, bundle)).value.duplicate, true); assert.equal(f.fake.sends.length, count);
    snapshot = await state(f, cookie); assert.equal(snapshot.conversations.find(c => c.provider === 'meta').messages.filter(m => m.direction === 'in').length, 2);
    const status = await f.request('/api/integrations', { cookie }); assert.equal(status.value.activeProvider, 'meta'); for (const secret of [metaConfig.token, metaConfig.appSecret, metaConfig.verifyToken]) assert(!JSON.stringify(status.value).includes(secret));
  } finally { await f.done(); }
});

test('HTTP confirmed finalization failure leaves order open; explicit retry and duplicate click send once and follow only its configured edge', async () => {
  const f = await fixture(); try {
    const cookie = await f.setup();
    await publish(f, cookie, { start: 'order', nodes: [
      { id: 'order', type: 'order', label: 'Single synthetic record', steps: [{ id: 'info', label: 'Free label', prompt: 'Synthetic information?', responseType: 'message' }], next: 'ready', afterFinish: 'after' },
      { id: 'ready', type: 'end', label: 'Ready', prompt: 'COLLECTION READY' },
      { id: 'after', type: 'end', label: 'Explicit continuation', prompt: 'AFTER FINALIZATION ONLY' }
    ] });
    await wahaPost(f, wahaEvent('start-order', 'hello')); await wahaPost(f, wahaEvent('answer-order', 'Synthetic human content'));
    let snapshot = await state(f, cookie); const order = snapshot.orders[0]; assert.equal(order.status, 'ready');
    const delivery = 'Synthetic operator delivery'; f.fake.failures.add(delivery); const body = { text: delivery, idempotencyKey: 'synthetic-finalize-key' };
    const rejected = await f.request('/api/orders/' + order.id + '/finalize', { method: 'POST', cookie, body }); assert.equal(rejected.status, 200); assert.equal(rejected.value.orders[0].status, 'ready'); assert.equal(rejected.value.orders[0].finalization.status, 'failed');
    assert.equal(f.fake.sends.filter(s => s.text === 'AFTER FINALIZATION ONLY').length, 0);
    f.fake.failures.delete(delivery);
    const completed = await Promise.all([1, 2].map(() => f.request('/api/orders/' + order.id + '/finalize', { method: 'POST', cookie, body })));
    assert(completed.every(x => x.status === 200)); snapshot = await state(f, cookie); assert.equal(snapshot.orders[0].status, 'done');
    assert.equal(f.fake.sends.filter(s => s.text === delivery).length, 2, 'One rejected attempt and one accepted attempt; double click does not send again.');
    assert.equal(f.fake.sends.filter(s => s.text === 'AFTER FINALIZATION ONLY').length, 1);
    assert.equal(snapshot.conversations[0].messages.filter(m => m.direction === 'out' && m.text === delivery).length, 1);
    assert.equal(snapshot.conversations[0].messages.filter(m => m.direction === 'out' && m.text === 'AFTER FINALIZATION ONLY').length, 1);
  } finally { await f.done(); }
});

test('HTTP ambiguous Meta send is held through restart and cannot be retried as a failed dispatch', async () => {
  const f = await fixture(); try {
    const cookie = await f.setup(); await publish(f, cookie, { start: 'ask', nodes: [{ id: 'ask', type: 'ask', label: 'Synthetic ask', prompt: 'ONE UNCERTAIN SEND', next: 'end' }, { id: 'end', type: 'end', label: 'End' }] });
    const revision = await readyMeta(f, cookie); assert.equal((await f.request('/api/integrations/meta/activate', { method: 'POST', cookie, body: { confirm: true, confirmationRevision: revision } })).status, 200);
    f.fake.setUncertainMeta(true); const inbound = metaEnvelope([metaText('wamid.http.uncertain', 'hello')]); assert.equal((await metaPost(f, inbound)).status, 200);
    let status = (await f.request('/api/integrations', { cookie })).value; const uncertain = status.dispatches.find(d => d.status === 'uncertain'); assert(uncertain, 'A request without a known provider acknowledgement must remain uncertain.');
    assert.equal(f.fake.sends.filter(s => s.text === 'ONE UNCERTAIN SEND').length, 1);
    f.fake.setUncertainMeta(false); await f.restart(); await state(f, cookie); status = (await f.request('/api/integrations', { cookie })).value;
    assert.equal(status.dispatches.find(d => d.id === uncertain.id).status, 'uncertain');
    assert.equal((await f.request('/api/integrations/dispatches/retry', { method: 'POST', cookie, body: { id: uncertain.id, confirm: true } })).status, 400);
    assert.equal((await metaPost(f, inbound)).value.duplicate, true); assert.equal(f.fake.sends.filter(s => s.text === 'ONE UNCERTAIN SEND').length, 1);
  } finally { await f.done(); }
});


test('HTTP Meta authenticated photo/PDF download fills labeled order fields and preserves caption without a text-field spill', async () => {
  const f = await fixture(); try {
    const cookie = await f.setup();
    await publish(f, cookie, { start: 'order', nodes: [
      { id: 'order', type: 'order', label: 'Synthetic Meta order', steps: [
        { id: 'description', label: 'Custom description', prompt: 'Synthetic description?', responseType: 'message' },
        { id: 'photo', label: 'Custom photo', prompt: 'Synthetic photo?', responseType: 'image' },
        { id: 'document', label: 'Custom PDF', prompt: 'Synthetic PDF?', responseType: 'document' }
      ], next: 'ready' }, { id: 'ready', type: 'end', label: 'Ready', prompt: 'METADATA COLLECTION COMPLETE' }
    ] });
    const revision = await readyMeta(f, cookie);
    assert.equal((await f.request('/api/integrations/meta/activate', { method: 'POST', cookie, body: { confirm: true, confirmationRevision: revision } })).status, 200);
    const image = { from: contact, id: 'wamid.http.photo', timestamp: String(clock / 1000), type: 'image', image: { id: '40004', mime_type: 'image/png', caption: 'Photo caption stays in conversation' } };
    const document = { from: contact, id: 'wamid.http.document', timestamp: String(clock / 1000), type: 'document', document: { id: '50005', mime_type: 'application/pdf', filename: 'synthetic-meta-original.pdf', caption: 'PDF caption stays in conversation' } };
    const batch = metaEnvelope([metaText('wamid.http.start', 'hello'), metaText('wamid.http.description', 'Description only'), image, document]);
    assert.equal((await metaPost(f, batch)).status, 200);
    const snapshot = await state(f, cookie), order = snapshot.orders[0];
    assert.equal(snapshot.orders.length, 1); assert.equal(order.status, 'ready');
    assert.deepEqual(order.fields.map(field => field.label), ['Custom description', 'Custom photo', 'Custom PDF']);
    assert.equal(order.fields[0].value, 'Description only'); assert.equal(order.fields[1].media.mime, 'image/png'); assert.equal(order.fields[2].media.mime, 'application/pdf');
    const original = await f.request(order.fields[2].media.url + '?download=1', { cookie }); assert.deepEqual(original.bytes, f.fake.pdf);
    assert.equal((await f.request(order.fields[2].media.url + '?download=1')).status, 401);
    assert.equal(snapshot.conversations[0].messages.filter(m => m.direction === 'in' && m.text === image.image.caption && m.media?.mime === 'image/png').length, 1);
    const sendCount = f.fake.sends.length; await f.restart(); assert.equal((await metaPost(f, batch)).value.duplicate, true);
    assert.equal(f.fake.sends.length, sendCount); assert.equal(readdirSync(join(f.dataDir, 'media')).length, 2); assert.equal((await state(f, cookie)).orders.length, 1);
  } finally { await f.done(); }
});


test('HTTP Meta closed customer-service window rejects manual free text without WAHA fallback or automatic template', async () => {
  const f = await fixture(); try {
    const cookie = await f.setup();
    await publish(f, cookie, { start: 'ask', nodes: [{ id: 'ask', type: 'ask', label: 'Synthetic wait', prompt: 'Synthetic question', next: 'end' }, { id: 'end', type: 'end', label: 'End' }] });
    const revision = await readyMeta(f, cookie);
    assert.equal((await f.request('/api/integrations/meta/activate', { method: 'POST', cookie, body: { confirm: true, confirmationRevision: revision } })).status, 200);
    assert.equal((await metaPost(f, metaEnvelope([metaText('wamid.http.window', 'hello')]))).status, 200);
    const conversation = (await state(f, cookie)).conversations.find(c => c.provider === 'meta');
    assert.equal((await f.request('/api/conversations/' + conversation.id, { method: 'PATCH', cookie, body: { paused: true } })).status, 200);
    const sentBefore = f.fake.sends.length; f.advance(25 * 3600000);
    const rejected = await f.request('/api/conversations/' + conversation.id + '/messages', { method: 'POST', cookie, body: { text: 'Do not silently send outside the window', idempotencyKey: 'synthetic-closed-window' } });
    assert.equal(rejected.status, 400); assert.equal(f.fake.sends.length, sentBefore);
    const status = (await f.request('/api/integrations', { cookie })).value;
    assert.equal(status.activeProvider, 'meta');
    assert(status.dispatches.some(job => job.kind === 'direct' && job.status === 'failed' && job.error === 'service_window_closed'));
    assert.equal(f.fake.calls.filter(call => call.path.includes('/message_templates')).length, 0);
    assert.equal((await state(f, cookie)).conversations.find(c => c.id === conversation.id).messages.some(message => message.text === 'Do not silently send outside the window'), false);
  } finally { await f.done(); }
});


test('HTTP delayed signed Meta inbound does not reopen the 24-hour window at arrival time', async () => {
  const f = await fixture(); try {
    const cookie = await f.setup();
    await publish(f, cookie, { start: 'ask', nodes: [{ id: 'ask', type: 'ask', label: 'Synthetic wait', prompt: 'DO NOT SEND TO OLD INBOUND', next: 'end' }, { id: 'end', type: 'end', label: 'End' }] });
    const revision = await readyMeta(f, cookie);
    assert.equal((await f.request('/api/integrations/meta/activate', { method: 'POST', cookie, body: { confirm: true, confirmationRevision: revision } })).status, 200);
    const old = { ...metaText('wamid.http.delayed25h', 'old message'), timestamp: String((clock - 25 * 3600000) / 1000) };
    assert.equal((await metaPost(f, metaEnvelope([old]))).status, 200);
    assert.equal(f.fake.sends.length, 0, 'A webhook arriving now must preserve its older provider timestamp.');
    const status = (await f.request('/api/integrations', { cookie })).value;
    assert(status.dispatches.some(job => job.status === 'failed' && job.error === 'service_window_closed'));
    const conversation = (await state(f, cookie)).conversations[0];
    assert.equal(conversation.messages.find(message => message.direction === 'in').sourceTimestamp, new Date(clock - 25 * 3600000).toISOString());
  } finally { await f.done(); }
});

test('HTTP manual Meta photo/PDF sends use authenticated uploads and stable keys without duplicate network sends', async () => {
  const f = await fixture(); try {
    const cookie = await f.setup();
    await publish(f, cookie, { start: 'ask', nodes: [{ id: 'ask', type: 'ask', label: 'Synthetic wait', prompt: 'Synthetic question', next: 'end' }, { id: 'end', type: 'end', label: 'End' }] });
    const revision = await readyMeta(f, cookie);
    assert.equal((await f.request('/api/integrations/meta/activate', { method: 'POST', cookie, body: { confirm: true, confirmationRevision: revision } })).status, 200);
    assert.equal((await metaPost(f, metaEnvelope([metaText('wamid.http.manualmedia', 'hello')]))).status, 200);
    const conversation = (await state(f, cookie)).conversations[0];
    assert.equal((await f.request('/api/conversations/' + conversation.id, { method: 'PATCH', cookie, body: { paused: true } })).status, 200);
    for (const [mime, name, buffer, type] of [['image/png', 'synthetic-outbound.png', f.fake.png, 'image'], ['application/pdf', 'synthetic-outbound.pdf', f.fake.pdf, 'document']]) {
      const uploaded = await f.request('/api/uploads', { method: 'POST', cookie, body: { name, mime, data: buffer.toString('base64') } }); assert.equal(uploaded.status, 201);
      const before = f.fake.sends.length, beforeUploads = f.fake.calls.filter(call => call.path.endsWith('/media')).length;
      const body = { text: 'Synthetic manual caption for ' + name, media: { id: uploaded.value.id }, idempotencyKey: 'synthetic-' + type + '-send' };
      const replies = await Promise.all([1, 2].map(() => f.request('/api/conversations/' + conversation.id + '/messages', { method: 'POST', cookie, body })));
      assert(replies.every(reply => reply.status === 200)); assert.equal(f.fake.sends.length, before + 1);
      assert.equal(f.fake.calls.filter(call => call.path.endsWith('/media')).length, beforeUploads + 1);
      const sent = f.fake.sends.at(-1); assert.equal(sent.type, type); assert.equal(sent.payload.caption, body.text); assert.equal(sent.payload.id, '60006');
      if (type === 'document') assert.equal(sent.payload.filename, name);
      const saved = (await state(f, cookie)).conversations.find(c => c.id === conversation.id);
      assert.equal(saved.messages.filter(message => message.direction === 'out' && message.media?.id === uploaded.value.id && message.text === body.text).length, 1);
    }
  } finally { await f.done(); }
});

test('HTTP approved Meta template outside customer window requires explicit opt-in and sends once on duplicate click', async () => {
  const f = await fixture(); try {
    const cookie = await f.setup();
    await publish(f, cookie, { start: 'ask', nodes: [{ id: 'ask', type: 'ask', label: 'Synthetic wait', prompt: 'Synthetic question', next: 'end' }, { id: 'end', type: 'end', label: 'End' }] });
    const revision = await readyMeta(f, cookie);
    assert.equal((await f.request('/api/integrations/meta/activate', { method: 'POST', cookie, body: { confirm: true, confirmationRevision: revision } })).status, 200);
    await metaPost(f, metaEnvelope([metaText('wamid.http.template', 'hello')]));
    const conversation = (await state(f, cookie)).conversations[0];
    await f.request('/api/conversations/' + conversation.id, { method: 'PATCH', cookie, body: { paused: true } }); f.advance(25 * 3600000);
    const before = f.fake.sends.length, body = { name: 'synthetic_delivery_notice', language: 'en_US', bodyParameters: ['Synthetic order #1'], idempotencyKey: 'synthetic-template-send' };
    assert.equal((await f.request('/api/conversations/' + conversation.id + '/template', { method: 'POST', cookie, body })).status, 400);
    assert.equal(f.fake.sends.length, before);
    const confirmed = { ...body, contactOptIn: true };
    const replies = await Promise.all([1, 2].map(() => f.request('/api/conversations/' + conversation.id + '/template', { method: 'POST', cookie, body: confirmed })));
    assert(replies.every(reply => reply.status === 200)); assert.equal(f.fake.sends.length, before + 1);
    const sent = f.fake.sends.at(-1); assert.equal(sent.type, 'template'); assert.equal(sent.payload.name, body.name); assert.equal(sent.payload.language.code, body.language);
    assert.equal(sent.payload.components[0].parameters[0].text, body.bodyParameters[0]);
    assert.equal(f.fake.calls.filter(call => call.path.endsWith('/message_templates')).length, 1);
    const saved = (await state(f, cookie)).conversations.find(c => c.id === conversation.id);
    assert.equal(saved.messages.filter(message => message.direction === 'out' && message.text === 'synthetic_delivery_notice (en_US)\nSynthetic order #1').length, 1);
  } finally { await f.done(); }
});


test('HTTP QR is withheld when its authenticated user is revoked while the upstream QR response is held', async () => {
  const f = await fixture(); let gate;
  try {
    const adminCookie = await f.setup();
    const temporaryPassword = 'Synthetic temporary QR password 2026!', finalPassword = 'Synthetic replacement QR password 2026!';
    const created = await f.request('/api/users', { method: 'POST', cookie: adminCookie, body: { username: 'synthetic-qr-user', name: 'Synthetic QR operator', password: temporaryPassword } });
    assert.equal(created.status, 201); const target = created.value.user;
    const loggedIn = await f.request('/api/login', { method: 'POST', body: { username: 'synthetic-qr-user', password: temporaryPassword } }); assert.equal(loggedIn.status, 200);
    const changed = await f.request('/api/account/password', { method: 'POST', cookie: loggedIn.cookie, body: { currentPassword: temporaryPassword, newPassword: finalPassword } }); assert.equal(changed.status, 200);
    const secondaryCookie = changed.cookie; assert.equal((await f.request('/api/state', { cookie: secondaryCookie })).status, 200);
    gate = f.fake.holdQr();
    const delayedQr = f.request('/api/integrations/waha/qr', { cookie: secondaryCookie });
    await gate.entered;
    const revoked = await f.request('/api/users/' + target.id + '/deactivate', { method: 'POST', cookie: adminCookie, body: {} }); assert.equal(revoked.status, 200);
    assert.equal((await f.request('/api/state', { cookie: secondaryCookie })).status, 401);
    gate.release(); const result = await delayedQr;
    assert.equal(result.status, 401); assert.equal(result.headers.get('cache-control'), 'no-store');
    assert.equal(Object.hasOwn(result.value, 'dataUrl'), false); assert(!result.bytes.toString().includes(f.fake.png.toString('base64')));
    assert.equal((await f.request('/api/users', { cookie: adminCookie })).value.users.filter(user => user.active).length, 1);
  } finally { gate?.release(); await f.done(); }
});
