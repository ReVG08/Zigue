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
      WAHA_IMAGE: 'devlikeapro/waha:arm-2026.6.1@sha256:fad6ecc36d5bbe1376773882f3ced5c73aff92883bf8785bc4656af3f4fd6a92'
    }
  });
  const config = JSON.parse(raw), app = config.services.app, provider = config.services.waha;
  assert.equal(config.networks.frontend.driver, 'bridge');
  assert.notEqual(config.networks.frontend.internal, true);
  assert.equal(config.networks.backend.internal, true);
  assert.deepEqual(Object.keys(app.networks).sort(), ['backend', 'frontend']);
  assert.deepEqual(Object.keys(provider.networks), ['backend']);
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
