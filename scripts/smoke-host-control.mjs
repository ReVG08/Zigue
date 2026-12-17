#!/usr/bin/env node
// CI-only Docker fixture: no WAHA session, personal data, image deletion, or existing project.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { once } from 'node:events';
import { createHostManager, createControlServer } from './host-control-service.mjs';
import { createHostBridgeClient } from '../src/host-bridge-client.js';
const exec = promisify(execFile);
const project = 'zigue-host-fixture-' + randomBytes(4).toString('hex');
const out = resolve('.artifacts/host-control-smoke'); mkdirSync(out, { recursive: true });
const dir = mkdtempSync(join(out, 'run-')), socketDir = mkdtempSync('/tmp/zigue-host-ci-');
const composeFile = join(dir, 'compose.yaml'), envFile = join(dir, 'empty.env'), stateDir = join(dir, 'receipts'), keyFile = join(dir, 'key'), socketPath = join(socketDir, 'control.sock');
const key = randomBytes(32).toString('hex');
writeFileSync(keyFile, key, { mode: 0o600 }); writeFileSync(envFile, '', { mode: 0o600 }); mkdirSync(stateDir);
writeFileSync(composeFile, [
  'services:',
  '  waha:',
  '    image: zigue-host-fixture:ci',
  '    command: ["node", "-e", "setInterval(()=>{},1000)"]',
  '    labels:',
  '      io.zigue.managed: "true"',
  '      io.zigue.role: whatsapp-sidecar',
  '      io.zigue.manager: host-v1',
  '    volumes: ["sessions:/app/data"]',
  '  unrelated:',
  '    image: zigue-host-fixture:ci',
  '    command: ["node", "-e", "setInterval(()=>{},1000)"]',
  'volumes:',
  '  sessions:'
].join('\n'));
const dockerBinary = (await exec('which', ['docker'])).stdout.trim();
const docker = async args => (await exec(dockerBinary, args, { timeout: 120000, maxBuffer: 1024 * 1024 })).stdout.trim();
const compose = ['compose', '--file', composeFile, '--env-file', envFile, '--project-name', project];
let created = false, server;
const config = { project, composeFile, envFile, stateDir, socketPath, keyFile, dockerBinary, groupId: process.getgid?.() || 0 };
const start = async () => {
  server = createControlServer({ manager: createHostManager(config, { testMode: true }), key });
  server.listen(socketPath); await once(server, 'listening');
};
try {
  assert.equal(await docker(['container', 'ls', '--all', '--filter', 'label=com.docker.compose.project=' + project, '--quiet']), '');
  created = true; await docker([...compose, 'up', '--detach', '--no-build']);
  const original = await docker([...compose, 'ps', '--quiet', 'waha']);
  const unrelated = await docker([...compose, 'ps', '--quiet', 'unrelated']);
  assert(original && unrelated);
  await docker(['container', 'exec', original, 'node', '-e', "require('fs').writeFileSync('/app/data/synthetic-marker','preserved')"]);
  await start();
  let client = createHostBridgeClient({ socketPath, keyFile, timeoutMs: 60000 });
  const remove = { operationId: 'synthetic-meta-cutover-1', provider: 'meta', validatedAt: new Date().toISOString() };
  assert.equal((await client.removeWaha(remove)).status, 'removed');
  assert.equal(await docker([...compose, 'ps', '--quiet', 'waha']), '');
  await docker(['volume', 'inspect', project + '_sessions', '--format', '{{.Name}}']);
  assert.equal(await docker(['container', 'inspect', unrelated, '--format', '{{.State.Running}}']), 'true');
  await new Promise(ok => server.close(ok)); server = null;
  await start(); // Receipts and same operationId survive a control-service restart.
  client = createHostBridgeClient({ socketPath, keyFile, timeoutMs: 60000 });
  const retriedRemoval = await client.removeWaha(remove);
  assert.equal(retriedRemoval.status, 'removed', 'Retry after control-service restart: ' + JSON.stringify({ status: retriedRemoval.status, managed: retriedRemoval.managed, code: retriedRemoval.code }));
  const ensure = { operationId: 'synthetic-return-waha-1', provider: 'waha' };
  assert.equal((await client.ensureWaha(ensure)).status, 'present');
  const recreated = await docker([...compose, 'ps', '--quiet', 'waha']);
  assert.notEqual(recreated, original);
  assert.equal(await docker(['container', 'exec', recreated, 'node', '-e', "process.stdout.write(require('fs').readFileSync('/app/data/synthetic-marker','utf8'))"]), 'preserved');
  assert.equal((await client.ensureWaha(ensure)).status, 'present');
  assert.equal(await docker([...compose, 'ps', '--quiet', 'waha']), recreated);
  assert.equal(await docker([...compose, 'ps', '--quiet', 'unrelated']), unrelated);
  assert.equal(await docker(['container', 'inspect', unrelated, '--format', '{{.State.Running}}']), 'true');
  console.log('Host-control Docker fixture passed: only owned sidecar removed/recreated; volume and unrelated service preserved; control restart/idempotency passed.');
} finally {
  if (server) await new Promise(ok => server.close(ok));
  // Cleanup is only this newly generated synthetic CI project, never a management operation.
  if (created) await docker([...compose, 'down', '--volumes', '--remove-orphans']);
  rmSync(dir, { recursive: true, force: true }); rmSync(socketDir, { recursive: true, force: true });
}
