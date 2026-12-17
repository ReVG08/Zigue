import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createApp } from '../server.js';
import { smokeBefore, smokeAfter } from '../scripts/smoke-compose.mjs';

const root = resolve('.artifacts/native-compose-protocol');
mkdirSync(root, { recursive: true });
test('release HTTP smoke protocol survives a native restart (not a Docker verification)', { timeout: 60000 }, async () => {
  const dir = mkdtempSync(join(root, 'run-')), dataDir = join(dir, 'private');
  let app = createApp({ dataDir, provider: 'mock' });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const port = app.server.address().port;
  const options = { baseURL: 'http://127.0.0.1:' + port, stateFile: join(dir, 'smoke-state.json') };
  try {
    const before = await smokeBefore(options);
    assert.equal(before.pausedDueMessage, true);
    await app.close();
    app = createApp({ dataDir, provider: 'mock' });
    app.server.listen(port, '127.0.0.1');
    await once(app.server, 'listening');
    const after = await smokeAfter(options);
    assert.equal(after.restartPersistence, true);
    assert.equal(after.dedupAcrossRestart, true);
    assert.equal(after.finalizationFailureKeptOpen, true);
    assert.equal(after.configuredRouteOnce, true);
    assert.equal(after.takeoverSuppressedDueMessage, true);
    assert.equal(after.sessionRevoked, true);
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
test('release smoke refuses a non-loopback target before accessing it', async () => {
  await assert.rejects(smokeBefore({ baseURL: 'https://example.invalid' }), /local HTTP/);
  await assert.rejects(smokeBefore({ baseURL: 'http://example.invalid' }), /non-loopback/);
});
