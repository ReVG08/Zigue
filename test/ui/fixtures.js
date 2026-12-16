import { test as base,expect } from '@playwright/test';
import { once } from 'node:events';
import { mkdirSync,mkdtempSync,rmSync } from 'node:fs';
import { resolve,join } from 'node:path';
import { createApp } from '../../server.js';
export const test=base.extend({zigue:[async({},use)=>{const root=resolve('.artifacts/ui-state');mkdirSync(root,{recursive:true});const dataDir=mkdtempSync(join(root,'run-'));const app=createApp({dataDir});app.server.listen(0,'127.0.0.1');await once(app.server,'listening');try{await use({...app,url:'http://127.0.0.1:'+app.server.address().port});}finally{await app.close();rmSync(dataDir,{recursive:true,force:true});}},{scope:'test'}]});
export {expect};
export async function enter(page,zigue){await page.goto(zigue.url);await page.getByLabel('Senha de administração').fill('Acesso ficticio Zigue 2026!');await page.getByRole('button',{name:/Criar acesso e entrar|Entrar no Zigue/}).click();await expect(page.getByRole('heading',{name:'Visão geral',exact:true})).toBeVisible();}
export async function navigate(page,view){if(page.viewportSize()?.width<=700&&!await page.locator('.sidebar.open').count())await page.getByRole('button',{name:'Abrir navegação',exact:true}).click();await page.locator(`[data-action="nav"][data-view="${view}"]`).click();}
export async function readState(page,zigue){const result=await page.request.get(zigue.url+'/api/state');expect(result.status()).toBe(200);return result.json();}
export async function contact(page,{id,name,flow}){await navigate(page,'simulator');await page.locator('#sim-contact').fill(id);await page.locator('#sim-contact').dispatchEvent('change');await page.locator('#sim-name').fill(name);await page.locator('#sim-name').dispatchEvent('change');const sel=page.locator('#sim-flow');if(await sel.isEnabled())await sel.selectOption(flow);}
export async function say(page,text){await page.locator('#sim-text').fill(text);const response=page.waitForResponse(r=>r.url().endsWith('/api/simulate')&&r.request().method()==='POST');await page.getByRole('button',{name:/Enviar resposta simulada/}).click();const r=await response;expect(r.status()).toBe(200);await expect(page.locator('#sim-text')).toHaveValue('');}
export async function file(page,name,mimeType,buffer,caption=''){const uploaded=page.waitForResponse(r=>r.url().endsWith('/api/uploads'));await page.locator('#sim-file').setInputFiles({name,mimeType,buffer});expect((await uploaded).status()).toBe(201);await expect(page.getByText('Anexo pronto para enviar',{exact:true})).toBeVisible();await say(page,caption);}
