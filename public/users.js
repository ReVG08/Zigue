import {t,getLocale,formatNumber,localeHeader,languageSelector} from './i18n.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let apiCall=null,onSessionChanged=async()=>{},getSession=()=>({});
let users=null,loadError='',notice=null,loading=false,submitting=false,bound=false,loadedFor=null,lastLoaded=0;
const active=user=>user.active!==false;
const currentId=()=>getSession()?.user?.id||null;
const status=()=>notice?`<div class="users-feedback ${notice.error?'users-error':'users-success'}" role="${notice.error?'alert':'status'}">${esc(notice.text)}</div>`:'';
function ensureStyles(){if(!document.querySelector('link[data-users-styles]')){const link=document.createElement('link');link.rel='stylesheet';link.href='/users.css';link.dataset.usersStyles='1';document.head.append(link);}}
export function initializeUsers(options={}){
  if(typeof options.api==='function')apiCall=options.api;
  if(typeof options.onSessionChanged==='function')onSessionChanged=options.onSessionChanged;
  if(typeof options.getSession==='function')getSession=options.getSession;
  ensureStyles();bindUsersUI();
}
function replaceSettings(){
  const container=document.querySelector('#users-settings');if(!container)return;
  // Keep the live form: async list updates must not serialize or clear passwords.
  const form=container.querySelector('[data-users-form="create"]');
  const focused=form?.contains(document.activeElement)?document.activeElement:null;
  const selection=focused&&typeof focused.selectionStart==='number'?{start:focused.selectionStart,end:focused.selectionEnd,direction:focused.selectionDirection}:null;
  const template=document.createElement('template');template.innerHTML=renderUsersSettings();
  const next=template.content.firstElementChild;
  if(form)next.querySelector('[data-users-form="create"]')?.replaceWith(form);
  container.replaceWith(next);
  if(focused?.isConnected){focused.focus({preventScroll:true});if(selection)focused.setSelectionRange(selection.start,selection.end,selection.direction||'none');}
}
function setNotice(text,error=false){notice={text,error};replaceSettings();}
export async function refreshUsers(){
  if(!apiCall)throw new Error(t("A gestão de usuários ainda está iniciando."));
  if(loading)return;loading=true;loadError='';replaceSettings();
  try{const data=await apiCall('/api/users');users=Array.isArray(data.users)?data.users:[];lastLoaded=Date.now();loadedFor=currentId();}
  catch(error){loadError=String(error.message||t("Não foi possível carregar as contas."));}
  finally{loading=false;replaceSettings();}
}
export function renderUsersSettings(){
  const list=users||[],activeCount=list.filter(active).length;
  return `<section id="users-settings" class="panel users-settings" aria-labelledby="users-settings-title"><div class="panel-header"><div><h2 id="users-settings-title">${t("Usuários")}</h2><p class="muted users-intro">${t("Contas individuais para as pessoas da mesma instância.")}</p></div><button type="button" class="button small" data-users-action="refresh" ${loading?'disabled':''}>${loading?t("Atualizando…"):t("Atualizar usuários")}</button></div><div class="notice users-access-warning"><strong>${t("Todos os usuários ativos têm acesso completo.")}</strong><p>${t("Isso inclui conversas, arquivos, fluxos, pedidos, configurações e gestão de outros usuários. Esta versão não tem níveis de permissão. O cadastro público está desativado.")}</p></div>${status()}${loadError?`<div class="users-feedback users-error" role="alert">${esc(loadError)}</div>`:''}<div class="users-layout"><div><h3>${t("Contas da instância")}</h3><p class="muted users-note">${t("Desativar uma conta encerra imediatamente suas sessões. Ao menos uma conta deve permanecer ativa.")}</p>${users===null?`<p class="users-loading" role="status">${t("Carregando usuários…")}</p>`:`<div class="table-wrap users-table"><table><thead><tr><th>${t("Pessoa")}</th><th>${t("Usuário")}</th><th>${t("Acesso")}</th><th><span class="visually-hidden">${t("Ações da conta")}</span></th></tr></thead><tbody>${list.map(user=>`<tr data-user-row="${esc(user.id)}"><td><strong>${esc(user.name||user.username)}</strong>${currentId()===user.id?`<small>${t("Seu acesso")}</small>`:''}</td><td>${esc(user.username)}</td><td><span class="badge ${active(user)?'green':''}">${active(user)?t("Ativo"):t("Desativado")}</span>${active(user)&&user.mustChangePassword?`<small>${t("Troca de senha pendente")}</small>`:''}</td><td>${active(user)?`<button type="button" class="button small danger" data-users-action="deactivate" data-user-id="${esc(user.id)}" ${activeCount<=1?`disabled title="${t("É necessário manter um usuário ativo.")}"`:''}>${t("Desativar acesso")}</button>`:`<span class="muted users-disabled-label">${t("Sem acesso")}</span>`}</td></tr>`).join('')||`<tr><td colspan="4">${t("Nenhuma conta encontrada.")}</td></tr>`}</tbody></table></div>`}</div><div class="users-create"><h3>${t("Adicionar usuário")}</h3><p class="muted users-note">${t("Defina uma senha temporária e informe-a diretamente à pessoa. Ela deverá trocar a senha no primeiro acesso.")}</p><form data-users-form="create" class="stack tight" autocomplete="off"><label>${t("Nome da pessoa")}<input name="name" required maxlength="100" autocomplete="off"></label><label>${t("Usuário de acesso")}<input name="username" required minlength="3" maxlength="40" pattern="[A-Za-z0-9._-]+" autocapitalize="none" spellcheck="false" autocomplete="off" aria-describedby="users-username-help"></label><small id="users-username-help">${t("Use letras, números, ponto, hífen ou sublinhado.")}</small><label>${t("Senha temporária")}<input name="password" type="password" required minlength="12" maxlength="256" autocomplete="new-password" aria-describedby="users-password-help"></label><small id="users-password-help">${t("No mínimo 12 caracteres. A senha não será exibida após a criação.")}</small><label class="check users-consent"><input type="checkbox" name="fullAccessConsent" required><span>${t("Entendo que esta pessoa terá acesso completo, inclusive à gestão de usuários.")}</span></label><button type="submit" class="button primary" ${submitting?'disabled':''}>${submitting?t("Criando conta…"):t("Criar conta com acesso completo")}</button><p class="users-note muted">${t("As ações serão registradas com a identidade individual. Nenhum e-mail será enviado automaticamente.")}</p></form></div></div></section>`;
}
export function renderPasswordChange(user={}){
  return `<main class="users-password-gate" id="main"><section class="panel users-password-panel"><a class="users-brand" href="#dashboard"><img data-brand-logo src="/logo.svg" alt="" width="42" height="42"><strong data-brand-name>Zigue</strong></a><div class="mobile-language" style="margin-bottom:16px">${languageSelector({id:"password-language"})}</div><span class="badge yellow">${t("Primeiro acesso")}</span><h1>${t("Troque sua senha temporária")}</h1><p>${esc(t("Olá, {name}. Escolha uma senha própria para liberar o acesso à instância.",{name:user.name||user.username||t("pessoa usuária")}))}</p><div class="notice users-gate-notice">${t("Sua conta tem acesso completo, incluindo arquivos, configurações e gestão de usuários.")}</div><form data-users-form="password" class="stack" autocomplete="on"><label>${t("Senha temporária atual")}<input name="currentPassword" type="password" required maxlength="256" autocomplete="current-password" autofocus></label><label>${t("Nova senha")}<input name="newPassword" type="password" required minlength="12" maxlength="256" autocomplete="new-password"></label><label>${t("Confirmar nova senha")}<input name="confirmPassword" type="password" required minlength="12" maxlength="256" autocomplete="new-password"></label><div id="users-password-error" role="alert"></div><button type="submit" class="button primary">${t("Trocar senha e entrar")}</button><button type="button" class="button flat" data-users-action="logout">${t("Sair desta conta")}</button></form></section></main>`;
}
function showPasswordError(message){const container=document.querySelector('#users-password-error');if(container){container.className='users-feedback users-error';container.textContent=message;}}
function openDeactivation(id){
  const user=users?.find(item=>item.id===id);if(!user)return;
  if(users.filter(active).length<=1){setNotice(t("Não é possível desativar o último usuário ativo."),true);return;}
  document.querySelector('#users-deactivate-dialog')?.remove();
  const dialog=document.createElement('dialog');dialog.id='users-deactivate-dialog';dialog.setAttribute('aria-labelledby','users-deactivate-title');dialog.innerHTML=`<form data-users-form="deactivate" data-user-id="${esc(user.id)}" class="stack"><h2 id="users-deactivate-title">${t("Desativar acesso?")}</h2><p>${esc(t("O acesso de {name} ({username}) será desativado e todas as sessões dessa conta serão encerradas.",{name:user.name||user.username,username:user.username}))}</p><p class="muted users-note">${t("O histórico das ações e os dados da instância permanecem preservados.")}</p><div id="users-deactivate-error" role="alert"></div><div class="actions"><button type="submit" class="button danger">${t("Desativar acesso agora")}</button><button type="button" class="button" data-users-action="cancel-deactivate">${t("Cancelar")}</button></div></form>`;document.body.append(dialog);dialog.showModal();
}
async function createUser(form){
  if(!form.reportValidity())return;
  const values=new FormData(form);
  if(!values.has('fullAccessConsent'))throw new Error(t("Confirme o aviso de acesso completo antes de criar a conta."));
  const payload={name:String(values.get('name')||'').trim(),username:String(values.get('username')||'').trim(),password:String(values.get('password')||'')};
  const result=await apiCall('/api/users','POST',payload);users=Array.isArray(result.users)?result.users:users;form.reset();form.querySelector('[data-users-create-error]')?.remove();
  notice={text:t("Conta criada para {username}. A pessoa deverá trocar a senha temporária no primeiro acesso.",{username:payload.username}),error:false};
  if(!Array.isArray(result.users))await refreshUsers();else replaceSettings();
}
async function deactivateUser(form){
  const id=form.dataset.userId,result=await apiCall('/api/users/'+encodeURIComponent(id)+'/deactivate','POST',{});
  users=Array.isArray(result.users)?result.users:users;document.querySelector('#users-deactivate-dialog')?.close();document.querySelector('#users-deactivate-dialog')?.remove();
  notice={text:t("Acesso desativado. As sessões da conta foram encerradas."),error:false};
  if(currentId()===id){users=null;loadedFor=null;await onSessionChanged();}
  else if(!Array.isArray(result.users))await refreshUsers();else replaceSettings();
}
async function changePassword(form){
  if(!form.reportValidity())return;
  const values=new FormData(form),currentPassword=String(values.get('currentPassword')||''),newPassword=String(values.get('newPassword')||'');
  if(newPassword!==String(values.get('confirmPassword')||''))throw new Error(t("A confirmação deve ser igual à nova senha."));
  if(newPassword===currentPassword)throw new Error(t("Escolha uma senha diferente da temporária."));
  await apiCall('/api/account/password','POST',{currentPassword,newPassword});form.reset();users=null;loadedFor=null;await onSessionChanged();
}
export function bindUsersUI(){
  ensureStyles();
  if(!bound){
    bound=true;
    document.addEventListener('click',async event=>{
      const button=event.target.closest('[data-users-action]');if(!button)return;
      const action=button.dataset.usersAction;
      if(action==='deactivate'){event.preventDefault();openDeactivation(button.dataset.userId);return;}
      if(action==='cancel-deactivate'){event.preventDefault();document.querySelector('#users-deactivate-dialog')?.close();return;}
      if(!['refresh','logout'].includes(action))return;event.preventDefault();button.disabled=true;
      try{if(action==='refresh'){notice=null;await refreshUsers();}else{await apiCall('/api/logout','POST',{});users=null;loadedFor=null;await onSessionChanged();}}
      catch(error){setNotice(String(error.message||t("Não foi possível concluir a ação.")),true);}
      finally{if(button.isConnected)button.disabled=false;}
    });
    document.addEventListener('submit',async event=>{
      const form=event.target;if(!form.matches('[data-users-form]'))return;event.preventDefault();if(!apiCall)return;
      const type=form.dataset.usersForm,button=form.querySelector('button[type=submit]');if(button?.disabled)return;if(button)button.disabled=true;
      try{if(type==='create')await createUser(form);else if(type==='deactivate')await deactivateUser(form);else if(type==='password')await changePassword(form);}
      catch(error){const message=String(error.message||t("Não foi possível concluir a ação."));if(type==='password')showPasswordError(message);else if(type==='deactivate'){const target=document.querySelector('#users-deactivate-error');if(target){target.className='users-feedback users-error';target.textContent=message;}}else{notice={text:message,error:true};const target=document.querySelector('#users-settings');let feedback=target?.querySelector('[data-users-create-error]');if(!feedback&&target){feedback=document.createElement('div');feedback.dataset.usersCreateError='1';feedback.className='users-feedback users-error';feedback.setAttribute('role','alert');form.prepend(feedback);}if(feedback)feedback.textContent=message;}}
      finally{if(button?.isConnected)button.disabled=false;submitting=false;}
    });
  }
  if(document.querySelector('#users-settings')&&apiCall&&!loading){const changed=loadedFor!==currentId();if(changed){users=null;notice=null;}if(changed||users===null||Date.now()-lastLoaded>30000)queueMicrotask(()=>refreshUsers().catch(()=>{}));}
}
