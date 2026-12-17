import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, readFileSync, writeFileSync, statSync, readdirSync, unlinkSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createIntegrationStore } from '../src/integrations.js';

const root = resolve('.artifacts/integrations-tests'); mkdirSync(root, { recursive: true });
const waha = { baseUrl: 'http://waha:3000', apiKey: 'synthetic-waha-key-only-for-unit-tests', secret: 'synthetic-webhook-secret-only-for-unit-tests', session: 'default' };
const meta = { token: 'synthetic-meta-token-only-for-unit-tests', appSecret: 'synthetic-meta-secret-only-for-unit-tests', verifyToken: 'synthetic-verify-token-only-for-unit-tests', appId: '10001', wabaId: '20002', phoneNumberId: '30003', webhookUrl: 'https://zigue.example.test/api/webhooks/meta', graphVersion: 'v27.0' };
const ready = () => ({ ready: true, identityVerified: true, scopesVerified: true, subscribed: true, webhookVerified: true, phoneReady: true, issues: [] });
function fixture(options = {}) {
  const dir = mkdtempSync(join(root, 'run-'));
  let time = Date.parse('2026-12-17T12:00:00Z'), probes = 0, subscribed = 0, removed = 0, ensured = 0;
  let result = ready(), cleanup = { status: 'removed', managed: true }, wahaSession = { status: 'WORKING' };
  const settings = { dataDir: dir, initialProvider: 'waha', wahaConfig: waha, wahaManaged: true,
    now: () => time,
    metaFactory: () => ({ async validateConfiguration() { probes++; if (result instanceof Error) throw result; return result; }, async subscribeWebhook(input) { assert.equal(input.confirm, true); subscribed++; return { success: true }; } }),
    wahaFactory: () => ({ async getSession() { return wahaSession; } }),
    hostBridge: { async removeWaha() { removed++; return cleanup; }, async ensureWaha() { ensured++; return { status: 'present', managed: true }; } }, ...options };
  let store = createIntegrationStore(settings);
  return { dir, get store() { return store; }, settings, get probes() { return probes; }, get subscribed() { return subscribed; }, get removed() { return removed; }, get ensured() { return ensured; },
    setResult(value) { result = value; }, setCleanup(value) { cleanup = value; }, setSession(value) { wahaSession = value; }, advance(ms) { time += ms; },
    async reopen(overrides = {}) { await store.close(); store = createIntegrationStore({ ...settings, ...overrides }); },
    async done() { await store.close(); rmSync(dir, { recursive: true, force: true }); } };
}
async function prepare(f) {
  await f.store.saveMetaDraft(meta);
  await f.store.recordMetaWebhookVerified({ revision: f.store.status().meta.revision });
  return f.store.validateMeta();
}
async function activate(f) {
  const status = await prepare(f);
  return f.store.activateMeta({ confirm: true, confirmationRevision: status.meta.confirmationRevision });
}

test('integration vault encrypts secrets, keeps a private local key and returns only redacted status', async () => {
  const f = fixture(); try {
    await f.store.saveMetaDraft(meta);
    assert.equal(f.store.active(), 'waha'); assert.equal(f.store.epoch(), 1);
    assert.equal(f.store.privateConfig('waha').apiKey, waha.apiKey);
    const status = f.store.status(); assert.equal(status.meta.hasToken, true); assert.equal(status.meta.hasAppSecret, true); assert.equal(status.meta.hasVerifyToken, true);
    assert.equal(status.meta.phoneNumberId, meta.phoneNumberId);
    for (const secret of [meta.token, meta.appSecret, meta.verifyToken, waha.apiKey, waha.secret]) {
      assert(!JSON.stringify(status).includes(secret));
      for (const file of readdirSync(f.dir)) assert(!readFileSync(join(f.dir, file)).includes(Buffer.from(secret)), 'No plaintext in key/database/WAL.');
    }
    assert.equal(statSync(join(f.dir, 'integrations.key')).mode & 0o777, 0o600);
    assert.equal(statSync(join(f.dir, 'integrations.sqlite')).mode & 0o777, 0o600);
    assert.equal(statSync(f.dir).mode & 0o777, 0o700);
    status.meta.hasToken = false; assert.equal(f.store.status().meta.hasToken, true);
    const privateCopy = f.store.privateConfig('meta', { draft: true }); privateCopy.token = 'mutated'; assert.equal(f.store.privateConfig('meta', { draft: true }).token, meta.token);
  } finally { await f.done(); }
});

test('restart preserves active choice, credentials, epoch and first-install settings without environment overwrite', async () => {
  const f = fixture(); try {
    await activate(f); const epoch = f.store.epoch();
    await f.reopen({ initialProvider: 'mock', wahaConfig: { ...waha, apiKey: 'changed-environment-must-not-overwrite' }, wahaManaged: false });
    assert.equal(f.store.active(), 'meta'); assert.equal(f.store.epoch(), epoch);
    assert.equal(f.store.privateConfig('meta').token, meta.token);
    assert.equal(f.store.privateConfig('waha').apiKey, waha.apiKey);
    assert.equal(f.store.status().waha.managed, true); assert.equal(f.store.status().cleanup.status, 'removed');
  } finally { await f.done(); }
});

test('draft validates fixed fields and preserves empty password controls without touching the active snapshot', async () => {
  const f = fixture(); try {
    await activate(f);
    const prior = f.store.status(), oldEpoch = f.store.epoch();
    const same = await f.store.saveMetaDraft({ token: '', appSecret: '', verifyToken: '' }); assert.equal(same.meta.revision, prior.meta.revision);
    for (const bad of [{ unknown: 'not-allowed' }, { phoneNumberId: '../private' }, { appId: 4 }, { webhookUrl: 'http://localhost/callback' }, { webhookUrl: 'https://secret:password@example.test' }, { graphVersion: 'v27.1' }, { token: 'line\nbreak' }]) await assert.rejects(f.store.saveMetaDraft(bad), /meta_configuration_invalid|meta_webhook_https_required/);
    await f.store.saveMetaDraft({ token: 'synthetic-replacement-token', phoneNumberId: '40004' });
    assert.equal(f.store.privateConfig('meta').token, meta.token, 'Editing a draft never swaps live dispatch credentials.');
    assert.equal(f.store.privateConfig('meta', { draft: true }).token, 'synthetic-replacement-token');
    assert.equal(f.store.status().meta.validation, null); assert.equal(f.store.status().meta.handshakeVerified, false);
    assert.equal(f.store.epoch(), oldEpoch); assert.equal(f.store.active(), 'meta');
  } finally { await f.done(); }
});

test('failed provider validation is redacted and leaves WAHA and its sidecar active', async () => {
  const f = fixture(); try {
    await f.store.saveMetaDraft(meta); await f.store.recordMetaWebhookVerified({ revision: f.store.status().meta.revision });
    f.setResult(new Error('upstream echoed ' + meta.token));
    const result = await f.store.validateMeta();
    assert.equal(result.activeProvider, 'waha'); assert.equal(result.meta.validation.ready, false); assert.deepEqual(result.meta.validation.pendingCodes, ['provider_validation_failed']);
    assert(!JSON.stringify(result).includes(meta.token)); assert.equal(f.removed, 0); assert.equal(f.store.epoch(), 1);
    await assert.rejects(f.store.activateMeta({ confirm: true, confirmationRevision: 'not-valid' }), /meta_validation_required/);
    assert.equal(f.removed, 0);
  } finally { await f.done(); }
});

test('readiness requires local callback handshake, every provider check and explicit matching confirmation', async () => {
  const f = fixture(); try {
    await f.store.saveMetaDraft(meta); let status = await f.store.validateMeta();
    assert.equal(status.meta.validation.ready, false); assert(status.meta.validation.pendingCodes.includes('meta_local_handshake_required'));
    await assert.rejects(f.store.recordMetaWebhookVerified({ revision: 999 }), /meta_configuration_changed/);
    await f.store.recordMetaWebhookVerified({ revision: status.meta.revision });
    f.setResult({ ...ready(), phoneReady: false }); status = await f.store.validateMeta(); assert.equal(status.meta.validation.ready, false);
    f.setResult(ready()); status = await f.store.validateMeta(); assert.equal(status.meta.validation.ready, true);
    await assert.rejects(f.store.activateMeta({ confirmationRevision: status.meta.confirmationRevision }), /integration_confirmation_required/);
    await assert.rejects(f.store.activateMeta({ confirm: true, confirmationRevision: 'other-revision' }), /meta_validation_required/);
    assert.equal(f.store.active(), 'waha'); assert.equal(f.removed, 0);
    f.advance(600001); await assert.rejects(f.store.activateMeta({ confirm: true, confirmationRevision: status.meta.confirmationRevision }), /meta_validation_expired/);
    assert.equal(f.store.active(), 'waha');
  } finally { await f.done(); }
});

test('concurrent activation commits one provider/epoch and removes only its managed sidecar once', async () => {
  const f = fixture(); try {
    const prepared = await prepare(f), revision = prepared.meta.confirmationRevision;
    const replies = await Promise.all(Array.from({ length: 5 }, () => f.store.activateMeta({ confirm: true, confirmationRevision: revision })));
    assert.equal(f.store.active(), 'meta'); assert.equal(f.store.epoch(), 2); assert.equal(f.removed, 1);
    for (const reply of replies) { assert.equal(reply.activeProvider, 'meta'); assert.equal(reply.cleanup.status, 'removed'); }
    assert.equal(f.probes, 2, 'One UI validation and one cutover revalidation, with no duplicate retry.');
    await f.reopen(); await f.store.activateMeta({ confirm: true, confirmationRevision: revision }); assert.equal(f.removed, 1); assert.equal(f.store.epoch(), 2);
  } finally { await f.done(); }
});

test('provider failure during the confirmed recheck preserves WAHA without cleanup or epoch advancement', async () => {
  const f = fixture(); try {
    const prepared = await prepare(f);
    f.setResult({ ...ready(), ready: false, issues: ['TOKEN_EXPIRED'] });
    await assert.rejects(f.store.activateMeta({ confirm: true, confirmationRevision: prepared.meta.confirmationRevision }), /meta_validation_required/);
    assert.equal(f.store.active(), 'waha'); assert.equal(f.store.epoch(), 1); assert.equal(f.removed, 0); assert.equal(f.store.status().meta.validation.ready, false);
  } finally { await f.done(); }
});

test('pending cleanup survives restart and retries the same operation without reactivation', async () => {
  const calls = [], f = fixture({ hostBridge: { async removeWaha(input) { calls.push(input); return calls.length === 1 ? { status: 'pending', managed: true } : { status: 'removed', managed: true }; } } });
  try {
    const first = await activate(f); assert.equal(first.cleanup.status, 'pending'); assert.equal(first.activeProvider, 'meta');
    const operation = first.cleanup.operationId; await f.reopen(); const next = await f.store.retryCleanup();
    assert.equal(next.cleanup.status, 'removed'); assert.equal(f.store.epoch(), 2); assert.equal(calls.length, 2);
    assert.equal(calls[0].operationId, operation); assert.equal(calls[1].operationId, operation); assert.equal(calls[1].provider, 'meta');
    await f.store.retryCleanup(); assert.equal(calls.length, 2);
  } finally { await f.done(); }
});

test('external WAHA is never stopped or removed; unconfigured managed cleanup is honestly manual', async () => {
  const external = fixture({ wahaManaged: false });
  try { const result = await activate(external); assert.equal(result.cleanup.status, 'external'); assert.equal(result.cleanup.managed, false); await external.store.retryCleanup(); assert.equal(external.removed, 0); }
  finally { await external.done(); }
  const manual = fixture({ hostBridge: undefined });
  try { const result = await activate(manual); assert.equal(result.cleanup.status, 'manual'); assert.equal(result.activeProvider, 'meta'); assert.equal(result.cleanup.code, 'host_bridge_unconfigured'); }
  finally { await manual.done(); }
});

test('dispatch lock is reentrant and prevents inbound/outbound work from crossing a provider cutover', async () => {
  const f = fixture(); let release;
  try {
    const prepared = await prepare(f), entries = [];
    const first = f.store.runExclusive(async () => { entries.push('out:waha'); await f.store.runExclusive(() => Promise.resolve()); await new Promise(resolve => { release = resolve; }); entries.push('out:done'); });
    await new Promise(resolve => setImmediate(resolve));
    const cutover = f.store.runExclusive(() => f.store.activateMeta({ confirm: true, confirmationRevision: prepared.meta.confirmationRevision }));
    const incoming = f.store.runExclusive(() => entries.push('in:' + f.store.active()));
    await new Promise(resolve => setImmediate(resolve)); assert.deepEqual(entries, ['out:waha']); assert.equal(f.store.active(), 'waha');
    release(); await Promise.all([first, cutover, incoming]); assert.deepEqual(entries, ['out:waha', 'out:done', 'in:meta']);
  } finally { release?.(); await f.done(); }
});

test('return to WAHA requires ownership and a working session and never auto-registers a number', async () => {
  const f = fixture(); try {
    await activate(f);
    await assert.rejects(f.store.prepareWaha({}), /waha_ownership_confirmation_required/);
    await f.store.prepareWaha({ confirmOwnership: true }); assert.equal(f.ensured, 1); assert.equal(f.store.active(), 'meta');
    await assert.rejects(f.store.activateWaha({ confirm: true }), /waha_ownership_confirmation_required/);
    f.setSession({ status: 'SCAN_QR_CODE' }); await assert.rejects(f.store.activateWaha({ confirm: true, confirmOwnership: true }), /waha_session_not_ready/);
    assert.equal(f.store.active(), 'meta'); assert.equal(f.store.epoch(), 2);
    f.setSession({ status: 'WORKING' }); const result = await f.store.activateWaha({ confirm: true, confirmOwnership: true });
    assert.equal(result.activeProvider, 'waha'); assert.equal(result.epoch, 3);
    await f.store.activateWaha({ confirm: true, confirmOwnership: true }); assert.equal(f.store.epoch(), 3);
  } finally { await f.done(); }
});

test('subscription is explicit, does not activate and still requires validated local callback', async () => {
  const f = fixture(); try {
    await f.store.saveMetaDraft(meta); assert.equal(f.subscribed, 0);
    await assert.rejects(f.store.subscribeMeta({}), /integration_confirmation_required/); assert.equal(f.subscribed, 0);
    const result = await f.store.subscribeMeta({ confirm: true });
    assert.equal(f.subscribed, 1); assert.equal(result.activeProvider, 'waha'); assert.equal(result.meta.validation.ready, false); assert.equal(f.removed, 0);
    assert(result.meta.validation.pendingCodes.includes('meta_local_handshake_required'));
  } finally { await f.done(); }
});

test('missing encryption key and tampered ciphertext fail closed without overwriting private data', async () => {
  const f = fixture(); await f.store.saveMetaDraft(meta); await f.store.close();
  try {
    const keyPath = join(f.dir, 'integrations.key'), key = readFileSync(keyPath); unlinkSync(keyPath);
    assert.throws(() => createIntegrationStore(f.settings), /integration_key_missing/); assert.equal(readdirSync(f.dir).includes('integrations.key'), false);
    writeFileSync(keyPath, key, { mode: 0o600 }); const db = new DatabaseSync(join(f.dir, 'integrations.sqlite'));
    const value = JSON.parse(db.prepare('SELECT value FROM integration_vault').get().value); value.tag = Buffer.alloc(16).toString('base64'); db.prepare('UPDATE integration_vault SET value=?').run(JSON.stringify(value)); db.close();
    assert.throws(() => createIntegrationStore(f.settings), /integration_storage_unreadable/);
  } finally { rmSync(f.dir, { recursive: true, force: true }); }
});


test('fresh installs cannot bypass Meta validation with an environment provider choice', async () => {
  const dir = mkdtempSync(join(root, 'fresh-meta-'));
  try { assert.throws(() => createIntegrationStore({ dataDir: dir, initialProvider: 'meta' }), /meta_validation_required/); }
  finally { rmSync(dir, { recursive: true, force: true }); }
});

test('unknown provider issue text is replaced by a fixed code and close drains then stays idempotent', async () => {
  const f = fixture(); let release;
  try {
    await f.store.saveMetaDraft(meta);
    f.setResult({ ...ready(), ready: false, issues: [meta.token, 'TOKEN_THAT_MIGHT_BE_A_SECRET'] });
    const status = await f.store.validateMeta(); assert(!JSON.stringify(status).includes(meta.token));
    assert(status.meta.validation.pendingCodes.includes('provider_validation_failed'));
    const work = f.store.runExclusive(async () => { await new Promise(resolve => { release = resolve; }); await f.store.runExclusive(() => {}); });
    await new Promise(resolve => setImmediate(resolve));
    const closing = f.store.close();
    await assert.rejects(f.store.runExclusive(() => {}), /integration_store_closed/);
    release(); await work; await closing; await f.store.close();
  } finally { release?.(); await f.done(); }
});


test('Meta credential rotation preserves pending WAHA cleanup and retries the original operation', async () => {
  const calls = [], f = fixture({ hostBridge: { async removeWaha(input) { calls.push(input); return { status: 'pending', managed: true }; } } });
  try {
    const first = await activate(f); assert.equal(first.cleanup.status, 'pending');
    const operationId = first.cleanup.operationId;
    await f.store.saveMetaDraft({ token: 'synthetic-rotated-token' });
    await f.store.recordMetaWebhookVerified({ revision: f.store.status().meta.revision });
    const ready = await f.store.validateMeta();
    const rotated = await f.store.activateMeta({ confirm: true, confirmationRevision: ready.meta.confirmationRevision });
    assert.equal(rotated.activeProvider, 'meta'); assert.equal(rotated.epoch, 3);
    assert.equal(rotated.cleanup.status, 'pending'); assert.equal(rotated.cleanup.operationId, operationId);
    assert.equal(calls.length, 2); assert.equal(calls[0].operationId, calls[1].operationId);
    await f.reopen(); assert.equal(f.store.status().cleanup.operationId, operationId); assert.equal(f.store.status().cleanup.status, 'pending');
  } finally { await f.done(); }
});
