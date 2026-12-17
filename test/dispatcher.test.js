import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createEngine } from '../src/engine.js';
import { createMediaStore } from '../src/media.js';
import { createDispatcher } from '../src/dispatcher.js';

const root = resolve('.artifacts/dispatcher-tests'); mkdirSync(root, { recursive: true });
function fixture(initialProvider = 'waha', { deferDispatcher = false } = {}) {
  const dir = mkdtempSync(join(root, 'run-'));
  let provider = initialProvider, epoch = 1, account = provider === 'meta' ? '30003' : 'default', clock = Date.parse('2026-12-17T12:00:00Z');
  const sent = [];
  const engine = createEngine({ dbPath: join(dir, 'state.sqlite'), now: () => clock, externalDelivery: true }), media = createMediaStore(dir);
  engine.saveFlow({ id: 'delay', name: 'Synthetic delayed flow', draft: { start: 'later', nodes: [
    { id: 'later', type: 'message', label: 'Later', prompt: 'SYNTHETIC DELAYED DELIVERY', sendMode: 'delay', delayMinutes: 30, next: 'ask' },
    { id: 'ask', type: 'ask', label: 'Follow-up', prompt: 'SYNTHETIC AFTER ACK', next: 'end' }, { id: 'end', type: 'end', label: 'End' }
  ] } }); engine.publishFlow('delay');
  const args = { dataDir: dir, engine, media, integrations: { active: () => provider, epoch: () => epoch }, getProviderAccount: () => account,
    now: () => clock, getProvider: name => ({ async sendText(reply) { sent.push({ provider: name, ...reply }); return { confirmed: true, id: 'synthetic-ack-' + sent.length }; } }) };
  let dispatcher = deferDispatcher ? null : createDispatcher(args);
  return { engine, media, sent, get dispatcher() { return dispatcher; },
    bootDispatcher() { dispatcher = createDispatcher(args); return dispatcher; },
    incoming(id, contactId = '15550000001', eventProvider = provider) { return engine.inbound({ provider: eventProvider, providerAccount: eventProvider === 'mock' ? '' : account, eventId: id, contactId, flowId: 'delay', text: 'Synthetic hello', timestamp: new Date(clock).toISOString() }); },
    change(nextProvider, nextEpoch = epoch + 1, nextAccount = nextProvider === 'meta' ? '30003' : 'default') { provider = nextProvider; epoch = nextEpoch; account = nextAccount; },
    get provider() { return provider; }, set account(value) { account = value; }, advance(ms) { clock += ms; },
    tick() { return engine.processScheduled({ now: clock, activeProvider: provider }); },
    done() { dispatcher?.close(); engine.close(); media.close(); rmSync(dir, { recursive: true, force: true }); }
  };
}

test('dispatcher boundary cancels a future WAHA schedule immediately across WAHA→Meta→WAHA before any timer tick', async () => {
  const f = fixture(); try {
    f.incoming('old'); assert.equal(f.engine.getState().scheduledMessages[0].status, 'pending');
    f.change('meta'); f.dispatcher.boundary(); assert.equal(f.engine.getState().scheduledMessages[0].status, 'cancelled');
    f.change('waha'); f.dispatcher.boundary(); f.advance(31 * 60000); f.tick(); await f.dispatcher.flush();
    assert.equal(f.sent.length, 0); assert.equal(f.engine.getState().scheduledMessages[0].status, 'cancelled');
  } finally { f.done(); }
});

test('same-provider Meta epoch rotation cancels old future work; duplicate confirmation in the same epoch preserves new work', async () => {
  const f = fixture('meta'); try {
    f.incoming('old-meta'); f.change('meta', 2); f.dispatcher.boundary();
    const old = f.engine.getState().scheduledMessages[0]; assert.equal(old.status, 'cancelled');
    f.incoming('new-meta', '15550000002'); const fresh = f.engine.getState().scheduledMessages[1]; assert.equal(fresh.status, 'pending');
    f.dispatcher.boundary(); f.dispatcher.boundary(); assert.equal(f.engine.getState().scheduledMessages[1].status, 'pending');
    f.advance(31 * 60000); f.tick(); await f.dispatcher.flush(); await f.dispatcher.flush();
    assert.equal(f.sent.filter(message => message.text === 'SYNTHETIC DELAYED DELIVERY').length, 1);
    assert.equal(f.sent.find(message => message.text === 'SYNTHETIC DELAYED DELIVERY').contactId, '15550000002');
    assert.equal(f.engine.getState().scheduledMessages[0].status, 'cancelled'); assert.equal(f.engine.getState().scheduledMessages[1].status, 'sent');
  } finally { f.done(); }
});

test('cutover cancels a locally queued dispatching schedule without transport or stale continuation', async () => {
  const f = fixture(); try {
    f.incoming('queued'); f.advance(31 * 60000); f.tick();
    assert.equal(f.engine.getState().scheduledMessages[0].status, 'dispatching');
    f.change('meta'); f.dispatcher.boundary(); await f.dispatcher.flush();
    f.change('waha'); f.dispatcher.boundary(); f.tick(); await f.dispatcher.flush();
    assert.equal(f.sent.length, 0); const state = f.engine.getState(); assert.equal(state.scheduledMessages[0].status, 'cancelled');
    assert.equal(state.conversations[0].messages.some(message => message.text === 'SYNTHETIC AFTER ACK'), false);
  } finally { f.done(); }
});

test('first outbox initialization cancels historical external schedules while preserving synthetic mock schedules', async () => {
  const f = fixture('waha', { deferDispatcher: true }); try {
    f.incoming('legacy-external'); f.incoming('mock-local', 'synthetic-mock', 'mock');
    assert.deepEqual(f.engine.getState().scheduledMessages.map(job => job.status), ['pending', 'pending']);
    f.bootDispatcher(); assert.deepEqual(f.engine.getState().scheduledMessages.map(job => job.status), ['cancelled', 'pending']);
    f.advance(31 * 60000); f.tick(); await f.dispatcher.flush();
    assert.deepEqual(f.engine.getState().scheduledMessages.map(job => job.status), ['cancelled', 'sent']); assert.equal(f.sent.length, 0);
  } finally { f.done(); }
});

test('changing a Meta phone identity isolates collection/history and blocks sending an old conversation through the new account', async () => {
  const f = fixture('meta'); try {
    f.incoming('old-account'); const old = f.engine.getState().conversations[0];
    f.change('meta', 2, '40004'); f.dispatcher.boundary();
    f.incoming('new-account'); const state = f.engine.getState(); assert.equal(state.conversations.length, 2);
    assert.equal(state.conversations[0].providerAccount, '30003'); assert.equal(state.conversations[1].providerAccount, '40004');
    await assert.rejects(f.dispatcher.sendDirect({ id: 'synthetic-old-account-send', conversationId: old.id, text: 'Do not use the new phone for this old record' }), error => error.code === 'provider_changed');
    assert.equal(f.sent.length, 0);
    await f.dispatcher.sendDirect({ id: 'synthetic-new-account-send', conversationId: state.conversations[1].id, text: 'Explicit new-account reply' });
    assert.equal(f.sent.length, 1); assert.equal(f.sent[0].text, 'Explicit new-account reply');
  } finally { f.done(); }
});

test('an uncertain send cannot be bypassed by inventing a fresh direct-send key for the same conversation', async () => {
  const f = fixture(); try {
    f.incoming('uncertain'); const c = f.engine.getState().conversations[0];
    // A deliberately unconfirmed transport receipt is held in the durable outbox.
    // Use the regular dispatcher with a provider that loses its acknowledgement.
    const otherDir = mkdtempSync(join(root, 'uncertain-'));
    const uncertain = createDispatcher({ dataDir: otherDir, engine: f.engine, media: f.media, integrations: { active: () => 'waha', epoch: () => 1 }, now: () => Date.now(),
      getProvider: () => ({ async sendText() { const error = new Error('Synthetic acknowledgement lost'); error.deliveryUncertain = true; throw error; } }) });
    try {
      await assert.rejects(uncertain.sendDirect({ id: 'synthetic-first-key', conversationId: c.id, text: 'Synthetic delivery' }), error => error.code === 'delivery_uncertain');
      await assert.rejects(uncertain.sendDirect({ id: 'synthetic-new-key', conversationId: c.id, text: 'Synthetic delivery' }), error => error.code === 'delivery_uncertain');
      assert.equal(uncertain.status().length, 1); assert.equal(uncertain.status()[0].status, 'uncertain');
    } finally { uncertain.close(); rmSync(otherDir, { recursive: true, force: true }); }
  } finally { f.done(); }
});
