import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

test('Compose publishes the app through a bridge while the provider stays internal', t => {
  const available = spawnSync('docker', ['compose', 'version', '--short'], { encoding: 'utf8' });
  if (available.error || available.status !== 0) return t.skip('Docker Compose CLI is needed to resolve this configuration; no daemon is used.');
  const raw = execFileSync('docker', [
    'compose', '--file', 'compose.yaml', '--env-file', '/dev/null', '--project-name', 'zigue-config-test',
    '--profile', 'waha', 'config', '--format', 'json'
  ], {
    cwd: resolve('.'),
    encoding: 'utf8',
    env: {
      ...process.env,
      COMPOSE_PROFILES: '',
      PORT: '3222',
      PUBLIC_ORIGIN: 'http://127.0.0.1:3222',
      PROVIDER: 'mock',
      WEBHOOK_SECRET: 'synthetic-config-validation-placeholder-000000',
      WAHA_API_KEY: '',
      WAHA_IMAGE: 'devlikeapro/waha:latest-2026.11.1@sha256:10269d02a020472ca6ed6d58a3a7c3a67cae6a551bb45ebdfe3492077121feaf'
    }
  });
  const config = JSON.parse(raw), app = config.services.app, provider = config.services.waha;
  assert.equal(config.networks.frontend.driver, 'bridge');
  assert.notEqual(config.networks.frontend.internal, true);
  assert.equal(config.networks.backend.internal, true);
  assert.deepEqual(Object.keys(app.networks).sort(), ['backend', 'frontend']);
  assert.deepEqual(Object.keys(provider.networks).sort(), ['backend', 'waha_egress']);
  assert.equal(config.networks.waha_egress.driver, 'bridge');
  assert.notEqual(config.networks.waha_egress.internal, true);
  assert.equal(app.environment.PROVIDER, 'waha');
  assert.equal(app.environment.WAHA_MANAGED, 'true');
  assert.equal(provider.labels['io.zigue.managed'], 'true');
  assert.equal(app.ports.length, 1);
  assert.equal(app.ports[0].host_ip, '127.0.0.1');
  assert.equal(app.ports[0].target, 3210);
  assert.equal(String(app.ports[0].published), '3222');
  assert.equal((provider.ports || []).length, 0);
  assert.equal(app.read_only, true);
  assert(app.cap_drop.includes('ALL'));
  assert(app.security_opt.includes('no-new-privileges:true'));
  assert(app.healthcheck.test.length > 1);
});

test('mock override disables Core by default and optional host integration exposes no Docker socket', t => {
  const available = spawnSync('docker', ['compose', 'version', '--short'], { encoding: 'utf8' });
  if (available.error || available.status !== 0) return t.skip('Docker Compose CLI is needed for this static configuration check.');
  const env = { ...process.env, COMPOSE_PROFILES: '', PORT: '3222', PUBLIC_ORIGIN: 'http://127.0.0.1:3222', WEBHOOK_SECRET: 'synthetic-config-validation-placeholder-000000', WAHA_API_KEY: '', ZIGUE_HOST_GID: '12345' };
  const resolved = (extra, profile = []) => JSON.parse(execFileSync('docker', ['compose', '--file', 'compose.yaml', '--file', extra, '--env-file', '/dev/null', ...profile, 'config', '--format', 'json'], { encoding: 'utf8', cwd: resolve('.'), env }));
  const mock = resolved('compose.mock.yaml', ['--profile', 'disabled-waha']);
  assert.equal(mock.services.app.environment.PROVIDER, 'mock');
  assert.equal(mock.services.app.environment.WAHA_MANAGED, 'false');
  assert(mock.services.waha.profiles.includes('disabled-waha'));
  assert(!mock.services.app.depends_on?.waha);
  const managed = resolved('compose.host.yaml');
  const app = managed.services.app;
  assert(app.group_add.includes('12345'));
  const socket = app.volumes.find(v => v.target === '/run/zigue-host');
  const key = app.volumes.find(v => v.target === '/run/zigue-host-key');
  assert.equal(socket.type, 'bind'); assert.equal(socket.source, '/run/zigue-host'); assert.equal(socket.read_only, true);
  assert.equal(key.source, '/etc/zigue-host/client'); assert.equal(key.read_only, true);
  assert(!app.volumes.some(v => /docker\.sock/.test(v.source || '') || /docker\.sock/.test(v.target)));
});
