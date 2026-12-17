import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { createMetaProvider, META_GRAPH_VERSION } from '../src/meta-provider.js';
import { MAX_MEDIA } from '../src/media.js';
import { makePNG, makePDF } from './helpers.js';

const clock = Date.parse('2026-12-18T02:55:00.000Z');
// All identities/tokens/numbers below are synthetic protocol fixtures, never live credentials.
const config = { token: 'synthetic-meta-access-token', appId: '10001', appSecret: 'synthetic-app-secret',
  wabaId: '20002', phoneNumberId: '30003', verifyToken: 'synthetic-verification-token',
  webhookUrl: 'https://zigue.example.test/api/webhooks/meta', now: () => clock };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const validDebug = () => ({ data: { app_id: config.appId, is_valid: true, expires_at: 0, data_access_expires_at: 0,
  scopes: ['whatsapp_business_management', 'whatsapp_business_messaging'],
  granular_scopes: [{ scope: 'whatsapp_business_management', target_ids: [config.wabaId] }, { scope: 'whatsapp_business_messaging' }] } });
const validPhone = () => ({ id: config.phoneNumberId, status: 'CONNECTED', verified_name: 'Synthetic business',
  display_phone_number: '+1 555 000 0000', webhook_configuration: { application: config.webhookUrl } });
const validSubscriptions = () => ({ data: [{ object: 'whatsapp_business_account', active: true, callback_url: config.webhookUrl,
  fields: [{ name: 'messages', version: META_GRAPH_VERSION }] }] });
function client(overrides = {}) {
  const calls = []; const routes = {
    debug_token: () => json(validDebug()),
    '20002/phone_numbers': () => json({ data: [{ id: config.phoneNumberId }] }),
    '30003': () => json(validPhone()),
    '20002/subscribed_apps': () => json({ data: [{ whatsapp_business_api_data: { id: config.appId } }] }),
    '10001/subscriptions': () => json(validSubscriptions()), ...overrides
  };
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(input); const path = url.pathname.replace(/^\/v\d+\.0\//, '');
    calls.push({ url, path, init });
    assert.equal(url.origin, 'https://graph.facebook.com'); assert.equal(init.redirect, 'error');
    assert(init.signal instanceof AbortSignal);
    if (!routes[path]) throw new Error('Unexpected synthetic URL');
    return routes[path]({ url, init, calls });
  };
  return { provider: createMetaProvider({ ...config, fetchImpl }), calls, fetchImpl };
}
function envelope(messages, { phoneId = config.phoneNumberId, wabaId = config.wabaId } = {}) {
  return { object: 'whatsapp_business_account', entry: [{ id: wabaId, changes: [{ field: 'messages', value: {
    messaging_product: 'whatsapp', metadata: { phone_number_id: phoneId, display_phone_number: '15550000000' },
    contacts: [{ profile: { name: 'Synthetic contact' }, wa_id: '15550000001' }], messages
  } }] }] };
}
const textMessage = () => ({ from: '15550000001', id: 'wamid.synthetic.1', timestamp: String(clock / 1000), type: 'text', text: { body: 'Hello {{custom.value}}' } });

test('Meta validates exact app/token/scopes, phone ownership+CONNECTED and active HTTPS messages subscriptions with GET only', async () => {
  const { provider, calls } = client(); const value = await provider.validateConfiguration();
  assert.deepEqual(value, { ready: true, identityVerified: true, scopesVerified: true, subscribed: true,
    webhookVerified: true, phoneReady: true, phoneNumberId: config.phoneNumberId, appId: config.appId,
    wabaId: config.wabaId, graphVersion: 'v27.0', issues: [] });
  assert(calls.every(c => c.init.method === 'GET'));
  assert.equal(calls[0].url.searchParams.get('input_token'), config.token);
  assert.equal(calls[0].url.searchParams.get('appsecret_proof'), createHmac('sha256', config.appSecret).update(config.appId + '|' + config.appSecret).digest('hex'));
  assert.equal(calls[0].init.headers.Authorization, 'Bearer ' + config.appId + '|' + config.appSecret);
  assert.equal(calls.at(-1).init.headers.Authorization, 'Bearer ' + config.appId + '|' + config.appSecret);
  assert(!JSON.stringify(value).includes(config.token)); assert(!JSON.stringify(value).includes(config.appSecret));
});

test('Meta readiness rejects invalid/expired/wrong-app token, missing or wrong-target scopes without sending/registering/subscribing', async () => {
  const cases = [
    { patch: { is_valid: false }, issue: 'META_TOKEN_IDENTITY_INVALID' },
    { patch: { app_id: '99999' }, issue: 'META_TOKEN_IDENTITY_INVALID' },
    { patch: { expires_at: clock / 1000 - 1 }, issue: 'META_TOKEN_IDENTITY_INVALID' },
    { patch: { data_access_expires_at: clock / 1000 - 1 }, issue: 'META_TOKEN_IDENTITY_INVALID' },
    { patch: { scopes: ['whatsapp_business_management'] }, issue: 'META_SCOPES_MISSING' },
    { patch: { granular_scopes: [{ scope: 'whatsapp_business_messaging', target_ids: ['77777'] }] }, issue: 'META_SCOPES_MISSING' }
  ];
  for (const { patch, issue } of cases) {
    const { provider, calls } = client({ debug_token: () => { const value = validDebug(); Object.assign(value.data, patch); return json(value); } });
    const state = await provider.validateConfiguration(); assert.equal(state.ready, false); assert(state.issues.includes(issue));
    assert.equal(calls.length, 1); assert.equal(calls[0].init.method, 'GET');
  }
});

test('Meta reports unready phone, WABA identity mismatch, absent app, webhook override precedence and inactive messages field honestly', async () => {
  for (const [overrides, issue] of [
    [{ '30003': () => json({ ...validPhone(), status: 'PENDING' }) }, 'META_PHONE_NOT_CONNECTED'],
    [{ '20002/phone_numbers': () => json({ data: [{ id: '44444' }] }) }, 'META_PHONE_WABA_MISMATCH'],
    [{ '20002/subscribed_apps': () => json({ data: [{ whatsapp_business_api_data: { id: '77777' } }] }) }, 'META_WABA_NOT_SUBSCRIBED'],
    [{ '30003': () => json({ ...validPhone(), webhook_configuration: { phone_number: 'https://other.example.test/webhook', application: config.webhookUrl } }) }, 'META_WEBHOOK_NOT_CONFIGURED'],
    [{ '10001/subscriptions': () => json({ data: [{ object: 'whatsapp_business_account', active: false, callback_url: config.webhookUrl, fields: ['messages'] }] }) }, 'META_WEBHOOK_NOT_CONFIGURED'],
    [{ '10001/subscriptions': () => json({ data: [{ object: 'whatsapp_business_account', active: true, callback_url: config.webhookUrl, fields: ['calls'] }] }) }, 'META_WEBHOOK_NOT_CONFIGURED']
  ]) {
    const { provider, calls } = client(overrides); const value = await provider.validateConfiguration();
    assert.equal(value.ready, false); assert(value.issues.includes(issue)); assert(calls.every(c => c.init.method === 'GET'));
  }
  const { provider } = client({ '30003': () => json({ ...validPhone(), webhook_configuration: { phone_number: config.webhookUrl, application: 'https://other.example.test/webhook' } }) });
  assert.equal((await provider.validateConfiguration()).ready, true);
});

test('Meta refuses invalid configuration or non-HTTPS callback locally, follows only original endpoint pagination cursors, sanitizes Graph errors', async () => {
  let calls = 0;
  for (const patch of [{ token: '' }, { phoneNumberId: '../secret' }, { graphVersion: 'v27.0/evil' }, { appSecret: 'bad\nheader' }]) {
    const provider = createMetaProvider({ ...config, ...patch, fetchImpl: async () => { calls++; } });
    assert.equal((await provider.validateConfiguration()).ready, false);
  }
  const { provider } = client();
  for (const url of ['http://zigue.example.test/api/webhooks/meta', 'https://localhost/webhook', 'https://host.example/webhook?token=secret', 'https://127.0.0.1/webhook'])
    assert((await provider.validateConfiguration({ webhookUrl: url })).issues.includes('META_WEBHOOK_HTTPS_REQUIRED'));
  assert.equal(calls, 0);
  const paged = client({ '20002/phone_numbers': ({ url }) => url.searchParams.has('after') ? json({ data: [{ id: config.phoneNumberId }] }) :
    json({ data: [], paging: { next: 'https://evil.example/steal?access_token=secret', cursors: { after: 'synthetic-cursor' } } }) });
  assert.equal((await paged.provider.validateConfiguration()).ready, true);
  assert(paged.calls.filter(c => c.path === '20002/phone_numbers').every(c => c.url.origin === 'https://graph.facebook.com'));
  const failed = client({ debug_token: () => json({ error: { message: config.token + ' ' + config.appSecret, code: 190 } }, 400) });
  const value = await failed.provider.validateConfiguration(); assert.deepEqual(value.issues, ['META_REQUEST_FAILED']);
  assert(!JSON.stringify(value).includes(config.token)); assert(!JSON.stringify(value).includes(config.appSecret));
});

test('Meta webhook challenge uses exact token/mode and raw SHA256 signature rejects reserialized or tampered body', () => {
  const { provider } = client(); const params = new URLSearchParams({ 'hub.mode': 'subscribe', 'hub.verify_token': config.verifyToken, 'hub.challenge': '0012345' });
  assert.equal(provider.verifyChallenge(params), '0012345');
  params.set('hub.verify_token', 'other'); assert.equal(provider.verifyChallenge(params), null);
  params.set('hub.verify_token', config.verifyToken); params.append('hub.challenge', '9'); assert.equal(provider.verifyChallenge(params), null);
  const raw = Buffer.from('{"accent":"á", "entry": []}');
  const signature = 'sha256=' + createHmac('sha256', config.appSecret).update(raw).digest('hex');
  assert.equal(provider.verifyWebhook(raw, { 'x-hub-signature-256': signature }), true);
  assert.equal(provider.verifyWebhook(raw, new Headers({ 'X-Hub-Signature-256': signature })), true);
  assert.equal(provider.verifyWebhook(Buffer.from(JSON.stringify(JSON.parse(raw))), { 'x-hub-signature-256': signature }), false);
  for (const invalid of [undefined, 'sha1=abc', 'sha256=abc', 'sha256=' + '0'.repeat(64)]) assert.equal(provider.verifyWebhook(raw, { 'x-hub-signature-256': invalid }), false);
});

test('Meta normalizes every message from matching WABA+PhoneID, retains media captions separately, excludes delivery statuses and unsupported media', () => {
  const { provider } = client(); const image = { ...textMessage(), id: 'wamid.synthetic.photo', type: 'image', image: { id: '40004', mime_type: 'image/png', caption: 'Keep this caption', url: 'https://evil.example/ignored' } };
  const document = { ...textMessage(), id: 'wamid.synthetic.pdf', type: 'document', document: { id: '50005', mime_type: 'application/pdf', filename: '../cadastro.pdf', caption: 'PDF caption' } };
  const unavailable = { ...textMessage(), id: 'wamid.synthetic.missing', type: 'image', image: { mime_type: 'image/png', caption: 'Do not lose text' } };
  const values = provider.normalizeInbound(envelope([textMessage(), image, document, unavailable]));
  assert.equal(values.length, 4); assert.equal(values[0].timestamp, '2026-12-18T02:55:00.000Z'); assert.equal(values[0].text, 'Hello {{custom.value}}'); assert.equal(values[0].contactId, '15550000001');
  assert.equal(values[1].text, 'Keep this caption'); assert.equal(values[1].mediaLocator.id, '40004'); assert(!values[1].mediaLocator.url);
  assert.equal(values[2].mediaLocator.mime, 'application/pdf'); assert.equal(values[2].mediaLocator.name, '.._cadastro.pdf');
  assert.equal(values[3].mediaUnavailable, true); assert.equal(values[3].text, 'Do not lose text'); assert.equal(values[3].mediaLocator, null);
  assert.equal(values[0].eventId, config.phoneNumberId + ':wamid.synthetic.1');
  assert.deepEqual(provider.normalizeInbound(envelope([image], { phoneId: '99999' })), []);
  assert.deepEqual(provider.normalizeInbound(envelope([image], { wabaId: '99999' })), []);
  assert.deepEqual(provider.normalizeInbound({ object: 'whatsapp_business_account', entry: [{ id: config.wabaId, changes: [{ field: 'messages', value: { metadata: { phone_number_id: config.phoneNumberId }, statuses: [{ id: 'wamid.out', status: 'delivered' }] } }] }] }), []);
});

test('Meta supports documented business-scoped user identity when phone is unavailable and exact interactive reply IDs', async () => {
  const requestBodies = []; const { provider } = client({ '30003/messages': ({ init }) => { requestBodies.push(JSON.parse(init.body)); return json({ messaging_product: 'whatsapp', messages: [{ id: 'wamid.accepted' }] }); } });
  const message = { id: 'wamid.bsuid', timestamp: String(clock / 1000), from_user_id: 'US.123456789', type: 'interactive', interactive: { button_reply: { id: '2', title: 'Visible custom label' } } };
  const values = provider.normalizeInbound(envelope([message])); assert.equal(values[0].contactId, 'bsuid:US.123456789'); assert.equal(values[0].text, '2');
  const sent = await provider.sendText({ contactId: values[0].contactId, text: 'Synthetic reply', idempotencyKey: 'bsuid-1', lastInboundAt: clock - 1 });
  assert.equal(sent.confirmed, true); assert.equal(requestBodies[0].recipient, 'US.123456789'); assert(!requestBodies[0].to);
});

test('Meta authenticated media lookup validates phone association, official HTTPS origin, MIME+bytes+hash, and original PDF', async () => {
  for (const [buffer, mime] of [[makePNG(), 'image/png'], [makePDF(), 'application/pdf']]) {
    const calls = []; const hash = createHash('sha256').update(buffer).digest('base64');
    const provider = createMetaProvider({ ...config, fetchImpl: async (input, init) => {
      const url = new URL(input); calls.push({ url, init }); assert.equal(init.redirect, 'error'); assert.equal(init.headers.Authorization, 'Bearer ' + config.token);
      if (url.hostname === 'graph.facebook.com') { assert.equal(url.searchParams.get('phone_number_id'), config.phoneNumberId); return json({ messaging_product: 'whatsapp', id: '40004', mime_type: mime, file_size: buffer.length, sha256: hash, url: 'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=40004' }); }
      assert.equal(url.hostname, 'lookaside.fbsbx.com'); return new Response(buffer, { headers: { 'content-type': mime } });
    } });
    const file = await provider.downloadMedia({ id: '40004', mime, name: 'original-file', sha256: hash });
    assert(file.buffer.equals(buffer)); assert.equal(file.mime, mime); assert.equal(file.name, 'original-file'); assert.equal(calls.length, 2);
  }
});

test('Meta media refuses credential exfiltration, redirects, over-limit streams, forged hash and MIME without using webhook-provided URL', async () => {
  const png = makePNG();
  for (const url of ['http://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1', 'https://lookaside.fbsbx.com.evil.example/whatsapp_business/attachments/', 'https://127.0.0.1/whatsapp_business/attachments/', 'https://lookaside.fbsbx.com:444/whatsapp_business/attachments/', 'https://user:secret@lookaside.fbsbx.com/whatsapp_business/attachments/', 'https://lookaside.fbsbx.com/other/']) {
    let calls = 0; const provider = createMetaProvider({ ...config, fetchImpl: async () => { calls++; return json({ messaging_product: 'whatsapp', id: '40004', mime_type: 'image/png', url }); } });
    await assert.rejects(provider.downloadMedia({ id: '40004', mime: 'image/png' }), e => e.code === 'META_MEDIA_URL_BLOCKED'); assert.equal(calls, 1);
  }
  for (const scenario of ['too-large', 'hash', 'mime', 'redirect']) {
    let calls = 0; const provider = createMetaProvider({ ...config, fetchImpl: async () => {
      calls++; if (calls === 1) return json({ messaging_product: 'whatsapp', id: '40004', mime_type: 'image/png', url: 'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=40004', ...(scenario === 'hash' ? { sha256: '0'.repeat(64) } : {}) });
      if (scenario === 'redirect') return new Response(null, { status: 302, headers: { location: 'https://evil.example/' } });
      return new Response(scenario === 'too-large' ? Buffer.alloc(MAX_MEDIA + 1) : png, { headers: { 'content-type': scenario === 'mime' ? 'application/pdf' : 'image/png' } });
    } });
    await assert.rejects(provider.downloadMedia({ id: '40004', mime: 'image/png' })); assert.equal(calls, 2);
  }
});

test('Meta sends text/media with correlation, explicit recipient and accepted-not-delivered acknowledgement; closed/future window performs no network', async () => {
  const bodies = []; const { provider, calls } = client({
    '30003/media': ({ init }) => { assert(init.body instanceof FormData); assert.equal(init.body.get('messaging_product'), 'whatsapp'); bodies.push(init.body); return json({ id: '50005' }); },
    '30003/messages': ({ init }) => { bodies.push(JSON.parse(init.body)); return json({ messaging_product: 'whatsapp', messages: [{ id: 'wamid.sent' }] }); }
  });
  const reply = { contactId: '15550000001', text: 'Synthetic reply', idempotencyKey: 'operation-1', lastInboundAt: new Date(clock - 60e3).toISOString() };
  assert.deepEqual(await provider.sendText(reply), { confirmed: true, accepted: true, id: 'wamid.sent', delivery: 'accepted' });
  assert.equal(bodies[0].to, '+15550000001'); assert.equal(bodies[0].text.body, reply.text); assert.equal(bodies[0].biz_opaque_callback_data, reply.idempotencyKey);
  assert.equal(bodies[0].messaging_account_id, config.wabaId);
  await provider.sendMedia({ ...reply, buffer: makePDF(), mime: 'application/pdf', name: 'original.pdf', caption: 'Caption' });
  assert.equal(bodies[2].document.filename, 'original.pdf'); assert.equal(bodies[2].document.id, '50005'); assert.equal(bodies[2].document.caption, 'Caption');
  const before = calls.length;
  for (const lastInboundAt of [undefined, clock - 24 * 3600000, clock + 1, 'invalid']) {
    await assert.rejects(provider.sendText({ ...reply, lastInboundAt }), e => e.code === 'META_CUSTOMER_WINDOW_CLOSED');
    await assert.rejects(provider.sendMedia({ ...reply, lastInboundAt, buffer: makePNG(), mime: 'image/png' }), e => e.code === 'META_CUSTOMER_WINDOW_CLOSED');
  }
  assert.equal(calls.length, before);
});

test('Meta never automatically retries send failures or ambiguous acknowledgements and never exposes upstream messages/tokens', async () => {
  for (const outcome of ['timeout', '500', 'invalid-json', 'missing-id', '400']) {
    let calls = 0; const provider = createMetaProvider({ ...config, fetchImpl: async () => {
      calls++; if (outcome === 'timeout') throw new Error(config.token);
      if (outcome === 'invalid-json') return new Response('not JSON');
      if (outcome === 'missing-id') return json({ messaging_product: 'whatsapp' });
      return json({ error: { code: 190, message: config.token + ' ' + config.appSecret } }, Number(outcome));
    } });
    await assert.rejects(provider.sendText({ contactId: '15550000001', text: 'Reply', idempotencyKey: 'operation-2', lastInboundAt: clock - 10 }), e => {
      assert.equal(e.uncertain, outcome !== '400'); assert(!e.message.includes(config.token)); assert(!e.message.includes(config.appSecret)); return true;
    }); assert.equal(calls, 1);
  }
});

test('Meta templates require explicit opt-in and fresh matching APPROVED template; no free-text fallback or automatic campaign', async () => {
  const bodies = []; const { provider, calls } = client({
    '20002/message_templates': () => json({ data: [{ id: '60006', name: 'order_ready', language: 'pt_BR', status: 'APPROVED' }] }),
    '30003/messages': ({ init }) => { bodies.push(JSON.parse(init.body)); return json({ messaging_product: 'whatsapp', messages: [{ id: 'wamid.template' }] }); }
  });
  const reply = { contactId: '15550000001', idempotencyKey: 'operation-template', optInConfirmed: true, template: { name: 'order_ready', language: 'pt_BR' } };
  await assert.rejects(provider.sendTemplate({ ...reply, optInConfirmed: false }), e => e.code === 'META_TEMPLATE_OPT_IN_REQUIRED'); assert.equal(calls.length, 0);
  await assert.rejects(provider.sendTemplate({ ...reply, template: { name: 'order_ready', language: 'en_US' } }), e => e.code === 'META_TEMPLATE_INVALID');
  assert.equal(calls.length, 1); assert.equal(calls[0].init.method, 'GET');
  await provider.sendTemplate(reply); assert.equal(bodies[0].type, 'template'); assert.deepEqual(bodies[0].template.language, { code: 'pt_BR' });
  assert.equal(bodies.length, 1);
});

test('Meta WABA subscription is a separately confirmed operation after identity validation; never registers/migrates or configures app webhook implicitly', async () => {
  let subscribed = false;
  const { provider, calls } = client({ '20002/subscribed_apps': ({ init }) => {
    if (init.method === 'POST') { const body = JSON.parse(init.body); assert.equal(body.override_callback_uri, config.webhookUrl); assert.equal(body.verify_token, config.verifyToken); subscribed = true; return json({ success: true }); }
    return json({ data: subscribed ? [{ whatsapp_business_api_data: { id: config.appId }, override_callback_uri: config.webhookUrl }] : [] });
  } });
  await assert.rejects(provider.subscribeWebhook(), e => e.code === 'META_SUBSCRIPTION_CONFIRMATION_REQUIRED'); assert.equal(calls.length, 0);
  assert.equal((await provider.subscribeWebhook({ confirm: true })).ready, true);
  assert.deepEqual(calls.filter(c => c.init.method === 'POST').map(c => c.path), ['20002/subscribed_apps']);
  assert(calls.every(c => !c.path.includes('register')));
});


test('Meta delayed inbound retains original 25-hour timestamp across redelivery and invalid timestamp never opens a window', async () => {
  const { provider, calls } = client();
  const message = { ...textMessage(), timestamp: String((clock - 25 * 3600000) / 1000) };
  const [first] = provider.normalizeInbound(envelope([message]));
  const [replay] = provider.normalizeInbound(envelope([message]));
  assert.equal(first.timestamp, new Date(clock - 25 * 3600000).toISOString());
  assert.equal(replay.timestamp, first.timestamp); assert.equal(replay.eventId, first.eventId);
  await assert.rejects(provider.sendText({ contactId: first.contactId, text: 'Late reply', idempotencyKey: 'delayed-event', lastInboundAt: replay.timestamp }), e => e.code === 'META_CUSTOMER_WINDOW_CLOSED');
  assert.equal(calls.length, 0);
  for (const timestamp of [undefined, '', 'yesterday', '-1', '999999999999999999', '2026-12-18T02:55:00Z'])
    assert.deepEqual(provider.normalizeInbound(envelope([{ ...textMessage(), timestamp }])), []);
});


test('Meta mixed batch ignores unsupported or empty message types without poisoning later text and PDF', () => {
  const { provider } = client();
  const unsupported = ['reaction', 'location', 'contacts', 'system', 'unknown', 'audio', 'video', 'sticker'].map(type => ({ ...textMessage(), id: 'wamid.' + type, type, [type]: {} }));
  const pdf = { ...textMessage(), id: 'wamid.pdf.mixed', type: 'document', document: { id: '50005', mime_type: 'application/pdf', caption: 'PDF still received' } };
  const empty = { ...textMessage(), id: 'wamid.empty', text: { body: '  ' } };
  const malformedInteractive = { ...textMessage(), id: 'wamid.badinteractive', type: 'interactive', interactive: {} };
  const normalized = provider.normalizeInbound(envelope([...unsupported, empty, malformedInteractive, textMessage(), pdf]));
  assert.equal(normalized.length, 2); assert.equal(normalized[0].text, textMessage().text.body);
  assert.equal(normalized[1].text, 'PDF still received'); assert.equal(normalized[1].mediaLocator.mime, 'application/pdf');
});


test('Meta accepts full documented 128-character alphanumeric BSUID and parent IDs, rejects 129/130 without network, and keeps mixed batches', async () => {
  const bodies = []; const { provider, calls } = client({ '30003/messages': ({ init }) => {
    bodies.push(JSON.parse(init.body)); return json({ messaging_product: 'whatsapp', messages: [{ id: 'wamid.bsuid.boundary.accepted' }] });
  } });
  const suffix = 'aZ09'.repeat(32); assert.equal(suffix.length, 128);
  const valid = ['US.' + suffix, 'BR.ENT.' + suffix];
  for (const [index, id] of valid.entries()) {
    const message = { ...textMessage(), from: undefined, from_user_id: id, id: 'wamid.boundary.' + index };
    const [event] = provider.normalizeInbound(envelope([message]));
    assert.equal(event.contactId, 'bsuid:' + id);
    await provider.sendText({ contactId: event.contactId, text: 'Synthetic boundary reply', idempotencyKey: 'bsuid-boundary-' + index, lastInboundAt: clock - 1 });
    assert.equal(bodies[index].recipient, id); assert.equal(Object.hasOwn(bodies[index], 'to'), false);
  }
  const before = calls.length;
  const invalid = [
    'US.' + suffix + 'A', 'US.' + suffix + 'A9',
    'BR.ENT.' + suffix + 'A', 'BR.ENT.' + suffix + 'A9',
    'US.', 'US.a_b', 'US.a-b'
  ];
  for (const id of invalid) {
    assert.deepEqual(provider.normalizeInbound(envelope([{ ...textMessage(), from: undefined, from_user_id: id }])), []);
    await assert.rejects(provider.sendText({ contactId: 'bsuid:' + id, text: 'Invalid identity', idempotencyKey: 'bsuid-rejected', lastInboundAt: clock - 1 }), e => e.code === 'META_RECIPIENT_INVALID');
  }
  assert.equal(calls.length, before);
  const mixed = provider.normalizeInbound(envelope([
    { ...textMessage(), from: undefined, from_user_id: invalid[0], id: 'wamid.too-long' },
    { ...textMessage(), type: 'reaction', id: 'wamid.reaction' },
    ...valid.map((id, index) => ({ ...textMessage(), from: undefined, from_user_id: id, id: 'wamid.mixed.boundary.' + index })),
    textMessage()
  ]));
  assert.deepEqual(mixed.map(event => event.contactId), ['bsuid:' + valid[0], 'bsuid:' + valid[1], '15550000001']);
  assert(mixed.every(event => event.text === textMessage().text.body));
});
