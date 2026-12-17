import {t,getLocale,formatNumber,localeHeader} from './i18n.js';
/* Mobile authoring is a view over the same graph and inspector as desktop. */
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const ui = {flowId:null,view:'list',sheet:null,advanced:false,routeSource:null,returnFocus:null,map:{x:20,y:20,scale:.55,fitted:false},focus:null};
let hooks = {}, current = {}, installed = false, pointers = new Map(), gesture = null, ignoreMapClickUntil = 0;
const action = (name,label,extra='',className='') => `<button type="button" class="button flat ${className}" data-mobile-editor-action="${name}" ${extra}>${label}</button>`;
const attrId = id => `data-node-id="${escapeHTML(id)}"`;
const nodeName = node => node?.label || current.types?.[node?.type] || t("Etapa sem nome");
const edgeName = edge => edge.sourcePort === 'afterFinish' ? t("Após finalizar pedido") : edge.condition?.type === 'exact' ? `“${edge.condition.value ?? ''}”` : edge.condition?.type === 'always' || !edge.condition ? t("Sempre") : edge.condition.value || edge.condition.type;
function graphNodes(draft,edges){
  const nodes=draft?.draft?.nodes || [], index=new Map(nodes.map(node=>[node.id,node])), seen=new Set(), ordered=[];
  const visit=start=>{const queue=[start];while(queue.length){const id=queue.shift();if(seen.has(id)||!index.has(id))continue;seen.add(id);ordered.push(index.get(id));edges.filter(edge=>edge.source===id).forEach(edge=>queue.push(edge.target));}};
  visit(draft?.draft?.start);nodes.filter(node=>node.type==='trigger').forEach(node=>visit(node.id));nodes.forEach(node=>visit(node.id));return ordered;
}
function routesFor(node,edges,nodes){
  const outgoing=edges.filter(edge=>edge.source===node.id);
  return `<div class="mobile-stage-routes" aria-label="${escapeHTML(t("Saídas de {name}",{name:nodeName(node)}))}">${outgoing.length ? outgoing.map(edge=>`<button type="button" class="mobile-route" data-mobile-editor-action="edit-edge" data-edge-id="${escapeHTML(edge.id)}" aria-label="${escapeHTML(t("Editar condição {condition}, destino {target}",{condition:edgeName(edge),target:nodeName(nodes.find(item=>item.id===edge.target))}))}"><span class="mobile-route-condition">${escapeHTML(edgeName(edge))}</span><span aria-hidden="true">→</span><span>${escapeHTML(nodeName(nodes.find(item=>item.id===edge.target)))}</span><span aria-hidden="true" class="mobile-route-edit">${t("Editar")}</span></button>`).join('') : `<p class="mobile-route-empty">${node.type==='end'?t("Fim do caminho."):t("Sem saída conectada.")}</p>`}${node.type!=='end'?action('add-route',t("+ Conectar saída"),attrId(node.id),'mobile-add-route'):''}</div>`;
}
function renderList(nodes,edges,selectedNode,start){
  return `<div class="mobile-stage-list" id="mobile-flow-list" role="tabpanel" aria-labelledby="mobile-tab-list">${nodes.map((node,index)=>`<article class="mobile-stage ${selectedNode===node.id?'is-selected':''}" data-node-id="${escapeHTML(node.id)}"><div class="mobile-stage-heading"><span class="mobile-stage-number" aria-hidden="true">${node.type==='trigger'?'↳':formatNumber(index+1)}</span><div><span class="mobile-stage-type">${escapeHTML(current.types?.[node.type]||node.type)}${node.id===start?t(" · Início"):''}${node.type==='trigger'?t(" · Global"):''}</span><h3>${escapeHTML(nodeName(node))}</h3></div>${selectedNode===node.id?`<span class="mobile-selected-dot" aria-label="${t("Selecionada")}"></span>`:''}</div><p class="mobile-stage-preview">${escapeHTML(node.type==='order'?t("{count} informação, uma única ficha",{count:node.steps?.length||1}):node.prompt||node.matchText||t("Sem mensagem configurada"))}</p><div class="mobile-stage-actions">${action('select-node',selectedNode===node.id?t("Selecionada"):t("Selecionar"),`${attrId(node.id)} aria-pressed="${selectedNode===node.id}"`)}${action('edit-node',t("Editar etapa"),attrId(node.id),'primary')}</div>${routesFor(node,edges,nodes)}</article>`).join('') || `<div class="empty"><h3>${t("Comece o fluxo")}</h3><p>${t("Adicione uma etapa e conecte suas saídas.")}</p></div>`}</div>`;
}
function renderMap(selectedNode,nodes,renderGraph){
  return `<section class="mobile-map-panel" id="mobile-flow-map" role="tabpanel" aria-labelledby="mobile-tab-map"><p class="mobile-map-help">${t("Arraste o fundo para explorar. Toque em uma etapa para selecionar; use Editar para abrir. As setas mantêm o mesmo grafo.")}</p><div class="mobile-map-controls" aria-label="${t("Controles do mapa")}">${action('map-zoom-out','−',`aria-label="${t("Diminuir mapa")}"`) }<output id="mobile-map-scale" aria-live="polite">${formatNumber(ui.map.scale,{style:'percent',maximumFractionDigits:0})}</output>${action('map-zoom-in','+',`aria-label="${t("Ampliar mapa")}"`)}${action('map-fit',t("Enquadrar"),`aria-label="${t("Enquadrar todo o fluxo")}"`)}</div><div class="mobile-map-viewport editor-board" tabindex="0" aria-label="${t("Mapa do fluxo. Use mais e menos para zoom, setas do teclado para mover.")}" role="region"><div class="mobile-map-content">${renderGraph?.()||''}</div></div><div class="mobile-map-selection"><span><small>${t("Etapa selecionada")}</small><strong>${escapeHTML(nodeName(nodes.find(node=>node.id===selectedNode)))}</strong></span>${action('edit-node',t("Editar"),`${attrId(selectedNode||'')} ${selectedNode?'':'disabled'}`,'primary')}</div></section>`;
}
function basicInspector(node,renderInspector){
  if(ui.advanced)return `<div class="mobile-advanced-note">${t("Edição avançada. Para organizar fluxos complexos, prefira uma tela de computador.")}</div>${renderInspector(node)}`;
  if(['message','ask'].includes(node.type))return `<form id="node-form" class="stack"><label>${t("Nome da etapa")}<input name="label" value="${escapeHTML(node.label||'')}"></label><label>${t("Tipo de etapa")}<select name="type"><option value="message"${node.type==='message'?' selected':''}>${t("Enviar mensagem")}</option><option value="ask"${node.type==='ask'?' selected':''}>${t("Perguntar")}</option></select></label><label>${node.type==='ask'?t("Pergunta a enviar"):t("Mensagem a enviar")}<textarea name="prompt">${escapeHTML(node.prompt||'')}</textarea></label><p class="mobile-basic-help">${node.type==='ask'?t("A pergunta aguarda uma resposta. Edite as condições e os destinos nas saídas da lista."):t("Envia a mensagem e segue a saída automática conectada.")}</p></form><div class="mobile-advanced-note"><p>${t("Variáveis, agendamento e regras avançadas ficam mais fáceis no computador.")}</p>${action('advanced-inspector',t("Abrir edição avançada"))}</div>`;
  return `<div class="stack"><p>${escapeHTML(t("Esta etapa usa {type}. Seu conteúdo e suas conexões estão preservados.",{type:current.types?.[node.type]||node.type}))}</p>${node.type==='order'?`<ol class="mobile-order-summary">${(node.steps?.length?node.steps:[{label:node.label,prompt:node.prompt,responseType:node.responseType}]).map(step=>`<li><strong>${escapeHTML(step.label||t("Sem rótulo"))}</strong><span>${escapeHTML(step.responseType==='image'?t("Foto"):step.responseType==='document'?t("Documento / PDF"):t("Mensagem"))}</span></li>`).join('')}</ol>`:''}<div class="mobile-advanced-note"><p>${t("Use um computador para editar esta etapa avançada com mais espaço. A lista permite revisar e conectar os caminhos.")}</p>${action('advanced-inspector',t("Abrir edição avançada"))}</div></div>`;
}
function renderSheet(nodes,renderInspector){
  if(ui.sheet==='node'){
    const node=nodes.find(item=>item.id===current.selectedNode);if(!node){ui.sheet=null;return '';}
    return `<dialog id="mobile-node-sheet" class="mobile-editor-sheet" aria-labelledby="mobile-inspector-title"><header class="mobile-sheet-header"><div><small>${t("Editar etapa")}</small><h2 id="mobile-inspector-title">${escapeHTML(nodeName(node))}</h2></div>${action('close-sheet',t("Concluir"),`aria-label="${t("Concluir edição da etapa")}"`)}</header><div class="mobile-sheet-body editor-inspector">${basicInspector(node,renderInspector)}</div><footer class="mobile-sheet-footer"><span>${t("As mudanças ficam no rascunho.")}</span>${action('close-sheet',t("Voltar às etapas"))}</footer></dialog>`;
  }
  if(ui.sheet==='route'){
    const source=nodes.find(node=>node.id===ui.routeSource);if(!source){ui.sheet=null;return '';}
    return `<dialog id="mobile-route-sheet" class="mobile-editor-sheet" aria-labelledby="mobile-route-title"><header class="mobile-sheet-header"><h2 id="mobile-route-title">${t("Conectar saída")}</h2>${action('close-sheet',t("Cancelar"))}</header><form class="mobile-sheet-body stack" data-mobile-editor-form="route"><p>${escapeHTML(t("De {name} para outra etapa do mesmo fluxo.",{name:nodeName(source)}))}</p><input type="hidden" name="source" value="${escapeHTML(source.id)}">${source.type==='order'?`<label>${t("Quando sair")}<select name="sourcePort"><option value="next">${t("Após concluir coleta")}</option><option value="afterFinish">${t("Após finalizar pedido")}</option></select></label>`:'<input type="hidden" name="sourcePort" value="next">'}<label>${t("Condição da seta")}<select name="conditionType"><option value="exact"${['ask','menu','yesno'].includes(source.type)?' selected':''}>${t("Resposta exata")}</option><option value="always"${!['ask','menu','yesno'].includes(source.type)?' selected':''}>${t("Automaticamente")}</option></select></label><label data-mobile-condition-value>${t("Resposta esperada")}<input name="value" placeholder="${t("Ex.: 1")}" autocomplete="off"></label><label>${t("Etapa de destino")}<select name="target" required>${nodes.filter(node=>node.type!=='trigger').map(node=>`<option value="${escapeHTML(node.id)}">${escapeHTML(nodeName(node))}</option>`).join('')}</select></label><p class="mobile-route-feedback" role="alert"></p><button class="button primary" type="submit">${t("Criar conexão")}</button></form></dialog>`;
  }return '';
}
export function renderMobileEditor(options){
  current=options;
  if(ui.flowId!==options.draft?.id){ui.flowId=options.draft?.id;ui.sheet=null;ui.view='list';ui.map={x:20,y:20,scale:.55,fitted:false};}
  const nodes=graphNodes(options.draft,options.edges||[]),edges=options.edges||[];
  return `<section class="mobile-flow-editor" aria-label="${t("Editor de fluxo para toque")}"><div class="mobile-editor-intro"><strong>${t("Edição básica por etapas")}</strong><p>${t("Envie, pergunte e conecte os caminhos. Para configurar automações avançadas, abra no computador.")}</p></div><div class="mobile-editor-tabs" role="tablist" aria-label="${t("Visualização do fluxo")}"><button type="button" id="mobile-tab-list" role="tab" aria-selected="${ui.view==='list'}" aria-controls="mobile-flow-list" data-mobile-editor-action="view-list">${t("Etapas")} <span>${formatNumber(nodes.length)}</span></button><button type="button" id="mobile-tab-map" role="tab" aria-selected="${ui.view==='map'}" aria-controls="mobile-flow-map" data-mobile-editor-action="view-map">${t("Mapa avançado")}</button></div>${ui.view==='list'?renderList(nodes,edges,options.selectedNode,options.draft?.draft?.start):renderMap(options.selectedNode,nodes,options.renderGraph)}<div class="mobile-add-stage"><label for="mobile-new-node-type">${t("Adicionar etapa")}</label><div><select id="mobile-new-node-type">${Object.entries(options.types||{}).filter(([type])=>['message','ask'].includes(type)).map(([type,label])=>`<option value="${escapeHTML(type)}">${escapeHTML(label)}</option>`).join('')}</select>${action('add-node',t("Adicionar"),`aria-label="${t("Adicionar etapa ao fluxo")}"`,'primary')}</div></div>${renderSheet(nodes,options.renderInspector)}</section>`;
}
function render(){hooks.onRender?.();}
function sync(){return hooks.onSyncNode?.();}
function closeSheet(){sync();const returnFocus=ui.returnFocus;ui.sheet=null;ui.focus=null;render();if(returnFocus)requestAnimationFrame(()=>document.querySelector(returnFocus)?.focus({preventScroll:true}));}
function openNode(id,element){
  if(!id)return;sync();ui.returnFocus=`.mobile-stage[data-node-id="${CSS.escape(id)}"] [data-mobile-editor-action="edit-node"]`;ui.sheet='node';ui.advanced=false;ui.focus=null;
  if(current.selectedNode!==id)hooks.onSelectNode?.(id);else render();
}
function updateMap(){
  const content=document.querySelector('.mobile-map-content');if(!content)return;
  content.style.transform=`translate(${ui.map.x}px,${ui.map.y}px) scale(${ui.map.scale})`;
  const output=document.querySelector('#mobile-map-scale');if(output)output.textContent=formatNumber(ui.map.scale,{style:'percent',maximumFractionDigits:0});
}
function zoom(factor,cx,cy){
  const viewport=document.querySelector('.mobile-map-viewport');if(!viewport)return;
  const old=ui.map.scale,next=Math.max(.12,Math.min(2,old*factor));cx??=viewport.clientWidth/2;cy??=viewport.clientHeight/2;
  ui.map.x=cx-(cx-ui.map.x)*next/old;ui.map.y=cy-(cy-ui.map.y)*next/old;ui.map.scale=next;ui.map.fitted=true;updateMap();
}
function fitMap(){
  const viewport=document.querySelector('.mobile-map-viewport'),graph=viewport?.querySelector('.graph');if(!graph)return;
  const width=graph.offsetWidth,height=graph.offsetHeight,scale=Math.max(.08,Math.min(.85,(viewport.clientWidth-32)/width,(viewport.clientHeight-32)/height));
  ui.map={scale,x:(viewport.clientWidth-width*scale)/2,y:(viewport.clientHeight-height*scale)/2,fitted:true};updateMap();
}
function rememberFocus(target){
  if(!target.closest('#mobile-node-sheet')||!target.matches('input,select,textarea'))return;
  const fields=[...document.querySelectorAll('#mobile-node-sheet input,#mobile-node-sheet select,#mobile-node-sheet textarea')];ui.focus={index:fields.indexOf(target),name:target.name,start:target.selectionStart,end:target.selectionEnd};
}
function install(){
  if(installed)return;installed=true;
  if(!document.querySelector('link[data-mobile-editor-style]')){const link=document.createElement('link');link.rel='stylesheet';link.href=new URL('./mobile-editor.css',import.meta.url).href;link.dataset.mobileEditorStyle='';document.head.append(link);}
  document.addEventListener('focusin',event=>rememberFocus(event.target));
  document.addEventListener('input',event=>rememberFocus(event.target),true);
  document.addEventListener('click',event=>{
    const control=event.target.closest('[data-mobile-editor-action]');if(!control||control.disabled)return;event.preventDefault();event.stopPropagation();
    const command=control.dataset.mobileEditorAction,id=control.dataset.nodeId;
    if(command==='view-list'||command==='view-map'){sync();ui.view=command==='view-list'?'list':'map';render();return;}
    if(command==='select-node'){sync();hooks.onSelectNode?.(id);return;}
    if(command==='edit-node'){openNode(id,control);return;}
    if(command==='close-sheet'){closeSheet();return;}
    if(command==='advanced-inspector'){sync();ui.advanced=true;ui.focus=null;render();return;}
    if(command==='edit-edge'){sync();hooks.onEditEdge?.(control.dataset.edgeId);return;}
    if(command==='add-route'){sync();ui.routeSource=id;ui.sheet='route';ui.returnFocus=`.mobile-stage[data-node-id="${CSS.escape(id)}"] [data-mobile-editor-action="add-route"]`;render();return;}
    if(command==='add-node'){sync();hooks.onAddNode?.(document.querySelector('#mobile-new-node-type')?.value||'message');return;}
    if(command==='map-fit'){fitMap();return;}
    if(command==='map-zoom-in'){zoom(1.25);return;}
    if(command==='map-zoom-out'){zoom(.8);return;}
  },true);
  document.addEventListener('click',event=>{const node=event.target.closest('.mobile-map-viewport .node-body');if(node){event.preventDefault();event.stopImmediatePropagation();if(performance.now()<ignoreMapClickUntil)return;sync();hooks.onSelectNode?.(node.dataset.id);}},true);
  document.addEventListener('change',event=>{if(event.target.closest('#mobile-route-sheet')&&event.target.name==='conditionType')updateRouteFields();});
  document.addEventListener('submit',event=>{
    if(!event.target.matches('[data-mobile-editor-form="route"]'))return;event.preventDefault();event.stopImmediatePropagation();
    const data=new FormData(event.target),value=String(data.get('value')||'').trim(),type=data.get('conditionType'),feedback=event.target.querySelector('.mobile-route-feedback');
    if(type==='exact'&&!value){feedback.textContent=t("Digite a resposta exata para esta conexão.");event.target.elements.value.focus();return;}
    const edge={source:String(data.get('source')),target:String(data.get('target')),sourcePort:String(data.get('sourcePort')||'next'),condition:type==='exact'?{type:'exact',value}:{type:'always'}};
    const duplicate=(current.edges||[]).some(item=>item.source===edge.source&&(item.sourcePort||'next')===edge.sourcePort&&item.condition?.type===edge.condition.type&&(item.condition?.value||'')===(edge.condition.value||''));
    if(duplicate){feedback.textContent=t("Essa saída já tem uma conexão. Edite a seta existente para alterar seu destino.");return;}
    ui.sheet=null;ui.focus=null;hooks.onAddEdge?.(edge);
  },true);
  document.addEventListener('pointerdown',event=>{
    const viewport=event.target.closest('.mobile-map-viewport');if(!viewport||event.target.closest('.connector-out,.connector-in,.edge-hit'))return;
    // Pan on touch never accidentally moves graph nodes. Desktop dragging remains unchanged.
    event.preventDefault();event.stopPropagation();viewport.setPointerCapture(event.pointerId);pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    gesture={lastX:event.clientX,lastY:event.clientY,startX:event.clientX,startY:event.clientY,node:event.target.closest('.node-body')?.dataset.id,moved:false,distance:pointers.size===2?distance():null};
  },true);
  document.addEventListener('pointermove',event=>{
    if(!pointers.has(event.pointerId)||!gesture)return;event.preventDefault();pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if(pointers.size===2){const d=distance(),rect=document.querySelector('.mobile-map-viewport').getBoundingClientRect(),pts=[...pointers.values()];if(gesture.distance)zoom(d/gesture.distance,(pts[0].x+pts[1].x)/2-rect.left,(pts[0].y+pts[1].y)/2-rect.top);gesture.distance=d;gesture.moved=true;}
    else{const dx=event.clientX-gesture.lastX,dy=event.clientY-gesture.lastY;ui.map.x+=dx;ui.map.y+=dy;ui.map.fitted=true;if(Math.hypot(event.clientX-gesture.startX,event.clientY-gesture.startY)>5)gesture.moved=true;updateMap();}
    gesture.lastX=event.clientX;gesture.lastY=event.clientY;
  },{capture:true,passive:false});
  const endPointer=event=>{if(!pointers.has(event.pointerId))return;event.stopPropagation();pointers.delete(event.pointerId);if(gesture?.moved)ignoreMapClickUntil=performance.now()+400;if(!pointers.size)gesture=null;else if(gesture)gesture.distance=null;};
  document.addEventListener('pointerup',endPointer,true);document.addEventListener('pointercancel',endPointer,true);
  document.addEventListener('keydown',event=>{
    const tab=event.target.closest('.mobile-editor-tabs [role=tab]');if(tab&&['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();const next=event.key==='Home'?'view-list':event.key==='End'?'view-map':tab.dataset.mobileEditorAction==='view-list'?'view-map':'view-list';document.querySelector(`[data-mobile-editor-action="${next}"]`)?.click();requestAnimationFrame(()=>document.querySelector(`[data-mobile-editor-action="${next}"]`)?.focus());return;}
    if(!event.target.matches('.mobile-map-viewport'))return;
    if(['+','=','-'].includes(event.key)){event.preventDefault();zoom(event.key==='-'?.8:1.25);}
    else if(event.key==='Home'){event.preventDefault();fitMap();}
    else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();ui.map.x+=event.key==='ArrowLeft'?40:event.key==='ArrowRight'?-40:0;ui.map.y+=event.key==='ArrowUp'?40:event.key==='ArrowDown'?-40:0;updateMap();}
  });
}
function distance(){const points=[...pointers.values()];return points.length===2?Math.hypot(points[0].x-points[1].x,points[0].y-points[1].y):0;}
function updateRouteFields(){const form=document.querySelector('[data-mobile-editor-form="route"]');if(!form)return;const exact=form.elements.conditionType.value==='exact',label=form.querySelector('[data-mobile-condition-value]');label.hidden=!exact;form.elements.value.required=exact;}
export function bindMobileEditor(callbacks){
  hooks=callbacks;install();
  if(!document.querySelector('.mobile-flow-editor'))return;
  const dialog=document.querySelector('#mobile-node-sheet,#mobile-route-sheet');
  if(dialog){
    if(!dialog.open)dialog.showModal();
    dialog.addEventListener('cancel',event=>{event.preventDefault();closeSheet();},{once:true});
    dialog.addEventListener('click',event=>{if(event.target===dialog){const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)closeSheet();}});
    if(ui.sheet==='node'&&ui.focus){const fields=[...dialog.querySelectorAll('input,select,textarea')],field=fields[ui.focus.index];if(field&&field.name===ui.focus.name){field.focus({preventScroll:true});try{field.setSelectionRange(ui.focus.start,ui.focus.end);}catch{}}}
    updateRouteFields();
  }
  if(ui.view==='map')requestAnimationFrame(()=>{if(!ui.map.fitted)fitMap();else updateMap();});
}
