import { DatabaseSync } from 'node:sqlite';
import { randomBytes,randomUUID,scryptSync,timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { isSupportedLocale } from './i18n.js';

const fail=message=>{throw new Error(message);};
const accountId=value=>typeof value==='string'&&/^[\w-]{1,120}$/.test(value);
const tokenHash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
function username(value='admin'){
  if(typeof value!=='string')fail('Informe o usuário de acesso.');
  const result=value.normalize('NFKC').trim().toLowerCase();
  if(!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(result))fail('Use um usuário de 3 a 40 caracteres: letras sem acento, números, ponto, hífen ou sublinhado.');
  return result;
}
function displayName(value){
  if(typeof value!=='string')fail('Informe o nome da pessoa.');
  const result=value.toWellFormed().trim();
  if(!result||result.length>100||/[<>\x00-\x1f\x7f]/.test(result))fail('Use um nome de 1 a 100 caracteres, sem HTML ou caracteres de controle.');
  return result;
}
function validatePassword(value){
  if(typeof value!=='string'||value.length<12||!value.trim()||Buffer.byteLength(value)>256)fail('Escolha uma senha com pelo menos 12 caracteres e até 256 bytes.');
  return value;
}
function passwordRecord(password){const salt=randomBytes(32).toString('hex');return {salt,password:scryptSync(password,salt,64).toString('hex')};}
function verifyPassword(password,record){
  if(typeof password!=='string'||Buffer.byteLength(password)>256)return false;
  const salt=record?.salt||'zigue-invalid-local-account-salt';
  const candidate=scryptSync(password,salt,64);
  const expected=record&&/^[a-f0-9]{128}$/i.test(record.password)?Buffer.from(record.password,'hex'):Buffer.alloc(64);
  return !!record&&timingSafeEqual(candidate,expected);
}
function publicUser(row){return row?{id:row.id,username:row.username,name:row.name,locale:isSupportedLocale(row.locale)?row.locale:'pt-BR',active:row.active===1,mustChangePassword:row.must_change===1,createdAt:row.created_at,updatedAt:row.updated_at}:null;}

/** Contas por instância. Todos os usuários ativos têm acesso completo; não há cadastro público. */
export function createAccountsStore(dataDir){
  mkdirSync(dataDir,{recursive:true,mode:0o700});
  const db=new DatabaseSync(join(dataDir,'auth.sqlite'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,username TEXT NOT NULL COLLATE NOCASE UNIQUE,name TEXT NOT NULL,salt TEXT NOT NULL,password TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)),must_change INTEGER NOT NULL DEFAULT 0 CHECK(must_change IN(0,1)),created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,expires INTEGER NOT NULL,user_id TEXT);`);
  const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}};
  tx(()=>{
    if(!db.prepare('PRAGMA table_info(users)').all().some(column=>column.name==='locale'))db.exec("ALTER TABLE users ADD COLUMN locale TEXT NOT NULL DEFAULT 'pt-BR' CHECK(locale IN('pt-BR','en','es','ru','id'))");
    if(!db.prepare('PRAGMA table_info(sessions)').all().some(column=>column.name==='user_id'))db.exec('ALTER TABLE sessions ADD COLUMN user_id TEXT');
    const oldTable=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='admin'").get();
    if(!db.prepare('SELECT id FROM users LIMIT 1').get()&&oldTable){
      const old=db.prepare('SELECT salt,password FROM admin WHERE id=1').get();
      if(old){
        if(typeof old.salt!=='string'||!/^[a-f0-9]{128}$/i.test(old.password))fail('A conta existente não pôde ser migrada com segurança.');
        const at=new Date().toISOString();db.prepare('INSERT INTO users(id,username,name,salt,password,active,must_change,created_at,updated_at) VALUES(?,?,?,?,?,1,0,?,?)').run('legacy-admin','admin','Administrador',old.salt,old.password,at,at);
        db.prepare('UPDATE sessions SET user_id=? WHERE user_id IS NULL').run('legacy-admin');
      }
    }
    db.exec('CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id); CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires)');
  });
  const getRow=id=>db.prepare('SELECT * FROM users WHERE id=?').get(id);
  const requireRow=id=>getRow(id)||fail('Usuário não encontrado.');
  const hasUsers=()=>!!db.prepare('SELECT id FROM users LIMIT 1').get();
  const createRecord=(input,{temporary})=>{
    const login=username(input?.username),name=displayName(input?.name===undefined?login:input.name),locale=input?.locale??'pt-BR';validatePassword(input?.password);if(!isSupportedLocale(locale))fail('Idioma não disponível.');
    if(db.prepare('SELECT id FROM users WHERE username=? COLLATE NOCASE').get(login))fail('Este usuário de acesso já está em uso.');
    const id=randomUUID(),at=new Date().toISOString(),record=passwordRecord(input.password);
    db.prepare('INSERT INTO users(id,username,name,salt,password,active,must_change,created_at,updated_at,locale) VALUES(?,?,?,?,?,1,?,?,?,?)').run(id,login,name,record.salt,record.password,temporary?1:0,at,at,locale);
    return publicUser(getRow(id));
  };
  return {
    hasUsers,
    getPublicUser(id){return publicUser(getRow(id));},
    list(){return db.prepare('SELECT * FROM users ORDER BY created_at,id').all().map(publicUser);},
    setup(input={}){return tx(()=>{if(hasUsers())fail('A conta inicial já foi configurada.');return createRecord({...input,username:input.username||'admin',name:input.name||'Administrador'},{temporary:false});});},
    login(input={}){
      let login;try{login=username(input.username||'admin');}catch{verifyPassword(input.password,null);fail('Usuário ou senha incorretos.');}
      const row=db.prepare('SELECT * FROM users WHERE username=? COLLATE NOCASE').get(login);
      const valid=verifyPassword(input.password,row);
      if(!valid||!row.active)fail('Usuário ou senha incorretos.');
      return publicUser(row);
    },
    createUser(input){return tx(()=>{if(!hasUsers())fail('Configure a primeira conta antes de adicionar pessoas.');return createRecord(input,{temporary:true});});},
    deactivateUser(actorId,targetId){return tx(()=>{
      const actor=requireRow(actorId);if(!actor.active)fail('Sua conta não está ativa.');if(actor.must_change)fail('Troque sua senha temporária antes de gerenciar usuários.');
      const target=requireRow(targetId);
      if(target.active){const active=db.prepare('SELECT COUNT(*) AS count FROM users WHERE active=1').get().count;if(active<=1)fail('Não é possível desativar o último usuário ativo.');db.prepare('UPDATE users SET active=0,updated_at=? WHERE id=?').run(new Date().toISOString(),targetId);}
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(targetId);
      return publicUser(getRow(targetId));
    });},
    setLocale(id,locale){return tx(()=>{const row=requireRow(id);if(!row.active)fail('Sua conta não está ativa.');if(!isSupportedLocale(locale))fail('Idioma não disponível.');db.prepare('UPDATE users SET locale=?,updated_at=? WHERE id=?').run(locale,new Date().toISOString(),id);return publicUser(getRow(id));});},
    changePassword(id,input={}){return tx(()=>{
      const row=requireRow(id);if(!row.active)fail('Sua conta não está ativa.');
      if(!verifyPassword(input.currentPassword,row))fail('A senha atual está incorreta.');
      validatePassword(input.newPassword);if(input.newPassword===input.currentPassword)fail('Escolha uma senha diferente da senha atual.');
      const record=passwordRecord(input.newPassword);db.prepare('UPDATE users SET salt=?,password=?,must_change=0,updated_at=? WHERE id=?').run(record.salt,record.password,new Date().toISOString(),id);
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
      return publicUser(getRow(id));
    });},
    session(hash){
      if(!tokenHash(hash))return null;
      return publicUser(db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.active=1').get(hash,Date.now()));
    },
    createSession(userId,hash,expires){return tx(()=>{
      if(!accountId(userId)||!tokenHash(hash)||!Number.isSafeInteger(expires)||expires<=Date.now())fail('Sessão inválida.');
      const row=requireRow(userId);if(!row.active)fail('Esta conta está desativada.');
      db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());
      db.prepare('INSERT INTO sessions(token,expires,user_id) VALUES(?,?,?)').run(hash,expires,userId);
      return publicUser(row);
    });},
    deleteSession(hash){if(tokenHash(hash))db.prepare('DELETE FROM sessions WHERE token=?').run(hash);},
    close(){db.close();}
  };
}
