import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDocs } from '../scripts/check-docs.mjs';

test('EN/PT documentation has reciprocal links, valid local anchors and equivalent commands', () => {
  const result = checkDocs();
  assert(result.pairs >= 18);
  assert.deepEqual(result.failures, []);
});
