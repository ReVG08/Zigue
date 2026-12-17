import {bindLocalizedValidation} from './i18n-validation.js';
import {businessWallTimeToISOString as wallTime,formatBusinessDateInput as dateInput} from './i18n-time.js';
import {catalogs as coreCatalogs} from './i18n-core.js';
import {catalogs as moduleCatalogs} from './i18n-modules.js';
import {catalogs as errorCatalogs} from './i18n-errors.js';
import {catalogs as integrationCatalogs} from './i18n-integrations.js';
import {catalogs as transferCatalogs} from './i18n-flow-transfer.js';
// This module translates explicit interface messages only. Dynamic business content is never scanned.
export const SUPPORTED_LOCALES=Object.freeze(['pt-BR','en','es','ru','id']);
export const LANGUAGE_NAMES=Object.freeze({'pt-BR':'Português (Brasil)',en:'English',es:'Español',ru:'Русский',id:'Bahasa Indonesia'});
export const catalog=Object.fromEntries(SUPPORTED_LOCALES.map(locale=>[locale,{...(coreCatalogs[locale]||{}),...(moduleCatalogs[locale]||{}),...(errorCatalogs[locale]||{}),...(integrationCatalogs[locale]||{}),...(transferCatalogs[locale]||{})}]));
export const catalogs=catalog;
const storageKey='zigue.device.locale';
let current='pt-BR',currentUser=null,apiCall=null,onChange=null,bound=false,changeVersion=0,localeQueue=Promise.resolve(),businessTimezone='America/Sao_Paulo';
const supported=value=>typeof value==='string'&&SUPPORTED_LOCALES.includes(value);
function readDevice(){try{const value=globalThis.localStorage?.getItem(storageKey);return supported(value)?value:'pt-BR';}catch{return 'pt-BR';}}
function remember(value){try{globalThis.localStorage?.setItem(storageKey,value);}catch{/* Browsers may disable local storage; the authenticated preference still persists. */}}
function apply(){if(typeof document!=='undefined'){document.documentElement.lang=current;document.querySelectorAll('[data-locale-select]').forEach(select=>{select.value=current;});}}
current=readDevice();
export function getLocale(){return current;}
export function localeHeader(){return {'X-Zigue-Locale':current};}
export function formatNumber(value,options={}){const number=Number(value);return Number.isFinite(number)?new Intl.NumberFormat(current,options).format(number):'—';}
export function setBusinessTimezone(zone='America/Sao_Paulo'){new Intl.DateTimeFormat('en',{timeZone:zone}).format(0);businessTimezone=zone;return zone;}
export function getBusinessTimezone(){return businessTimezone;}
export function formatDate(value,options={}){const date=value instanceof Date?value:new Date(value);if(value===null||value===undefined||value===''||Number.isNaN(date.getTime()))return '—';const explicit=['dateStyle','timeStyle','year','month','day','hour','minute','second','weekday'].some(key=>Object.hasOwn(options,key));return new Intl.DateTimeFormat(current,{...(explicit?{}:{dateStyle:'short',timeStyle:'short'}),timeZone:businessTimezone,...options}).format(date);}
export function t(source,params={}){
  source=String(source??'');const dictionary=catalog[current],fallback=catalog['pt-BR'];let value=Object.hasOwn(dictionary,source)?dictionary[source]:Object.hasOwn(fallback,source)?fallback[source]:source;
  if(value&&typeof value==='object'){const category=new Intl.PluralRules(current).select(Number(params.count??0));value=value[category]??value.other??value.one??source;}
  if(typeof value!=='string')value=source;
  return value.replace(/(?<!\{)\{([A-Za-z_][A-Za-z0-9_.-]*)\}(?!\})/g,(_,key)=>{if(!Object.hasOwn(params,key)||params[key]===null||params[key]===undefined)return '—';return typeof params[key]==='number'?formatNumber(params[key]):String(params[key]);});
}
export function applyUserLocale(user){if(currentUser?.id!==(user?.id||undefined))changeVersion++;currentUser=user?.id?user:null;current=supported(user?.locale)?user.locale:readDevice();remember(current);apply();return current;}
export async function setLocale(locale,{persist=true}={}){
  if(!supported(locale))throw new Error(t('Idioma não disponível.'));
  const previous=current,version=++changeVersion,ownerId=currentUser?.id;
  if(persist&&ownerId&&apiCall){const response=await(localeQueue=localeQueue.catch(()=>{}).then(()=>currentUser?.id===ownerId?apiCall('/api/account/locale','PATCH',{locale}):null));if(version!==changeVersion||currentUser?.id!==ownerId)return current;currentUser=response?.user||{...currentUser,locale};}
  if(version!==changeVersion)return current;current=locale;if(persist)remember(locale);apply();
  if(onChange)await onChange(current,currentUser);
  if(typeof document!=='undefined')document.dispatchEvent(new CustomEvent('zigue:locale',{detail:{locale:current,previous,user:currentUser}}));
  return current;
}
const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export function languageSelector({id='language-select',className=''}={}){return `<label class="locale-control ${escapeHTML(className)}"><span>${escapeHTML(t('Idioma'))}</span><select id="${escapeHTML(id)}" data-locale-select aria-label="${escapeHTML(t('Idioma'))}">${SUPPORTED_LOCALES.map(locale=>`<option value="${locale}"${locale===current?' selected':''} lang="${locale}">${LANGUAGE_NAMES[locale]}</option>`).join('')}</select></label>`;}
/** Localized visible file control; the native picker and its keyboard behavior remain intact. */
export function fileControl({id,name='',accept='',label=''}={}){
  if(typeof id!=='string'||!id)throw new TypeError('fileControl requires a stable input id.');
  return `<span class="locale-file-control"><span class="locale-file-button" aria-hidden="true">${escapeHTML(t('Escolher arquivo'))}</span><span class="locale-file-name" data-file-selection aria-live="polite">${escapeHTML(t('Nenhum arquivo selecionado'))}</span><input type="file" id="${escapeHTML(id)}"${name?` name="${escapeHTML(name)}"`:''}${accept?` accept="${escapeHTML(accept)}"`:''} aria-label="${escapeHTML(label||t('Escolher arquivo'))}" data-locale-file></span>`;
}
function updateFileSelection(input){
  const output=input.closest('.locale-file-control')?.querySelector('[data-file-selection]');if(!output)return;
  output.textContent=input.files?.length?[...input.files].map(file=>file.name).join(', '):t('Nenhum arquivo selecionado');
}
export function refreshFileControl(inputOrId){const input=typeof inputOrId==='string'?globalThis.document?.getElementById(inputOrId):inputOrId;if(input?.matches?.('[data-locale-file]'))updateFileSelection(input);}
export function initLocale({user,api,onChange:callback}={}){
  if(typeof api==='function')apiCall=api;if(typeof callback==='function')onChange=callback;
  if(user!==undefined)applyUserLocale(user);else apply();
  if(typeof document!=='undefined'&&!bound){bound=true;bindLocalizedValidation({t,formatNumber});const link=document.createElement('link');link.rel='stylesheet';link.href='/i18n.css';link.dataset.localeStyles='';document.head.append(link);document.addEventListener('change',async event=>{if(event.target.matches('[data-locale-file]')){updateFileSelection(event.target);return;}if(!event.target.matches('[data-locale-select]'))return;const select=event.target;select.disabled=true;try{await setLocale(select.value);}catch(error){apply();document.dispatchEvent(new CustomEvent('zigue:locale-error',{detail:{message:error.message||t('Não foi possível salvar o idioma.')}}));}finally{select.disabled=false;}});}
  return current;
}
export const initializeLocale=initLocale;

export function businessWallTimeToISOString(value,timeZone='America/Sao_Paulo'){try{return wallTime(value,timeZone);}catch(error){throw new Error(t(error.message));}}
export function formatBusinessDateInput(value,timeZone='America/Sao_Paulo'){try{return dateInput(value,timeZone);}catch(error){throw new Error(t(error.message));}}
