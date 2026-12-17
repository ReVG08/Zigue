// Native validation uses the selected interface language, never browser locale or user-entered labels.
let bound=false;
const ownedMessages=new WeakMap();
function clearOwned(control){
  if(!control||typeof control.setCustomValidity!=='function'||!ownedMessages.has(control))return;
  const previous=ownedMessages.get(control);
  if(control.validationMessage===previous)control.setCustomValidity('');
  ownedMessages.delete(control);
}
export function bindLocalizedValidation({t,formatNumber}={}){
  if(bound||typeof document==='undefined'||typeof t!=='function')return;bound=true;
  document.addEventListener('invalid',event=>{
    const control=event.target;if(typeof control?.setCustomValidity!=='function'||!control.willValidate)return;
    clearOwned(control);
    // A business rule may have supplied its own error; do not replace it.
    if(control.validity.customError)return;
    const v=control.validity;let source='',params={};
    if(v.valueMissing)source=control.matches('select')?'Selecione uma opção.':['checkbox','radio'].includes(control.type)?'Marque esta opção para continuar.':'Preencha este campo.';
    else if(v.typeMismatch||v.patternMismatch)source='Informe um valor no formato solicitado.';
    else if(v.tooShort){source='Mínimo de caracteres: {count}.';params.count=control.minLength;}
    else if(v.tooLong){source='Máximo de caracteres: {count}.';params.count=control.maxLength;}
    else if(v.rangeUnderflow||v.rangeOverflow)source='O valor está fora do intervalo permitido.';
    else if(v.stepMismatch)source='Use um valor permitido para este campo.';
    else if(v.badInput)source='Digite um valor válido.';
    else if(!v.valid)source='Confira o valor deste campo.';
    if(!source)return;
    const message=t(source,params);control.setCustomValidity(message);ownedMessages.set(control,message);
  },true);
  document.addEventListener('input',event=>clearOwned(event.target),true);
  document.addEventListener('change',event=>clearOwned(event.target),true);
  document.addEventListener('zigue:locale',()=>document.querySelectorAll('input,select,textarea').forEach(clearOwned));
}
