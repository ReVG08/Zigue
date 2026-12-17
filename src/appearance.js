import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { validateMedia } from './media.js';

export const THEMES = Object.freeze({
  glass:Object.freeze({name:'Glass',font:'system',palette:Object.freeze({paper:'#f3f7f5',ink:'#162c30',blue:'#126d64',yellow:'#d9f3e8',coral:'#f1ded8'})}),
  neobrutal:Object.freeze({name:'Neobrutalismo',font:'avenir',palette:Object.freeze({paper:'#f8fafc',ink:'#161616',blue:'#224dff',yellow:'#ffd84d',coral:'#ff8066'})}),
  classic:Object.freeze({name:'Clássico',font:'system',palette:Object.freeze({paper:'#f4f6f8',ink:'#24323d',blue:'#2558a2',yellow:'#f4e5b3',coral:'#efd6cf'})})
});
export const APPEARANCE_DEFAULTS = Object.freeze({name:'Zigue',logoUrl:'/logo.svg',theme:'glass',font:THEMES.glass.font,palette:THEMES.glass.palette});
export const APPEARANCE_FONTS = Object.freeze({
  avenir:'"Avenir Next", Avenir, "Segoe UI", sans-serif',
  segoe:'"Segoe UI", Arial, sans-serif',
  arial:'Arial, Helvetica, sans-serif',
  georgia:'Georgia, "Times New Roman", serif',
  system:'system-ui, -apple-system, BlinkMacSystemFont, sans-serif'
});
export const MAX_LOGO_BYTES = 512 * 1024;
const copy=value=>structuredClone(value);
const fail=message=>{throw new Error(message);};
const defaultConfig=(theme='glass')=>({...copy(APPEARANCE_DEFAULTS),theme,font:THEMES[theme].font,palette:copy(THEMES[theme].palette),logoId:null,updatedAt:new Date().toISOString()});
const color=value=>typeof value==='string' && /^#[a-fA-F0-9]{6}$/.test(value);
function luminance(hex){const channels=hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;}
export function contrastRatio(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
export function appearanceWarnings(palette){
  const warnings=[];
  if(contrastRatio(palette.ink,palette.paper)<4.5)warnings.push('Contraste baixo entre texto e fundo. Use pelo menos 4,5:1 para manter a leitura.');
  if(contrastRatio(palette.ink,'#ffffff')<4.5)warnings.push('Contraste baixo do texto nos painéis claros. Escolha uma cor de texto mais escura.');
  if(contrastRatio(palette.blue,'#ffffff')<4.5)warnings.push('Contraste baixo no acento principal com texto branco. Escureça o acento principal.');
  for(const key of ['yellow','coral'])if(contrastRatio(palette.ink,palette[key])<4.5)warnings.push(`Contraste baixo entre o texto e o acento ${key==='yellow'?'secundário':'de destaque'}.`);
  return warnings;
}
function sanitize(input,current){
  if(!input||Array.isArray(input)||typeof input!=='object')fail('Configuração de aparência inválida.');
  if(Object.keys(input).some(key=>!['name','font','palette','theme'].includes(key)))fail('Altere apenas nome, tema, fonte e paleta pelos campos disponíveis.');
  let next=copy(current);
  if(input.theme!==undefined){if(!Object.hasOwn(THEMES,input.theme))fail('Escolha Glass, Neobrutalismo ou Clássico.');if(input.theme!==current.theme)next={...next,theme:input.theme,font:THEMES[input.theme].font,palette:copy(THEMES[input.theme].palette)};}
  if(input.name!==undefined){
    if(typeof input.name!=='string')fail('Escreva um nome para a plataforma.');
    const name=input.name.toWellFormed().trim();
    if(!name||name.length>60||/[<>\x00-\x1f\x7f]/.test(name))fail('Use um nome de 1 a 60 caracteres, sem HTML ou caracteres de controle.');
    next.name=name;
  }
  if(input.font!==undefined){if(!Object.hasOwn(APPEARANCE_FONTS,input.font))fail('Escolha uma das fontes locais disponíveis.');next.font=input.font;}
  if(input.palette!==undefined){
    if(!input.palette||Array.isArray(input.palette)||typeof input.palette!=='object'||Object.keys(input.palette).some(key=>!Object.hasOwn(APPEARANCE_DEFAULTS.palette,key)))fail('Paleta inválida. Use os cinco campos de cor disponíveis.');
    for(const [key,value]of Object.entries(input.palette)){if(!color(value))fail('Use cores no formato hexadecimal #RRGGBB.');next.palette[key]=value.toLowerCase();}
  }
  next.updatedAt=new Date().toISOString();return next;
}

/** Identidade por instância. A marca pública não compartilha armazenamento com mídia de conversas. */
export function createAppearanceStore(dataDir){
  mkdirSync(dataDir,{recursive:true,mode:0o700});const dir=join(dataDir,'branding');mkdirSync(dir,{recursive:true,mode:0o700});
  const db=new DatabaseSync(join(dataDir,'appearance.sqlite'));
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS appearance(id INTEGER PRIMARY KEY CHECK(id=1),value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS logos(id TEXT PRIMARY KEY,name TEXT NOT NULL,mime TEXT NOT NULL,size INTEGER NOT NULL)');
  const stored=db.prepare('SELECT value FROM appearance WHERE id=1').get();let current=stored?JSON.parse(stored.value):defaultConfig();if(!current.theme)current.theme='neobrutal';
  const persist=()=>db.prepare('INSERT INTO appearance VALUES(1,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value').run(JSON.stringify(current));
  if(!stored)persist();
  const get=()=>{const result=copy(current);delete result.logoId;result.warnings=appearanceWarnings(result.palette);return result;};
  return {
    get,
    save(input){const next=sanitize(input,current);const previous=current;current=next;try{persist();}catch(error){current=previous;throw error;}return get();},
    saveLogo(buffer,name,mime){
      if(!Buffer.isBuffer(buffer)||!buffer.length||buffer.length>MAX_LOGO_BYTES)fail('Use um logo com até 512 KB.');
      if(!['image/png','image/jpeg','image/webp'].includes(mime))fail('Use PNG, JPEG ou WEBP para o logo. SVG e HTML não são aceitos.');
      validateMedia(buffer,mime);
      const id=randomUUID(),safeName=String(name||'logo').toWellFormed().replace(/[\x00-\x1f\x7f/\\"]/g,'_').slice(0,120);
      const previous=current;writeFileSync(join(dir,id),buffer,{mode:0o600,flag:'wx'});
      db.exec('BEGIN IMMEDIATE');
      try{db.prepare('INSERT INTO logos VALUES(?,?,?,?)').run(id,safeName,mime,buffer.length);current={...current,logoId:id,logoUrl:'/api/appearance/logo/'+id,updatedAt:new Date().toISOString()};persist();db.exec('COMMIT');}
      catch(error){current=previous;db.exec('ROLLBACK');rmSync(join(dir,id),{force:true});throw error;}
      return get();
    },
    reset(theme=current.theme){if(!Object.hasOwn(THEMES,theme))fail('Tema inválido para restaurar.');const previous=current;current=defaultConfig(theme);try{persist();}catch(error){current=previous;throw error;}return get();},
    readLogo(id){
      if(typeof id!=='string'||! /^[a-f0-9-]{36}$/.test(id)||id!==current.logoId)return null;
      const file=db.prepare('SELECT name,mime,size FROM logos WHERE id=?').get(id);if(!file)return null;
      return {...file,buffer:readFileSync(join(dir,id))};
    },
    close(){db.close();}
  };
}
