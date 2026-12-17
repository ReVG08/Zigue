import { DatabaseSync } from 'node:sqlite';
import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdirSync, existsSync, readFileSync, writeFileSync, chmodSync, lstatSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { randomBytes, randomUUID, createCipheriv, createDecipheriv } from 'node:crypto';

const clone = value => structuredClone(value);
const PROVIDERS = new Set(['mock', 'waha', 'meta']);
const META_FIELDS = new Set(['token', 'phoneNumberId', 'appId', 'appSecret', 'verifyToken', 'wabaId', 'graphVersion', 'webhookUrl']);
const SECRET_FIELDS = new Set(['token', 'appSecret', 'verifyToken']);
const VALIDATION_TTL = 10 * 60 * 1000;
const MAX_CONFIG = 64000;
const VALIDATION_CODES = new Set(['meta_configuration_incomplete', 'provider_validation_failed', 'META_CONFIG_INVALID', 'META_REQUEST_FAILED', 'META_UNAVAILABLE', 'META_RESPONSE_INVALID', 'META_WEBHOOK_HTTPS_REQUIRED', 'META_TOKEN_IDENTITY_INVALID', 'META_SCOPES_MISSING', 'META_PHONE_WABA_MISMATCH', 'META_PHONE_NOT_CONNECTED', 'META_WABA_NOT_SUBSCRIBED', 'META_WEBHOOK_NOT_CONFIGURED']);
function fail(code, status = 400) {
  const error = new Error(code);
  error.code = code;
  error.status = status;
  throw error;
}
function object(value) { return value && typeof value === 'object' && !Array.isArray(value); }
function safeId(value) { return typeof value === 'string' && /^\d{1,40}$/.test(value); }
function httpsUrl(value) {
  try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password && !u.hash && !u.search && u.href.length <= 2000; }
  catch { return false; }
}
function safeFile(path) {
  if (existsSync(path) && (!lstatSync(path).isFile() || lstatSync(path).isSymbolicLink())) fail('integration_storage_invalid', 500);
}
function wahaConfig(input = {}) {
  if (!object(input)) fail('waha_configuration_invalid');
  const config = {};
  for (const key of ['baseUrl', 'apiKey', 'secret', 'session', 'webhookUrl']) {
    if (input[key] !== undefined) {
      if (typeof input[key] !== 'string' || input[key].length > 8000 || /[\x00-\x1f\x7f]/.test(input[key])) fail('waha_configuration_invalid');
      config[key] = input[key];
    }
  }
  if (config.baseUrl) {
    try { const u = new URL(config.baseUrl); if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.search || u.hash) throw 0; }
    catch { fail('waha_configuration_invalid'); }
  }
  config.session ||= 'default';
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(config.session)) fail('waha_configuration_invalid');
  return config;
}
function metaConfig(input, previous = {}) {
  if (!object(input) || Object.keys(input).some(key => !META_FIELDS.has(key))) fail('meta_configuration_invalid');
  const config = { graphVersion: 'v27.0', ...previous };
  for (const [key, value] of Object.entries(input)) {
    if (typeof value !== 'string' || value.length > (SECRET_FIELDS.has(key) ? 16000 : 2000) || /[\x00-\x1f\x7f]/.test(value)) fail('meta_configuration_invalid');
    // Empty password controls retain saved secrets; no secret is sent back to the browser.
    if (!value && SECRET_FIELDS.has(key) && config[key]) continue;
    config[key] = value.trim();
  }
  for (const key of ['phoneNumberId', 'appId', 'wabaId']) if (config[key] && !safeId(config[key])) fail('meta_configuration_invalid');
  if (config.graphVersion && !/^v[1-9]\d?\.0$/.test(config.graphVersion)) fail('meta_configuration_invalid');
  if (config.webhookUrl && !httpsUrl(config.webhookUrl)) fail('meta_webhook_https_required');
  if (Buffer.byteLength(JSON.stringify(config)) > MAX_CONFIG) fail('meta_configuration_invalid');
  return config;
}
const completeMeta = config => ['token', 'phoneNumberId', 'appId', 'appSecret', 'verifyToken', 'wabaId', 'webhookUrl'].every(key => typeof config?.[key] === 'string' && config[key].length > 0);
const checkNames = ['identityVerified', 'scopesVerified', 'subscribed', 'webhookVerified', 'phoneReady'];
function validationSnapshot(result, revision, handshakeRevision, config, at) {
  const checks = Object.fromEntries(checkNames.map(key => [key, result?.[key] === true]));
  checks.localHandshake = handshakeRevision === revision;
  checks.https = httpsUrl(config.webhookUrl);
  const codes = Array.isArray(result?.issues) ? result.issues : (Array.isArray(result?.pendingCodes) ? result.pendingCodes : []);
  // Provider-supplied strings must be fixed symbolic codes, never upstream errors or credentials.
  const pendingCodes = [...new Set(codes.map(code => VALIDATION_CODES.has(code) ? code : 'provider_validation_failed'))];
  if (!checks.localHandshake) pendingCodes.push('meta_local_handshake_required');
  if (!checks.https) pendingCodes.push('meta_webhook_https_required');
  const ready = result?.ready === true && Object.values(checks).every(Boolean) && pendingCodes.length === 0;
  if (!ready && !pendingCodes.length) pendingCodes.push('provider_validation_failed');
  return { ready, checkedAt: at, revision, checks, pendingCodes: [...new Set(pendingCodes)] };
}

/** Private integration configuration and serialized cutovers. No engine/customer data is stored here. */
export function createIntegrationStore({ dataDir, initialProvider = 'mock', wahaConfig: initialWaha = {}, wahaManaged = false, metaFactory, wahaFactory, hostBridge, now = () => Date.now() } = {}) {
  if (!dataDir || !PROVIDERS.has(initialProvider) || typeof now !== 'function') fail('integration_configuration_invalid');
  const dir = resolve(dataDir);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
  const keyPath = join(dir, 'integrations.key'), dbPath = join(dir, 'integrations.sqlite');
  safeFile(keyPath); safeFile(dbPath);
  // A lost key is a restore problem. Never silently generate a key over an existing vault.
  if (!existsSync(keyPath)) {
    if (existsSync(dbPath)) fail('integration_key_missing', 500);
    try { writeFileSync(keyPath, randomBytes(32), { mode: 0o600, flag: 'wx' }); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
  }
  safeFile(keyPath);
  const key = readFileSync(keyPath);
  if (key.length !== 32) fail('integration_key_invalid', 500);
  chmodSync(keyPath, 0o600);
  const db = new DatabaseSync(dbPath);
  chmodSync(dbPath, 0o600);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS integration_vault(id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL)');
  function seal(value) {
    const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from('Zigue integrations v1'));
    const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
    return JSON.stringify({ version: 1, iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: ciphertext.toString('base64') });
  }
  function unseal(value) {
    try {
      const item = JSON.parse(value);
      if (item.version !== 1) throw 0;
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(item.iv, 'base64'));
      decipher.setAAD(Buffer.from('Zigue integrations v1'));
      decipher.setAuthTag(Buffer.from(item.tag, 'base64'));
      const result = JSON.parse(Buffer.concat([decipher.update(Buffer.from(item.data, 'base64')), decipher.final()]).toString('utf8'));
      if (result.version !== 1 || !PROVIDERS.has(result.activeProvider) || !Number.isSafeInteger(result.epoch)) throw 0;
      return result;
    } catch { fail('integration_storage_unreadable', 500); }
  }
  const row = db.prepare('SELECT value FROM integration_vault WHERE id=1').get();
  let state;
  try {
    if (!row && initialProvider === 'meta') fail('meta_validation_required', 409);
    state = row ? unseal(row.value) : {
      version: 1, activeProvider: initialProvider, epoch: 1, revision: 1,
      waha: { config: wahaConfig(initialWaha), managed: wahaManaged === true },
      meta: { config: { graphVersion: 'v27.0' }, revision: 0, handshakeRevision: null, validation: null, confirmationRevision: null, activeConfig: null, activationReceipt: null },
      cleanup: { status: 'none', managed: false }, updatedAt: new Date(now()).toISOString()
    };
    if (!row) db.prepare('INSERT INTO integration_vault VALUES(1,?)').run(seal(state));
  } catch (error) { db.close(); throw error; }
  const lockContext = new AsyncLocalStorage(), lockToken = {};
  let tail = Promise.resolve(), closing = false, closePromise;
  function runExclusive(fn) {
    if (typeof fn !== 'function') return Promise.reject(new TypeError('Expected a function.'));
    if (lockContext.getStore() === lockToken) return Promise.resolve().then(fn);
    if (closing) return Promise.reject(Object.assign(new Error('integration_store_closed'), { code: 'integration_store_closed' }));
    const work = tail.then(() => lockContext.run(lockToken, fn));
    tail = work.catch(() => {});
    return work;
  }
  function persist(next) {
    next.updatedAt = new Date(now()).toISOString();
    db.prepare('UPDATE integration_vault SET value=? WHERE id=1').run(seal(next));
    state = next;
  }
  function status() {
    const m = state.meta, c = m.config;
    return clone({
      activeProvider: state.activeProvider, epoch: state.epoch, revision: state.revision, updatedAt: state.updatedAt,
      meta: { configured: completeMeta(c), hasToken: !!c.token, hasAppSecret: !!c.appSecret, hasVerifyToken: !!c.verifyToken,
        phoneNumberId: c.phoneNumberId || '', appId: c.appId || '', wabaId: c.wabaId || '', graphVersion: c.graphVersion || 'v27.0', webhookUrl: c.webhookUrl || '',
        revision: m.revision, handshakeVerified: m.handshakeRevision === m.revision && m.revision > 0,
        validation: m.validation, confirmationRevision: m.confirmationRevision },
      waha: { configured: !!(state.waha.config.baseUrl && state.waha.config.apiKey && state.waha.config.secret), managed: state.waha.managed, session: state.waha.config.session, baseUrl: state.waha.config.baseUrl || '' },
      cleanup: state.cleanup
    });
  }
  function makeMeta(config) {
    if (typeof metaFactory !== 'function') fail('meta_adapter_unavailable', 503);
    try { return metaFactory(clone(config)); } catch { fail('meta_configuration_invalid'); }
  }
  async function performValidation() {
    const next = clone(state), m = next.meta;
    let result;
    try {
      if (!completeMeta(m.config)) result = { ready: false, issues: ['meta_configuration_incomplete'] };
      else result = await makeMeta(m.config).validateConfiguration({ webhookUrl: m.config.webhookUrl });
    } catch { result = { ready: false, issues: ['provider_validation_failed'] }; }
    m.validation = validationSnapshot(result, m.revision, m.handshakeRevision, m.config, new Date(now()).toISOString());
    m.confirmationRevision = m.validation.ready ? randomUUID() : null;
    persist(next);
    return m.validation;
  }
  async function retryCleanupUnlocked() {
    if (state.activeProvider !== 'meta' || !['pending', 'failed', 'manual'].includes(state.cleanup.status)) return status();
    const next = clone(state), cleanup = next.cleanup;
    if (!next.waha.managed) {
      cleanup.status = 'external'; cleanup.managed = false; cleanup.code = 'external_waha_unchanged'; persist(next); return status();
    }
    if (!hostBridge || typeof hostBridge.removeWaha !== 'function') {
      cleanup.status = 'manual'; cleanup.code = 'host_bridge_unconfigured'; persist(next); return status();
    }
    let result;
    try { result = await hostBridge.removeWaha({ operationId: cleanup.operationId, validatedAt: cleanup.validatedAt, provider: 'meta' }); }
    catch { result = { status: 'pending', managed: true }; }
    // Only an affirmative managed response can mean that this installation's sidecar was removed.
    if (result?.managed === true && result.status === 'removed') { cleanup.status = 'removed'; cleanup.code = null; }
    else if (result?.managed === false || result?.status === 'manual') { cleanup.status = 'manual'; cleanup.code = 'managed_sidecar_action_required'; }
    else { cleanup.status = result?.status === 'failed' ? 'failed' : 'pending'; cleanup.code = 'managed_sidecar_cleanup_pending'; }
    cleanup.checkedAt = new Date(now()).toISOString();
    persist(next);
    return status();
  }
  return {
    status,
    active: () => state.activeProvider,
    epoch: () => state.epoch,
    runExclusive,
    privateConfig(provider = state.activeProvider, { draft = false } = {}) {
      if (!PROVIDERS.has(provider)) fail('integration_provider_invalid');
      if (provider === 'meta') return clone(draft ? state.meta.config : state.meta.activeConfig || state.meta.config);
      if (provider === 'waha') return clone(state.waha.config);
      return {};
    },
    saveMetaDraft(input) { return runExclusive(() => {
      const config = metaConfig(input, state.meta.config);
      if (JSON.stringify(config) === JSON.stringify(state.meta.config)) return status();
      const next = clone(state); next.meta.config = config; next.meta.revision += 1; next.revision += 1;
      next.meta.validation = null; next.meta.confirmationRevision = null; next.meta.handshakeRevision = null;
      persist(next); return status();
    }); },
    recordMetaWebhookVerified({ revision } = {}) { return runExclusive(() => {
      if (revision !== state.meta.revision || revision < 1) fail('meta_configuration_changed', 409);
      const next = clone(state); next.meta.handshakeRevision = revision; persist(next); return status();
    }); },
    validateMeta() { return runExclusive(async () => { await performValidation(); return status(); }); },
    subscribeMeta({ confirm = false } = {}) { return runExclusive(async () => {
      if (confirm !== true) fail('integration_confirmation_required', 409);
      if (!completeMeta(state.meta.config) || !httpsUrl(state.meta.config.webhookUrl)) fail('meta_configuration_incomplete');
      let result;
      try {
        const adapter = makeMeta(state.meta.config);
        if (typeof adapter.subscribeWebhook !== 'function') fail('meta_subscription_unavailable', 503);
        result = await adapter.subscribeWebhook({ confirm: true, webhookUrl: state.meta.config.webhookUrl });
      } catch { fail('meta_subscription_failed', 502); }
      if (result?.success !== true && result?.subscribed !== true) fail('meta_subscription_failed', 502);
      // Subscription alone is never activation or proof of a working callback.
      await performValidation(); return status();
    }); },
    activateMeta({ confirm = false, confirmationRevision } = {}) { return runExclusive(async () => {
      if (confirm !== true || typeof confirmationRevision !== 'string') fail('integration_confirmation_required', 409);
      if (state.activeProvider === 'meta' && state.meta.activationReceipt?.confirmationRevision === confirmationRevision) return status();
      const checked = state.meta.validation;
      if (!checked?.ready || checked.revision !== state.meta.revision || !state.meta.confirmationRevision || confirmationRevision !== state.meta.confirmationRevision) fail('meta_validation_required', 409);
      if (now() - Date.parse(checked.checkedAt) > VALIDATION_TTL || now() < Date.parse(checked.checkedAt)) fail('meta_validation_expired', 409);
      // Recheck the provider while the dispatch/cutover lock is held. Failure keeps WAHA active.
      await performValidation();
      if (!state.meta.validation?.ready) fail('meta_validation_required', 409);
      const next = clone(state), previous = next.activeProvider;
      next.activeProvider = 'meta'; next.epoch += 1; next.revision += 1;
      next.meta.activeConfig = clone(next.meta.config);
      next.meta.activationReceipt = { confirmationRevision, revision: next.meta.revision, epoch: next.epoch };
      next.meta.confirmationRevision = confirmationRevision;
      if (previous === 'waha') {
        next.cleanup = next.waha.managed ? { status: 'pending', managed: true, operationId: randomUUID(), validatedAt: next.meta.validation.checkedAt } : { status: 'external', managed: false, code: 'external_waha_unchanged' };
      } else if (previous !== 'meta') next.cleanup = { status: 'none', managed: false };
      // Revalidating or rotating Meta credentials must not hide a pending WAHA cleanup.
      persist(next);
      return retryCleanupUnlocked();
    }); },
    prepareWaha({ confirmOwnership = false } = {}) { return runExclusive(async () => {
      if (confirmOwnership !== true) fail('waha_ownership_confirmation_required', 409);
      if (!state.waha.config.baseUrl || !state.waha.config.apiKey) fail('waha_configuration_incomplete');
      if (state.waha.managed) {
        if (!hostBridge?.ensureWaha) fail('waha_host_action_required', 409);
        let result; try { result = await hostBridge.ensureWaha({ operationId: randomUUID(), validatedAt: new Date(now()).toISOString(), provider: 'waha' }); } catch { fail('waha_host_action_pending', 503); }
        if (result?.managed !== true || !['present', 'started'].includes(result.status)) fail('waha_host_action_pending', 503);
      }
      return status();
    }); },
    activateWaha({ confirm = false, confirmOwnership = false } = {}) { return runExclusive(async () => {
      if (confirm !== true) fail('integration_confirmation_required', 409);
      if (confirmOwnership !== true) fail('waha_ownership_confirmation_required', 409);
      if (state.activeProvider === 'waha') return status();
      if (!state.waha.config.baseUrl || !state.waha.config.apiKey || !state.waha.config.secret) fail('waha_configuration_incomplete');
      let session;
      try { if (!wahaFactory) fail('waha_adapter_unavailable', 503); session = await wahaFactory(clone(state.waha.config)).getSession(); }
      catch { fail('waha_session_not_ready', 409); }
      if (session?.status !== 'WORKING') fail('waha_session_not_ready', 409);
      const next = clone(state); next.activeProvider = 'waha'; next.epoch += 1; next.revision += 1;
      next.cleanup = { status: 'none', managed: false }; next.meta.confirmationRevision = null;
      persist(next); return status();
    }); },
    retryCleanup() { return runExclusive(retryCleanupUnlocked); },
    close() {
      if (closePromise) return closePromise;
      closing = true;
      closePromise = tail.then(() => { key.fill(0); db.close(); });
      return closePromise;
    }
  };
}
