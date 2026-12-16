import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
export const MAX_MEDIA = 5 * 1024 * 1024;
const dimensionOK=(w,h)=>w>0&&h>0&&w*h<=24000000;
export function crc32(buffer){let crc=0xffffffff;for(const b of buffer){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
function pngOK(b){
  if(b.length<45||!b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return false;
  let offset=8,header=false,data=false,end=false;
  while(offset+12<=b.length){const size=b.readUInt32BE(offset),type=b.toString('ascii',offset+4,offset+8),next=offset+12+size;if(next>b.length)return false;
    if(crc32(b.subarray(offset+4,next-4))!==b.readUInt32BE(next-4))return false;
    if(!header){if(type!=='IHDR'||size!==13||!dimensionOK(b.readUInt32BE(offset+8),b.readUInt32BE(offset+12)))return false;header=true;}
    if(type==='IDAT'&&size>0)data=true;
    if(type==='IEND'){end=size===0&&next===b.length;break;}offset=next;
  }return header&&data&&end;
}
function jpegOK(b){
  if(b.length<20||b[0]!==255||b[1]!==216||b.at(-2)!==255||b.at(-1)!==217)return false;
  let offset=2,frame=false;
  while(offset+4<=b.length){if(b[offset++]!==255)return false;while(b[offset]===255)offset++;const marker=b[offset++];if(marker===0xda)return frame&&b.readUInt16BE(offset)>=6&&offset+b.readUInt16BE(offset)<b.length-2;
    if(marker===0xd9)return false;if(marker===0x01||(marker>=0xd0&&marker<=0xd7))continue;
    if(offset+2>b.length)return false;const length=b.readUInt16BE(offset);if(length<2||offset+length>b.length)return false;
    if([0xc0,0xc1,0xc2].includes(marker)){if(length<8||!dimensionOK(b.readUInt16BE(offset+5),b.readUInt16BE(offset+3)))return false;frame=true;}offset+=length;
  }return false;
}
function webpOK(b){
  if(b.length<25||b.toString('ascii',0,4)!=='RIFF'||b.toString('ascii',8,12)!=='WEBP'||b.readUInt32LE(4)+8!==b.length)return false;
  let offset=12,frame=false;
  while(offset+8<=b.length){const tag=b.toString('ascii',offset,offset+4),len=b.readUInt32LE(offset+4),start=offset+8,next=start+len+(len%2);if(next>b.length)return false;
    if(tag==='VP8 '){if(len<10||b[start+3]!==0x9d||b[start+4]!==1||b[start+5]!==0x2a||!dimensionOK(b.readUInt16LE(start+6)&16383,b.readUInt16LE(start+8)&16383))return false;frame=true;}
    if(tag==='VP8L'){if(len<5||b[start]!==0x2f)return false;const bits=b.readUInt32LE(start+1);if(!dimensionOK((bits&16383)+1,((bits>>>14)&16383)+1))return false;frame=true;}
    if(tag==='VP8X'){if(len!==10||!dimensionOK(b.readUIntLE(start+4,3)+1,b.readUIntLE(start+7,3)+1))return false;}
    offset=next;
  }return frame&&offset===b.length;
}
export function validateMedia(buffer,mime){
  if(!Buffer.isBuffer(buffer)||!buffer.length||buffer.length>MAX_MEDIA)throw new Error('Arquivo vazio ou acima de 5 MB.');
  let valid=false;
  try{if(mime==='image/png')valid=pngOK(buffer);if(mime==='image/jpeg')valid=jpegOK(buffer);if(mime==='image/webp')valid=webpOK(buffer);if(mime==='application/pdf')valid=buffer.length>10&&buffer.toString('ascii',0,5)==='%PDF-'&&buffer.subarray(-1024).includes(Buffer.from('%%EOF'));}catch{valid=false;}
  if(!valid)throw new Error('Tipo, estrutura ou dimensões inválidas. Use PNG, JPEG, WEBP ou PDF válido (até 24 megapixels).');
}
export function createMediaStore(dataDir){
  const dir=join(dataDir,'media');mkdirSync(dir,{recursive:true,mode:0o700});
  const db=new DatabaseSync(join(dataDir,'media.sqlite'));
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS media(id TEXT PRIMARY KEY,name TEXT NOT NULL,mime TEXT NOT NULL,size INTEGER NOT NULL)');
  if(!db.prepare('PRAGMA table_info(media)').all().some(c=>c.name==='dedupe_key'))db.exec('ALTER TABLE media ADD COLUMN dedupe_key TEXT');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS media_dedupe ON media(dedupe_key) WHERE dedupe_key IS NOT NULL');
  const publicFile=file=>file&&({id:file.id,name:file.name,mime:file.mime,size:file.size,url:'/api/media/'+file.id});
  return {
    findByKey(key){return publicFile(db.prepare('SELECT * FROM media WHERE dedupe_key=?').get(key));},
    save(buffer,name,mime,dedupeKey=null){
      if(dedupeKey){const existing=db.prepare('SELECT * FROM media WHERE dedupe_key=?').get(dedupeKey);if(existing)return publicFile(existing);}
      validateMedia(buffer,mime);const id=randomUUID();const safeName=String(name||'anexo').toWellFormed().replace(/[\x00-\x1f\x7f/\\"]/g,'_').slice(0,120);
      writeFileSync(join(dir,id),buffer,{mode:0o600,flag:'wx'});
      try{db.prepare('INSERT INTO media(id,name,mime,size,dedupe_key) VALUES(?,?,?,?,?)').run(id,safeName,mime,buffer.length,dedupeKey);}catch(e){rmSync(join(dir,id),{force:true});throw e;}
      return {id,name:safeName,mime,size:buffer.length,url:'/api/media/'+id};
    },
    get(id){return publicFile(db.prepare('SELECT * FROM media WHERE id=?').get(id));},
    read(id){return readFileSync(join(dir,id));},
    close(){db.close();}
  };
}
