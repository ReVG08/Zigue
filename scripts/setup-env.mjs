#!/usr/bin/env node
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const root = new URL('../', import.meta.url);
const envPath = new URL('.env', root);
const template = await readFile(new URL('.env.example', root), 'utf8');
const contents = template
  .replace(/^WEBHOOK_SECRET=$/m, `WEBHOOK_SECRET=${randomBytes(48).toString('hex')}`)
  .replace(/^WAHA_API_KEY=$/m, `WAHA_API_KEY=${randomBytes(48).toString('hex')}`);
try {
  await writeFile(envPath, contents, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  console.log(`Configuração local criada: ${fileURLToPath(envPath)}`);
  console.log('Segredos gerados no arquivo. Nenhum valor foi exibido.');
  console.log('Inicie com npm start e crie a senha de administração na primeira abertura.');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('O arquivo .env já existe e foi preservado. Nenhuma configuração foi substituída.');
}
