import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { once } from 'node:events';
import { createHostManager, createControlServer, assertRootTrusted } from '../scripts/host-control-service.mjs';
import { createHostBridgeClient } from '../src/host-bridge-client.js';

const root = resolve('.artifacts/host-tests'); mkdirSync(root, { recursive: true });
const ID = 'a'.repeat(64), IMAGE = 'node:24.21.0-bookworm-slim';
const labels = { 'com.docker.compose.project': 'zigue', 'com.docker.compose.service': 'waha', 'com.docker.compose.project.config_files': '/opt/zigue/compose.yaml', 'io.zigue.managed': 'true', 'io.zigue.role': 'whatsapp-sidecar', 'io.zigue.manager': 'host-v1' };
function fixture() {
  const stateDir = mkdtempSync(join(root, 'state-'));
  const config = { project: 'zigue', composeFile: '/opt/zigue/compose.yaml', envFile: '/opt/zigue/.env', socketPath: '/run/zigue-host/control.sock', keyFile: '/etc/zigue-host/client/key', stateDir, dockerBinary: '/usr/bin/docker', groupId: 1001 };
  const state = { exists: true, running: true, labels: { ...labels }, image: IMAGE, commands: [] };
  const execute = async args => {
    state.commands.push(args);
    if (args.includes('config')) return JSON.stringify({ services: { waha: { image: IMAGE, labels } } });
    if (args[0] === 'container' && args[1] === 'ls') return state.exists ? ID : '';
    if (args[0] === 'container' && args[1] === 'inspect') return JSON.stringify([{ Config: { Labels: state.labels, Image: state.image }, State: { Running: state.running } }]);
    if (args[0] === 'container' && args[1] === 'stop') { assert.equal(args.at(-1), ID); state.running = false; return ID; }
    if (args[0] === 'container' && args[1] === 'rm') { assert.deepEqual(args, ['container', 'rm', ID]); state.exists = false; return ID; }
    if (args.includes('up')) { assert(args.includes('--no-deps')); assert(args.includes('--no-build')); assert.equal(args.at(-1), 'waha'); state.exists = true; state.running = true; return ''; }
    throw Error('Unexpected Docker command');
  };
  const manager = () => createHostManager(config, { testMode: true, execute });
  return { stateDir, config, state, manager };
}
const remove = { operation: 'remove-waha', operationId: 'meta-cutover-test-1', provider: 'meta', validatedAt: '2026-01-01T00:00:00Z' };
test('host control removes only its owned sidecar, preserves volumes, and retries across manager restart', async () => {
  const f = fixture();
  try {
    const result = await f.manager().run(remove);
    assert.equal(result.status, 'removed');
    await f.manager().run(remove);
    assert.equal(f.state.commands.filter(a => a[0] === 'container' && a[1] === 'rm').length, 1);
    assert(!f.state.commands.some(a => a.includes('--volumes') || a.includes('down') || a.includes('prune') || a.includes('--force')));
    const ensured = await f.manager().run({ operation: 'ensure-waha', operationId: 'waha-return-test-1', provider: 'waha' });
    assert.equal(ensured.status, 'present');
    await f.manager().run({ operation: 'ensure-waha', operationId: 'waha-return-test-1', provider: 'waha' });
    assert.equal(f.state.commands.filter(a => a.includes('up')).length, 1);
    await assert.rejects(f.manager().run({ ...remove, operation: 'ensure-waha', provider: 'waha' }), /OPERATION_ID_REUSED/);
  } finally { rmSync(f.stateDir, { recursive: true, force: true }); }
});
test('host control refuses unowned labels, wrong config paths, arbitrary operations and unvalidated removal', async () => {
  for (const change of [{ 'io.zigue.managed': 'false' }, { 'com.docker.compose.project.config_files': '/other/compose.yaml' }]) {
    const f = fixture(); Object.assign(f.state.labels, change);
    try { await assert.rejects(f.manager().run(remove), /UNOWNED/); assert.equal(f.state.commands.some(a => a.includes('stop') || a.includes('rm')), false); }
    finally { rmSync(f.stateDir, { recursive: true, force: true }); }
  }
  const f = fixture();
  try {
    await assert.rejects(f.manager().run({ ...remove, operation: 'exec' }), /INVALID_OPERATION/);
    await assert.rejects(f.manager().run({ ...remove, provider: 'waha' }), /VALIDATED_META_REQUIRED/);
    await assert.rejects(f.manager().run({ ...remove, command: 'docker system prune' }), /UNKNOWN_OPERATION_FIELDS/);
  } finally { rmSync(f.stateDir, { recursive: true, force: true }); }
});
test('Unix socket client authenticates fixed operations and unavailable optional host remains pending/manual', async () => {
  const f = fixture(), socketDir = mkdtempSync('/tmp/zigue-host-'), key = randomBytes(32).toString('hex'), keyFile = join(f.stateDir, 'key'), socketPath = join(socketDir, 'control.sock');
  writeFileSync(keyFile, key, { mode: 0o600 });
  const server = createControlServer({ manager: f.manager(), key });
  server.listen(socketPath); await once(server, 'listening');
  try {
    const client = createHostBridgeClient({ socketPath, keyFile });
    assert.equal((await client.removeWaha({ operationId: remove.operationId, provider: 'meta', validatedAt: remove.validatedAt })).status, 'removed');
    const bad = join(f.stateDir, 'badkey'); writeFileSync(bad, 'f'.repeat(64));
    assert.equal((await createHostBridgeClient({ socketPath, keyFile: bad }).ensureWaha({ operationId: 'bad-signature-1', provider: 'waha' })).status, 'failed');
    assert.equal(f.state.exists, false);
    assert.equal((await createHostBridgeClient({ socketPath: '', keyFile: '' }).removeWaha(remove)).status, 'manual');
  } finally {
    await new Promise(ok => server.close(ok));
    assert.equal((await createHostBridgeClient({ socketPath, keyFile }).ensureWaha({ operationId: 'socket-offline-1', provider: 'waha' })).status, 'pending');
    rmSync(socketDir, { recursive: true, force: true }); rmSync(f.stateDir, { recursive: true, force: true });
  }
});
test('production host manager rejects writable/non-root deployment paths', () => {
  if (process.getuid?.() === 0) return;
  assert.throws(() => assertRootTrusted(import.meta.dirname), /UNTRUSTED_PATH_PERMISSIONS/);
});

test('host control rejects stale signatures and nonce replay before executing an operation', async () => {
  const { request } = await import('node:http');
  const { createHmac } = await import('node:crypto');
  const socketDir = mkdtempSync('/tmp/zigue-host-'), socketPath = join(socketDir, 'auth.sock'), key = randomBytes(32).toString('hex');
  let calls = 0;
  const manager = { run: async input => { calls++; return { status: 'removed', managed: true, operationId: input.operationId }; } };
  const server = createControlServer({ manager, key });
  server.listen(socketPath); await once(server, 'listening');
  const send = timestamp => new Promise((ok, no) => {
    const body = JSON.stringify(remove), nonce = 'a'.repeat(32);
    const signature = createHmac('sha256', key).update(timestamp + '\n' + nonce + '\n' + body).digest('hex');
    const req = request({ socketPath, method: 'POST', path: '/v1/waha', headers: { 'Content-Type': 'application/json', 'X-Zigue-Timestamp': timestamp, 'X-Zigue-Nonce': nonce, 'X-Zigue-Signature': signature } }, res => {
      const chunks = []; res.on('data', c => chunks.push(c)); res.on('end', () => ok(JSON.parse(Buffer.concat(chunks).toString())));
    });
    req.on('error', no); req.end(body);
  });
  try {
    assert.equal((await send(String(Math.floor(Date.now() / 1000) - 120))).status, 'failed');
    assert.equal(calls, 0);
    const timestamp = String(Math.floor(Date.now() / 1000));
    assert.equal((await send(timestamp)).status, 'removed');
    assert.equal((await send(timestamp)).status, 'failed');
    assert.equal(calls, 1);
  } finally { await new Promise(ok => server.close(ok)); rmSync(socketDir, { recursive: true, force: true }); }
});

test('Unix control connection is fresh after the service socket restarts', async () => {
  const dir = mkdtempSync(join(root, 'restart-')), socketDir = mkdtempSync('/tmp/zigue-host-');
  const socketPath = join(socketDir, 'restart.sock'), keyFile = join(dir, 'key'), key = randomBytes(32).toString('hex');
  writeFileSync(keyFile, key, { mode: 0o600 });
  const manager = { run: async input => ({ status: 'removed', managed: true, operationId: input.operationId }) };
  let server;
  const start = async () => { server = createControlServer({ manager, key }); server.listen(socketPath); await once(server, 'listening'); };
  try {
    await start();
    const args = { operationId: 'restart-transport-test-1', provider: 'meta', validatedAt: new Date().toISOString() };
    const client = createHostBridgeClient({ socketPath, keyFile });
    assert.equal((await client.removeWaha(args)).status, 'removed');
    await new Promise(ok => server.close(ok));
    await start();
    // Both the same client and a newly constructed client must avoid the old daemon's pooled socket.
    assert.equal((await createHostBridgeClient({ socketPath, keyFile }).removeWaha(args)).status, 'removed');
    assert.equal((await client.removeWaha(args)).status, 'removed');
  } finally {
    if (server) await new Promise(ok => server.close(ok));
    rmSync(socketDir, { recursive: true, force: true }); rmSync(dir, { recursive: true, force: true });
  }
});
