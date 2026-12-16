import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync,mkdtempSync,rmSync } from 'node:fs';
import { join,resolve } from 'node:path';
import { createHash,scryptSync } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createAccountsStore } from '../src/accounts.js';

const root=resolve('.artifacts/accounts-tests');mkdirSync(root,{recursive:true});
const passwordA='Senha fictícia A, apenas teste 2026!';
const passwordB='Senha fictícia B, temporária 2026!';
const changedB='Senha fictícia B, trocada 2026!';
const hash=value=>createHash('sha256').update(value).digest('hex');
function fixture(){const dir=mkdtempSync(join(root,'run-'));const store=createAccountsStore(dir);return {store,dir,done(){store.close();rmSync(dir,{recursive:true,force:true});}};}

 test('setup inicial cria um acesso completo individual, sem troca obrigatória, e não pode ser repetido',()=>{
  const f=fixture();try{
    assert.equal(f.store.hasUsers(),false);
    const user=f.store.setup({password:passwordA});assert.equal(user.username,'admin');assert.equal(user.name,'Administrador');assert.equal(user.active,true);assert.equal(user.mustChangePassword,false);assert.equal(f.store.hasUsers(),true);
    assert.equal(f.store.login({password:passwordA}).id,user.id);assert.equal(f.store.getPublicUser(user.id).id,user.id);assert.equal(f.store.getPublicUser('ausente'),null);
    assert.throws(()=>f.store.setup({password:passwordB}),/já foi configurada/);assert.equal(f.store.list().length,1);
    assert(!JSON.stringify(user).includes(passwordA));for(const key of ['salt','password','hash'])assert.equal(Object.hasOwn(user,key),false);
  }finally{f.done();}
});

test('senhas são hash scrypt com salt individual; usuários não expõem hashes nem aceitam duplicação',()=>{
  const f=fixture();try{
    f.store.setup({username:'Primeiro',name:'Pessoa fictícia A',password:passwordA});
    const user=f.store.createUser({username:'SEGUNDO',name:'Pessoa fictícia B',password:passwordA});assert.equal(user.username,'segundo');assert.equal(user.mustChangePassword,true);
    assert.throws(()=>f.store.createUser({username:'Segundo',name:'Duplicado',password:passwordB}),/já está em uso/);
    const db=new DatabaseSync(join(f.dir,'auth.sqlite'));const users=db.prepare('SELECT salt,password FROM users').all();db.close();
    assert.equal(users.length,2);assert.notEqual(users[0].salt,users[1].salt);assert.notEqual(users[0].password,users[1].password);for(const row of users){assert.match(row.password,/^[a-f0-9]{128}$/);assert.notEqual(row.password,passwordA);}
    for(const safe of f.store.list()){assert.equal(Object.hasOwn(safe,'password'),false);assert.equal(Object.hasOwn(safe,'salt'),false);}
  }finally{f.done();}
});

test('senha temporária exige troca, a troca revoga sessões e a nova senha funciona individualmente',()=>{
  const f=fixture();try{
    const a=f.store.setup({password:passwordA});const b=f.store.createUser({username:'pessoa-b',name:'Pessoa fictícia B',password:passwordB});
    f.store.createSession(a.id,hash('sessao-a'),Date.now()+60000);f.store.createSession(b.id,hash('sessao-b1'),Date.now()+60000);f.store.createSession(b.id,hash('sessao-b2'),Date.now()+60000);
    assert.equal(f.store.session(hash('sessao-b1')).mustChangePassword,true);assert.equal(f.store.login({username:'pessoa-b',password:passwordB}).mustChangePassword,true);
    assert.throws(()=>f.store.deactivateUser(b.id,a.id),/Troque sua senha temporária/);
    assert.throws(()=>f.store.changePassword(b.id,{currentPassword:'errada',newPassword:changedB}),/atual está incorreta/);
    assert.throws(()=>f.store.changePassword(b.id,{currentPassword:passwordB,newPassword:passwordB}),/diferente/);
    const changed=f.store.changePassword(b.id,{currentPassword:passwordB,newPassword:changedB});assert.equal(changed.mustChangePassword,false);
    assert.equal(f.store.session(hash('sessao-b1')),null);assert.equal(f.store.session(hash('sessao-b2')),null);assert.equal(f.store.session(hash('sessao-a')).id,a.id);
    assert.throws(()=>f.store.login({username:'pessoa-b',password:passwordB}),/Usuário ou senha incorretos/);assert.equal(f.store.login({username:'pessoa-b',password:changedB}).id,b.id);
    f.store.createSession(b.id,hash('sessao-b-nova'),Date.now()+60000);assert.equal(f.store.session(hash('sessao-b-nova')).id,b.id);
  }finally{f.done();}
});

test('qualquer usuário ativo pode gerenciar usuários e desativação revoga o acesso imediatamente',()=>{
  const f=fixture();try{
    const a=f.store.setup({username:'pessoa-a',name:'Pessoa A',password:passwordA});const b=f.store.createUser({username:'pessoa-b',name:'Pessoa B',password:passwordB});
    f.store.changePassword(b.id,{currentPassword:passwordB,newPassword:changedB});f.store.createSession(a.id,hash('sessao-a'),Date.now()+60000);f.store.createSession(b.id,hash('sessao-b'),Date.now()+60000);
    assert.equal(f.store.deactivateUser(b.id,a.id).active,false);assert.equal(f.store.session(hash('sessao-a')),null);assert.equal(f.store.session(hash('sessao-b')).id,b.id);
    assert.throws(()=>f.store.login({username:'pessoa-a',password:passwordA}),/Usuário ou senha incorretos/);assert.throws(()=>f.store.createSession(a.id,hash('nova-a'),Date.now()+60000),/desativada/);
    assert.throws(()=>f.store.deactivateUser(a.id,b.id),/Sua conta não está ativa/);
    const c=f.store.createUser({username:'pessoa-c',name:'Pessoa C',password:'Senha fictícia C, temporária 2026!'});assert.equal(c.active,true);
    assert.equal(f.store.list().filter(u=>u.active).length,2);assert.equal(f.store.deactivateUser(b.id,c.id).active,false);
  }finally{f.done();}
});

test('último usuário ativo nunca pode ser desativado, inclusive com outra conexão aberta',()=>{
  const f=fixture();let second;try{
    const a=f.store.setup({password:passwordA});assert.throws(()=>f.store.deactivateUser(a.id,a.id),/último usuário ativo/);
    const b=f.store.createUser({username:'outra-pessoa',name:'Outra pessoa',password:passwordB});f.store.changePassword(b.id,{currentPassword:passwordB,newPassword:changedB});
    second=createAccountsStore(f.dir);second.deactivateUser(b.id,a.id);assert.throws(()=>f.store.deactivateUser(b.id,b.id),/último usuário ativo/);assert.equal(f.store.list().filter(u=>u.active).length,1);
  }finally{second?.close();f.done();}
});

test('sessões pertencem a uma pessoa, expiram e podem ser revogadas sem afetar outras',()=>{
  const f=fixture();try{
    const a=f.store.setup({password:passwordA});f.store.createSession(a.id,hash('primeira'),Date.now()+60000);f.store.createSession(a.id,hash('segunda'),Date.now()+60000);
    assert.equal(f.store.session('não-é-token'),null);assert.equal(f.store.session(hash('desconhecida')),null);f.store.deleteSession(hash('primeira'));assert.equal(f.store.session(hash('primeira')),null);assert.equal(f.store.session(hash('segunda')).id,a.id);
    const db=new DatabaseSync(join(f.dir,'auth.sqlite'));db.prepare('UPDATE sessions SET expires=1 WHERE token=?').run(hash('segunda'));db.close();assert.equal(f.store.session(hash('segunda')),null);
    assert.throws(()=>f.store.createSession(a.id,hash('expirada'),Date.now()-1),/Sessão inválida/);assert.throws(()=>f.store.createSession(a.id,'valor-sem-hash',Date.now()+60000),/Sessão inválida/);
  }finally{f.done();}
});

test('migração preserva primeiro usuário, senha, sessões e tabelas de webhook/dispatch existentes',()=>{
  const dir=mkdtempSync(join(root,'legacy-'));let store;
  try{
    const salt='ficticio-salt-local',password=scryptSync(passwordA,salt,64).toString('hex');const db=new DatabaseSync(join(dir,'auth.sqlite'));
    db.exec('CREATE TABLE admin(id INTEGER PRIMARY KEY,salt TEXT NOT NULL,password TEXT NOT NULL); CREATE TABLE sessions(token TEXT PRIMARY KEY,expires INTEGER NOT NULL); CREATE TABLE webhook_receipts(event_id TEXT PRIMARY KEY,received_at INTEGER); CREATE TABLE dispatches(id TEXT PRIMARY KEY,status TEXT,updated_at INTEGER)');
    db.prepare('INSERT INTO admin VALUES(1,?,?)').run(salt,password);db.prepare('INSERT INTO sessions VALUES(?,?)').run(hash('sessao-antiga'),Date.now()+60000);db.prepare('INSERT INTO webhook_receipts VALUES(?,?)').run('evento-ficticio',1);db.prepare('INSERT INTO dispatches VALUES(?,?,?)').run('envio-ficticio','sent',1);db.close();
    store=createAccountsStore(dir);const migrated=store.login({password:passwordA});assert.equal(migrated.username,'admin');assert.equal(migrated.mustChangePassword,false);assert.equal(store.session(hash('sessao-antiga')).id,migrated.id);assert.equal(store.list().length,1);store.close();store=createAccountsStore(dir);assert.equal(store.login({password:passwordA}).id,migrated.id);assert.equal(store.list().length,1);
    const check=new DatabaseSync(join(dir,'auth.sqlite'));assert.equal(check.prepare('SELECT event_id FROM webhook_receipts').get().event_id,'evento-ficticio');assert.equal(check.prepare('SELECT status FROM dispatches').get().status,'sent');check.close();
    store.changePassword(migrated.id,{currentPassword:passwordA,newPassword:changedB});assert.equal(store.session(hash('sessao-antiga')),null);assert.equal(store.login({password:changedB}).id,migrated.id);
  }finally{store?.close();rmSync(dir,{recursive:true,force:true});}
});

test('contas e desativação persistem após reabrir SQLite sem credenciais no retorno',()=>{
  const dir=mkdtempSync(join(root,'persist-'));let store=createAccountsStore(dir);
  try{
    const a=store.setup({password:passwordA});const b=store.createUser({username:'pessoa-b',name:'Pessoa fictícia B',password:passwordB});store.createSession(a.id,hash('sessao-preservada'),Date.now()+60000);store.deactivateUser(a.id,b.id);store.close();store=createAccountsStore(dir);
    assert.equal(store.list().length,2);assert.equal(store.getPublicUser(b.id).active,false);assert.equal(store.session(hash('sessao-preservada')).id,a.id);assert.equal(store.login({password:passwordA}).id,a.id);assert(!JSON.stringify(store.list()).includes(passwordA));
  }finally{store.close();rmSync(dir,{recursive:true,force:true});}
});

test('validação rejeita usuário inválido, nome com HTML e senhas fora dos limites sem criar contas parciais',()=>{
  const f=fixture();try{
    f.store.setup({password:passwordA});
    for(const username of ['a','x y','<script>','../privado',42,'áccount'])assert.throws(()=>f.store.createUser({username,name:'Pessoa fictícia',password:passwordB}));
    for(const name of ['','<img onerror=x>','nome\u0000',100])assert.throws(()=>f.store.createUser({username:'teste-validacao',name,password:passwordB}));
    for(const password of ['curta','            ','x'.repeat(257),null])assert.throws(()=>f.store.createUser({username:'teste-validacao',name:'Pessoa fictícia',password}));
    assert.equal(f.store.list().length,1);assert.throws(()=>f.store.login({username:'inexistente',password:passwordA}),/Usuário ou senha incorretos/);assert.throws(()=>f.store.login({username:'admin',password:'errada'}),/Usuário ou senha incorretos/);
  }finally{f.done();}
});
