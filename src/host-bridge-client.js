import { request } from 'node:http';
import { readFileSync } from 'node:fs';
import { createHmac, randomBytes } from 'node:crypto';

/** Only the integration store may call this after its provider validation/confirmation transaction. */
export function createHostBridgeClient({
  socketPath = process.env.ZIGUE_HOST_SOCKET,
  keyFile = process.env.ZIGUE_HOST_KEY_FILE,
  timeoutMs = 15000
} = {}) {
  async function operate(operation, input = {}) {
    const operationId = input.operationId;
    const result = (status, managed, code) => ({ status, managed, operationId, ...(code ? { code } : {}) });
    if (!socketPath || !keyFile) return result('manual', false, 'HOST_MANAGER_NOT_CONFIGURED');
    if (typeof operationId !== 'string' || !/^[A-Za-z0-9_-]{8,120}$/.test(operationId)) return result('failed', false, 'INVALID_OPERATION_ID');
    let key;
    try { key = readFileSync(keyFile, 'utf8').trim(); } catch { return result('pending', false, 'HOST_MANAGER_KEY_UNAVAILABLE'); }
    if (!/^[a-f0-9]{64}$/.test(key)) return result('failed', false, 'HOST_MANAGER_KEY_INVALID');
    const body = JSON.stringify({ operation, operationId, provider: input.provider, ...(input.validatedAt ? { validatedAt: input.validatedAt } : {}) });
    const timestamp = String(Math.floor(Date.now() / 1000)), nonce = randomBytes(16).toString('hex');
    const signature = createHmac('sha256', key).update(timestamp + '\n' + nonce + '\n' + body).digest('hex');
    return new Promise(resolve => {
      let settled = false;
      const done = value => { if (!settled) { settled = true; resolve(value); } };
      const req = request({
        // A daemon restart invalidates pooled Unix sockets; use one fresh connection per operation.
        agent: false, socketPath, method: 'POST', path: '/v1/waha',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body),
          'X-Zigue-Timestamp': timestamp, 'X-Zigue-Nonce': nonce, 'X-Zigue-Signature': signature }
      }, res => {
        const chunks = []; let size = 0;
        res.on('data', chunk => { size += chunk.length; if (size > 4096) { res.destroy(); done(result('failed', false, 'HOST_MANAGER_BAD_RESPONSE')); } else chunks.push(chunk); });
        res.on('end', () => {
          try {
            const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            if (res.statusCode !== 200 || value.operationId !== operationId || !['removed', 'present', 'failed'].includes(value.status) || typeof value.managed !== 'boolean') throw Error();
            done(value);
          } catch { done(result('failed', false, 'HOST_MANAGER_REJECTED')); }
        });
        res.on('error', () => done(result('pending', false, 'HOST_MANAGER_UNAVAILABLE')));
      });
      req.setTimeout(timeoutMs, () => { req.destroy(); done(result('pending', false, 'HOST_MANAGER_TIMEOUT')); });
      req.on('error', () => done(result('pending', false, 'HOST_MANAGER_UNAVAILABLE')));
      req.end(body);
    });
  }
  return {
    removeWaha: input => operate('remove-waha', input),
    ensureWaha: input => operate('ensure-waha', input)
  };
}
