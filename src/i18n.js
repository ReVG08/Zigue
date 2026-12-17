/** Pure locale/formatting helpers shared by browser catalogs and account validation. */
export const SUPPORTED_LOCALES=Object.freeze(['pt-BR','en','es','ru','id']);
export const LANGUAGE_NAMES=Object.freeze({'pt-BR':'Português (Brasil)',en:'English',es:'Español',ru:'Русский',id:'Bahasa Indonesia'});
export function isSupportedLocale(value){return typeof value==='string'&&SUPPORTED_LOCALES.includes(value);}
export function normalizeLocale(value,fallback='pt-BR'){
  if(typeof value!=='string')return fallback;
  const language=value.trim().replaceAll('_','-').toLowerCase();
  if(language==='pt'||language==='pt-br')return 'pt-BR';
  for(const locale of SUPPORTED_LOCALES)if(language===locale.toLowerCase()||language.startsWith(locale.toLowerCase()+'-'))return locale;
  return fallback;
}
export function requestLocale(headers,user){
  if(isSupportedLocale(user?.locale))return user.locale;
  const chosen=normalizeLocale(headers?.['x-zigue-locale'],null);if(chosen)return chosen;
  const accept=String(headers?.['accept-language']||'').split(',').map((part,index)=>{const [tag,...options]=part.trim().split(';');const quality=options.find(option=>option.trim().startsWith('q='));const q=quality?Number(quality.trim().slice(2)):1;return {locale:normalizeLocale(tag,null),q:Number.isFinite(q)?q:0,index};}).filter(item=>item.locale&&item.q>0).sort((a,b)=>b.q-a.q||a.index-b.index);
  return accept[0]?.locale||'pt-BR';
}
export function mergeCatalogs(...sources){const result=Object.fromEntries(SUPPORTED_LOCALES.map(locale=>[locale,Object.create(null)]));for(const source of sources)for(const locale of SUPPORTED_LOCALES)Object.assign(result[locale],source?.[locale]||{});return result;}
export function formatLocalizedNumber(value,locale='pt-BR',options={}){const number=Number(value);if(!Number.isFinite(number))return '—';return new Intl.NumberFormat(normalizeLocale(locale),options).format(number);}
export function formatLocalizedDate(value,locale='pt-BR',options={}){const date=value instanceof Date?value:new Date(value);if(value===null||value===undefined||value===''||Number.isNaN(date.getTime()))return '—';return new Intl.DateTimeFormat(normalizeLocale(locale),Object.keys(options).length?options:{dateStyle:'short',timeStyle:'short'}).format(date);}
export function translate(source,params={},locale='pt-BR',catalogs={}){
  source=String(source??'');locale=normalizeLocale(locale);const dictionary=catalogs[locale]||{},defaults=catalogs['pt-BR']||{};
  let value=Object.hasOwn(dictionary,source)?dictionary[source]:Object.hasOwn(defaults,source)?defaults[source]:source;
  if(value&&typeof value==='object'){const category=new Intl.PluralRules(locale).select(Number(params.count??0));value=value[category]??value.other??value.one??source;}
  if(typeof value!=='string')value=source;
  return value.replace(/(?<!\{)\{([A-Za-z_][A-Za-z0-9_.-]*)\}(?!\})/g,(_,key)=>{if(!Object.hasOwn(params,key)||params[key]===undefined||params[key]===null)return '—';return typeof params[key]==='number'?formatLocalizedNumber(params[key],locale):String(params[key]);});
}

export {businessWallTimeToISOString,formatBusinessDateInput} from '../public/i18n-time.js';
