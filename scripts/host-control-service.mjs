#!/usr/bin/env node
// Optional Linux host boundary. No shell, generic command endpoint, Docker socket in the app, or volume deletion.
import { createServer } from 'node:http';
import { createConnection } from 'node:net';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHmac, createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, renameSync, lstatSync, realpathSync, existsSync, unlinkSync, chmodSync, chownSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const exec = promisify(execFile);
const fail = code => { const e = new Error(code); e.code = code; throw e; };
const digest = text => createHash('sha256').update(text).digest('hex');
const managedLabels = { 'io.zigue.managed': 'true', 'io.zigue.role': 'whatsapp-sidecar', 'io.zigue.manager': 'host-v1' };
export function assertRootTrusted(path) {
  const absolute = resolve(path);
  if (realpathSync(absolute) !== absolute) fail('UNTRUSTED_SYMLINK');
  let current = absolute;
  for (;;) {
    const stat = lstatSync(current);
    if (stat.uid !== 0 || (stat.mode & 0o022)) fail('UNTRUSTED_PATH_PERMISSIONS');
    if (current === dirname(current)) break;
    current = dirname(current);
  }
  return absolute;
}
function configCheck(config, testMode) {
  const keys = ['project', 'composeFile', 'envFile', 'socketPath', 'keyFile', 'stateDir', 'dockerBinary', 'groupId'];
  if (!config || keys.some(k => config[k] === undefined) || Object.keys(config).some(k => !keys.includes(k))) fail('INVALID_HOST_CONFIG');
  if (config.project !== 'zigue' && !(testMode && /^zigue-host-fixture-[a-z0-9-]+$/.test(config.project))) fail('INVALID_MANAGED_PROJECT');
  if (!Number.isInteger(config.groupId) || config.groupId < 0) fail('INVALID_SOCKET_GROUP');
  for (const key of ['composeFile', 'envFile', 'socketPath', 'keyFile', 'stateDir', 'dockerBinary']) if (!String(config[key]).startsWith('/')) fail('ABSOLUTE_PATH_REQUIRED');
  if (!testMode) {
    if (process.getuid?.() !== 0 || process.platform !== 'linux') fail('LINUX_ROOT_SERVICE_REQUIRED');
    for (const key of ['composeFile', 'envFile', 'keyFile', 'dockerBinary', 'stateDir']) assertRootTrusted(config[key]);
    assertRootTrusted(dirname(config.socketPath));
    if (lstatSync(config.envFile).mode & 0o077) fail('PRIVATE_ENV_REQUIRED');
    const keyStat = lstatSync(config.keyFile);
    if ((keyStat.mode & 0o007) || keyStat.gid !== config.groupId) fail('PRIVATE_GROUP_KEY_REQUIRED');
  }
}
export function createHostManager(config, { testMode = false, execute } = {}) {
  configCheck(config, testMode);
  const dockerConfig = join(config.stateDir, 'docker-client');
  mkdirSync(dockerConfig, { recursive: true, mode: 0o700 });
  const docker = execute || (async args => {
    const r = await exec(config.dockerBinary, args, {
      cwd: dirname(config.composeFile), timeout: 45000, maxBuffer: 2 * 1024 * 1024,
      env: { PATH: '/usr/local/bin:/usr/bin:/bin', DOCKER_HOST: 'unix:///var/run/docker.sock', DOCKER_CONFIG: dockerConfig }
    });
    return r.stdout.trim();
  });
  mkdirSync(config.stateDir, { recursive: true, mode: 0o700 });
  const ledgerPath = join(config.stateDir, 'operations.json');
  let ledger = existsSync(ledgerPath) ? JSON.parse(readFileSync(ledgerPath, 'utf8')) : {};
  let tail = Promise.resolve();
  const compose = ['compose', '--file', config.composeFile, '--env-file', config.envFile, '--project-name', config.project];
  async function expectedService() {
    if (!testMode) { assertRootTrusted(config.composeFile); assertRootTrusted(config.envFile); }
    const parsed = JSON.parse(await docker([...compose, 'config', '--format', 'json']));
    const service = parsed.services?.waha;
    if (!service || service.ports?.length || Object.entries(managedLabels).some(([key, value]) => service.labels?.[key] !== value)) fail('UNTRUSTED_SERVICE_CONFIG');
    if (!testMode && !/^devlikeapro\/waha:[a-zA-Z0-9.-]+@sha256:[a-f0-9]{64}$/.test(service.image || '')) fail('UPSTREAM_PIN_REQUIRED');
    return service;
  }
  async function findOwned(service) {
    const list = await docker(['container', 'ls', '--all', '--filter', 'label=com.docker.compose.project=' + config.project, '--filter', 'label=com.docker.compose.service=waha', '--format', '{{.ID}}']);
    const ids = String(list).trim().split(/\s+/).filter(Boolean);
    if (ids.some(id => !/^[a-f0-9]{12,64}$/.test(id)) || ids.length > 1) fail('AMBIGUOUS_MANAGED_SERVICE');
    if (!ids.length) return null;
    const [info] = JSON.parse(await docker(['container', 'inspect', ids[0]]));
    const labels = info?.Config?.Labels || {};
    if (labels['com.docker.compose.project'] !== config.project || labels['com.docker.compose.service'] !== 'waha' || labels['com.docker.compose.oneoff']?.toLowerCase() === 'true' || Object.entries(managedLabels).some(([key, value]) => labels[key] !== value)) fail('UNOWNED_SIDECAR');
    const files = String(labels['com.docker.compose.project.config_files'] || '').split(',').map(f => f.trim());
    const allowedOverride = join(dirname(config.composeFile), 'compose.host.yaml');
    if (!files.includes(config.composeFile) || files.some(f => f !== config.composeFile && f !== allowedOverride)) fail('UNOWNED_CONFIG_PATH');
    if (!testMode) for (const file of files) assertRootTrusted(file);
    if (info.Config.Image !== service.image) fail('UNOWNED_IMAGE');
    return { id: ids[0], running: info.State?.Running === true };
  }
  async function perform(input) {
    const { operation, operationId, provider, validatedAt } = input;
    if (!['remove-waha', 'ensure-waha'].includes(operation) || !/^[A-Za-z0-9_-]{8,120}$/.test(operationId || '')) fail('INVALID_OPERATION');
    if (Object.keys(input).some(k => !['operation', 'operationId', 'provider', 'validatedAt'].includes(k))) fail('UNKNOWN_OPERATION_FIELDS');
    if (operation === 'remove-waha' && (provider !== 'meta' || typeof validatedAt !== 'string' || !Number.isFinite(Date.parse(validatedAt)) || Date.parse(validatedAt) > Date.now() + 60000)) fail('VALIDATED_META_REQUIRED');
    if (operation === 'ensure-waha' && provider !== 'waha') fail('WAHA_SELECTION_REQUIRED');
    const fingerprint = digest(JSON.stringify({ operation, provider, validatedAt }));
    if (ledger[operationId] && ledger[operationId].fingerprint !== fingerprint) fail('OPERATION_ID_REUSED');
    const service = await expectedService();
    let owned = await findOwned(service);
    if (operation === 'remove-waha' && owned) {
      if (owned.running) await docker(['container', 'stop', '--time', '10', owned.id]);
      // Deliberately no --volumes, --force, image removal, or project down.
      await docker(['container', 'rm', owned.id]);
      owned = await findOwned(service);
      if (owned) fail('REMOVAL_NOT_CONFIRMED');
    }
    if (operation === 'ensure-waha' && !owned?.running) {
      // Image was installed by the trusted initial Compose installation; control requests never pull/build.
      await docker([...compose, 'up', '--detach', '--no-deps', '--no-build', '--pull', 'never', 'waha']);
      owned = await findOwned(service);
      if (!owned?.running) fail('START_NOT_CONFIRMED');
    }
    const result = { status: operation === 'remove-waha' ? 'removed' : 'present', managed: true, operationId };
    ledger[operationId] = { fingerprint, result, at: new Date().toISOString() };
    const entries = Object.entries(ledger);
    if (entries.length > 1000) ledger = Object.fromEntries(entries.slice(-1000));
    const temp = ledgerPath + '.tmp';
    writeFileSync(temp, JSON.stringify(ledger), { mode: 0o600 });
    renameSync(temp, ledgerPath);
    return result;
  }
  return {
    run(input) {
      const task = tail.then(() => perform(input));
      tail = task.catch(() => {});
      return task;
    }
  };
}
export function createControlServer({ manager, key, now = () => Date.now() }) {
  if (!/^[a-f0-9]{64}$/.test(key || '')) fail('INVALID_HOST_KEY');
  const nonces = new Map();
  let active = 0;
  const respond = (res, status, value) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(value)); };
  const server = createServer(async (req, res) => {
    let body = Buffer.alloc(0), counted = false;
    try {
      if (req.method !== 'POST' || req.url !== '/v1/waha' || req.headers['content-type'] !== 'application/json') fail('INVALID_REQUEST');
      active++; counted = true;
      if (active > 32) fail('BUSY');
      for await (const chunk of req) { body = Buffer.concat([body, chunk]); if (body.length > 2048) fail('BODY_TOO_LARGE'); }
      const timestamp = req.headers['x-zigue-timestamp'], nonce = req.headers['x-zigue-nonce'], signature = req.headers['x-zigue-signature'];
      if (!/^\d{10}$/.test(timestamp || '') || Math.abs(now() - Number(timestamp) * 1000) > 60000 || !/^[a-f0-9]{32}$/.test(nonce || '') || !/^[a-f0-9]{64}$/.test(signature || '')) fail('UNAUTHENTICATED');
      for (const [id, expires] of nonces) if (expires < now()) nonces.delete(id);
      if (nonces.has(nonce) || nonces.size > 1000) fail('REPLAY_REJECTED');
      const expected = createHmac('sha256', key).update(timestamp + '\n' + nonce + '\n' + body.toString('utf8')).digest();
      if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) fail('UNAUTHENTICATED');
      nonces.set(nonce, now() + 300000);
      const input = JSON.parse(body.toString('utf8'));
      const result = await manager.run(input);
      respond(res, 200, result);
    } catch (error) {
      let operationId;
      try { operationId = JSON.parse(body.toString()).operationId; } catch {}
      const code = ['UNOWNED_SIDECAR', 'UNOWNED_CONFIG_PATH', 'UNOWNED_IMAGE', 'AMBIGUOUS_MANAGED_SERVICE', 'UNTRUSTED_SERVICE_CONFIG', 'UNTRUSTED_PATH_PERMISSIONS', 'OPERATION_ID_REUSED', 'VALIDATED_META_REQUIRED', 'WAHA_SELECTION_REQUIRED', 'INVALID_OPERATION', 'UNKNOWN_OPERATION_FIELDS', 'UPSTREAM_PIN_REQUIRED'].includes(error.code) ? error.code : 'HOST_OPERATION_REJECTED';
      respond(res, 200, { status: 'failed', managed: false, operationId, code });
    } finally { if (counted) active--; }
  });
  server.requestTimeout = 10000;
  server.headersTimeout = 5000;
  return server;
}
export async function startHostControl(configPath) {
  assertRootTrusted(configPath);
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  const manager = createHostManager(config);
  const key = readFileSync(config.keyFile, 'utf8').trim();
  if (existsSync(config.socketPath)) {
    const stat = lstatSync(config.socketPath);
    if (!stat.isSocket() || stat.uid !== 0) fail('UNTRUSTED_SOCKET');
    await new Promise((ok, no) => {
      const probe = createConnection(config.socketPath);
      probe.once('connect', () => { probe.destroy(); no(Object.assign(new Error('HOST_ALREADY_RUNNING'), { code: 'HOST_ALREADY_RUNNING' })); });
      probe.once('error', error => { if (error.code === 'ECONNREFUSED') { unlinkSync(config.socketPath); ok(); } else no(error); });
    });
  }
  const server = createControlServer({ manager, key });
  await new Promise((ok, no) => { server.once('error', no); server.listen(config.socketPath, ok); });
  chmodSync(config.socketPath, 0o660);
  chownSync(config.socketPath, 0, config.groupId);
  return { server, config };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length !== 2 || args[0] !== '--config') fail('USE_CONFIG_FILE');
  const { server, config } = await startHostControl(args[1]);
  console.log('Zigue narrow host control ready.');
  const close = () => server.close(() => { if (existsSync(config.socketPath)) unlinkSync(config.socketPath); process.exit(0); });
  process.on('SIGTERM', close); process.on('SIGINT', close);
}
