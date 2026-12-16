import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync,mkdtempSync,rmSync,statSync } from 'node:fs';
import { resolve,join } from 'node:path';
import { createAppearanceStore,APPEARANCE_DEFAULTS,THEMES,MAX_LOGO_BYTES,appearanceWarnings,contrastRatio } from '../src/appearance.js';
import { makePNG,makePDF } from './helpers.js';
const root=resolve('.artifacts/appearance-tests');mkdirSync(root,{recursive:true});
function fixture(){const dir=mkdtempSync(join(root,'instance-'));let store=createAppearanceStore(dir);return {dir,get store(){return store;},reopen(){store.close();store=createAppearanceStore(dir);return store;},close(){store.close();rmSync(dir,{recursive:true,force:true});}};}

test('Aparência padrão é Glass com assets originais e cópias isoladas',()=>{
  const f=fixture();try{const config=f.store.get();assert.equal(config.theme,'glass');assert.equal(config.name,'Zigue');assert.equal(config.logoUrl,'/logo.svg');assert.equal(config.font,'system');assert.deepEqual(config.palette,APPEARANCE_DEFAULTS.palette);config.palette.ink='#ffffff';config.name='Não persistir';assert.equal(f.store.get().name,'Zigue');assert.equal(f.store.get().palette.ink,APPEARANCE_DEFAULTS.palette.ink);assert.equal(f.store.get().warnings.length,0);}finally{f.close();}
});

test('Nome, fontes locais e paleta persistem na instância após reabrir',()=>{
  const f=fixture();try{const palette={...THEMES.glass.palette,blue:'#173f7c'};f.store.save({name:'Ateliê fictício & Co.',font:'georgia',palette});f.reopen();const config=f.store.get();assert.equal(config.name,'Ateliê fictício & Co.');assert.equal(config.font,'georgia');assert.deepEqual(config.palette,palette);assert(config.updatedAt);const logo=makePNG();f.store.saveLogo(logo,'marca fictícia.png','image/png');const logoUrl=f.store.get().logoUrl;f.reopen();assert.equal(f.store.get().logoUrl,logoUrl);const id=logoUrl.split('/').at(-1);assert.deepEqual(f.store.readLogo(id).buffer,logo);}finally{f.close();}
});

test('Três temas têm presets distintos, preservam marca e restauram o padrão do tema atual',()=>{
  const f=fixture();try{f.store.save({name:'Marca fictícia'});f.store.saveLogo(makePNG(),'marca.png','image/png');const logoUrl=f.store.get().logoUrl;for(const theme of ['neobrutal','classic','glass']){const config=f.store.save({theme});assert.equal(config.name,'Marca fictícia');assert.equal(config.logoUrl,logoUrl);assert.equal(config.theme,theme);assert.deepEqual(config.palette,THEMES[theme].palette);assert.equal(config.font,THEMES[theme].font);f.reopen();assert.equal(f.store.get().theme,theme);}f.store.save({theme:'classic',palette:{blue:'#102050'}});const reset=f.store.reset();assert.equal(reset.theme,'classic');assert.equal(reset.name,'Zigue');assert.equal(reset.logoUrl,'/logo.svg');assert.deepEqual(reset.palette,THEMES.classic.palette);assert.equal(reset.font,THEMES.classic.font);f.reopen();assert.equal(f.store.get().theme,'classic');}finally{f.close();}
});

test('Recusa HTML, CSS arbitrário, URLs remotas, fontes livres e chaves desconhecidas sem alterar estado',()=>{
  const f=fixture();try{const initial=f.store.get();for(const invalid of [{name:'<img src=x onerror=alert(1)>'},{name:'a\nscript'},{name:''},{name:'x'.repeat(61)},{font:'url(https://externo.invalid/font)'},{font:'__proto__'},{theme:'arbitrário'},{palette:{blue:'red; background:url(x)'}},{palette:{paper:'#fff'}},{palette:{background:'#ffffff'}},{logoUrl:'https://externo.invalid/logo.svg'},{css:'body{display:none}'},JSON.parse('{"palette":{"__proto__":"#ffffff"}}')]){assert.throws(()=>f.store.save(invalid));assert.deepEqual(f.store.get(),initial);}assert.throws(()=>f.store.reset('externo'));}finally{f.close();}
});

test('Contraste baixo gera aviso legível sem injetar CSS nem impedir preview acessível',()=>{
  const f=fixture();try{const config=f.store.save({palette:{paper:'#ffffff',ink:'#ffffff',blue:'#eeeeee'}});assert(config.warnings.some(w=>w.includes('texto e fundo')));assert(config.warnings.some(w=>w.includes('texto branco')));assert.equal(contrastRatio('#000000','#ffffff'),21);assert.equal(contrastRatio('#ffffff','#ffffff'),1);assert(appearanceWarnings(THEMES.classic.palette).length===0);}finally{f.close();}
});

test('Upload logo valida tipo real/tamanho, separa da mídia privada e só serve o asset atual',()=>{
  const f=fixture();try{const image=makePNG();const first=f.store.saveLogo(image,'../logo "fictício".png','image/png');const firstId=first.logoUrl.split('/').at(-1);const asset=f.store.readLogo(firstId);assert.equal(asset.mime,'image/png');assert(!asset.name.includes('/'));assert(!asset.name.includes('"'));assert.equal(statSync(join(f.dir,'branding',firstId)).mode&0o777,0o600);assert.equal(f.store.readLogo('../state.sqlite'),null);assert.equal(f.store.readLogo('00000000-0000-0000-0000-000000000000'),null);for(const [buffer,mime]of [[Buffer.from('<svg><script/></svg>'),'image/svg+xml'],[makePDF(),'application/pdf'],[Buffer.from('<html>'), 'image/png'],[Buffer.alloc(MAX_LOGO_BYTES+1),'image/png']])assert.throws(()=>f.store.saveLogo(buffer,'invalido',mime));const second=f.store.saveLogo(image,'logo2.png','image/png');assert.notEqual(first.logoUrl,second.logoUrl);assert.equal(f.store.readLogo(firstId),null);f.store.reset();assert.equal(f.store.readLogo(second.logoUrl.split('/').at(-1)),null);assert.equal(f.store.get().logoUrl,'/logo.svg');}finally{f.close();}
});

test('Configurações são por instância e não alteram outras instâncias',()=>{
  const a=fixture(),b=fixture();try{a.store.save({name:'Instância A fictícia',theme:'neobrutal'});assert.equal(b.store.get().name,'Zigue');assert.equal(b.store.get().theme,'glass');a.store.reset('glass');assert.equal(a.store.get().name,'Zigue');assert.equal(b.store.get().name,'Zigue');}finally{a.close();b.close();}
});
