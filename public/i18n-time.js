/** Civil business time conversion. Locale and browser timezone never affect persisted instants. */
function validZone(zone){try{new Intl.DateTimeFormat('en',{timeZone:zone}).format(0);return zone;}catch{throw new Error('Fuso horário inválido.');}}
function parts(value,zone){const output={};for(const part of new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value)))if(part.type!=='literal')output[part.type]=Number(part.value);return output;}
function utc({year,month,day,hour,minute,second=0}){const value=new Date(0);value.setUTCFullYear(year,month-1,day);value.setUTCHours(hour,minute,second,0);return +value;}
function key(p){return [p.year,p.month,p.day,p.hour,p.minute,p.second??0].join('-');}
export function formatBusinessDateInput(value,timeZone='America/Sao_Paulo'){
  if(value===null||value===undefined||value==='')return '';const instant=Date.parse(value);if(!Number.isFinite(instant))return '';const p=parts(instant,validZone(timeZone)),pad=(n,length=2)=>String(n).padStart(length,'0');return `${pad(p.year,4)}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}
export function businessWallTimeToISOString(value,timeZone='America/Sao_Paulo'){
  const match=typeof value==='string'&&value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);if(!match)throw new Error('Escolha uma data e hora válidas.');
  const p={year:Number(match[1]),month:Number(match[2]),day:Number(match[3]),hour:Number(match[4]),minute:Number(match[5]),second:Number(match[6]||0)},wall=utc(p),date=new Date(wall);
  if(p.year<1||date.getUTCFullYear()!==p.year||date.getUTCMonth()+1!==p.month||date.getUTCDate()!==p.day||date.getUTCHours()!==p.hour||date.getUTCMinutes()!==p.minute||date.getUTCSeconds()!==p.second)throw new Error('Escolha uma data e hora válidas.');
  const zone=validZone(timeZone),offsets=new Set();
  for(const delta of [-48,-24,0,24,48]){const probe=wall+delta*3600000;offsets.add(utc(parts(probe,zone))-probe);}
  const candidates=[...offsets].map(offset=>wall-offset).filter(instant=>key(parts(instant,zone))===key(p)).sort((a,b)=>a-b);
  if(!candidates.length)throw new Error('Esse horário não existe no fuso do negócio. Escolha outro horário.');
  if(candidates.length>1)throw new Error('Esse horário ocorre duas vezes no fuso do negócio. Escolha outro horário.');
  return new Date(candidates[0]).toISOString();
}
