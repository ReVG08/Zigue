import { getLocale, formatNumber, fileControl } from './i18n.js';
import { catalogs, warningSources } from './i18n-flow-transfer.js';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tr = (source, params = {}) => (catalogs[getLocale()]?.[source] || source).replace(/\{(\w+)\}/g, (_, key) => params[key] === undefined ? '—' : typeof params[key] === 'number' ? formatNumber(params[key]) : String(params[key]));
let api, getState = () => ({}), onImported = async () => {}, bound = false, exportId = '', exportVersion = 'draft', preview = null, busy = false, notice = '', error = '', open = false, file = null;
function replace() {
 const container = document.querySelector('#flow-transfer-settings'); if (!container) return; open = container.open;
 const focus = document.activeElement?.id;
 const template = document.createElement('template'); template.innerHTML = renderFlowTransferSettings();
 container.replaceWith(template.content.firstElementChild);
 if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
}
export function initializeFlowTransfer(options = {}) {
 if (typeof options.api === 'function') api = options.api;
 if (typeof options.getState === 'function') getState = options.getState;
 if (typeof options.onImported === 'function') onImported = options.onImported;
 if (!document.querySelector('link[data-flow-transfer-style]')) { const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = '/flow-transfer.css'; link.dataset.flowTransferStyle = '1'; document.head.append(link); }
 if (bound) return; bound = true;
 document.addEventListener('toggle', event => { if (event.target.id === 'flow-transfer-settings') open = event.target.open; }, true);
 document.addEventListener('change', async event => {
  if (!event.target.closest('#flow-transfer-settings')) return;
  if (event.target.id === 'flow-transfer-flow' || event.target.id === 'flow-transfer-version') {
   exportId = document.querySelector('#flow-transfer-flow').value; exportVersion = document.querySelector('#flow-transfer-version').value; preview = null; notice = ''; error = ''; replace();
  }
  if (event.target.id === 'flow-transfer-file') { file = event.target.files?.[0] || null; preview = null; notice = ''; error = ''; replace(); }
  if (event.target.id === 'flow-transfer-confirm') document.querySelector('#flow-transfer-finish').disabled = !event.target.checked || busy;
 });
 document.addEventListener('submit', async event => {
  const kind = event.target.dataset.transferForm; if (!kind) return; event.preventDefault(); if (busy) return;
  busy = true; notice = ''; error = ''; preview = null; open = true; replace();
  try {
   if (kind === 'export') {
    const data = await api('/api/flows/export/preview', 'POST', { flowId: exportId, version: exportVersion }); preview = { kind, data, flowId: exportId, version: exportVersion };
   } else {
    if (!file) throw new Error(tr('Selecione um arquivo JSON antes de abrir a prévia.'));
    if (file.size > 1024 * 1024) throw new Error(tr('O arquivo excede os limites de segurança de importação.'));
    let document; try { document = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()); } catch { throw new Error(tr('Arquivo de fluxo inválido. Use um JSON Zigue válido.')); }
    const data = await api('/api/flows/import/preview', 'POST', { document }); preview = { kind, data };
   }
  } catch (failure) { error = failure.message; }
  finally { busy = false; replace(); document.querySelector('#flow-transfer-preview-title')?.focus(); }
 });
 document.addEventListener('click', async event => {
  const button = event.target.closest('[data-transfer-finish]'); if (!button || busy || !preview || !document.querySelector('#flow-transfer-confirm')?.checked) return;
  const selected = preview; busy = true; error = ''; notice = ''; replace();
  try {
   if (selected.kind === 'export') {
    const result = await api('/api/flows/export', 'POST', { flowId: selected.flowId, version: selected.version, previewHash: selected.data.fingerprint, confirm: true });
    const blob = new Blob([JSON.stringify(result.document, null, 2) + '\n'], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = result.filename || 'zigue-flow.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000); notice = tr('JSON exportado. Guarde-o com o cuidado necessário ao conteúdo escrito no fluxo.');
   } else {
    const result = await api('/api/flows/import', 'POST', { document: selected.data.document, previewHash: selected.data.fingerprint, confirm: true });
    await onImported(result); notice = tr('Fluxo importado como novo rascunho. Revise as referências antes de publicar.'); file = null;
   }
   preview = null;
  } catch (failure) { error = failure.message; preview = null; }
  finally { busy = false; replace(); }
 });
}
function renderPreview() {
 if (!preview) return '';
 const { data, kind } = preview, summary = data.summary || {};
 return `<section class="flow-transfer-preview" aria-labelledby="flow-transfer-preview-title"><h3 id="flow-transfer-preview-title" tabindex="-1">${esc(kind === 'export' ? tr('Prévia da exportação') : tr('Prévia da importação'))}</h3><strong>${esc(summary.name)}</strong><p>${esc(tr('Etapas: {nodes} · conexões: {edges} · perguntas de pedido: {steps}', summary))}</p><ul class="flow-transfer-warnings">${(data.warnings || []).map(warning => `<li>${esc(tr(warningSources[warning.code] || warning.code, { values: (warning.values || []).join(', ') }))}</li>`).join('')}</ul><p>${esc(tr('Revise o conteúdo e os avisos antes de confirmar.'))}</p><details class="flow-transfer-json" open><summary>${esc(tr('Conteúdo completo do arquivo'))}</summary><pre tabindex="0">${esc(JSON.stringify(data.document, null, 2))}</pre></details><label class="flow-transfer-consent"><input id="flow-transfer-confirm" type="checkbox" ${busy ? 'disabled' : ''}>${esc(tr('Li a prévia completa e autorizo esta transferência.'))}</label><button type="button" id="flow-transfer-finish" class="button primary" data-transfer-finish disabled>${esc(busy ? tr('Transferindo…') : kind === 'export' ? tr('Baixar JSON revisado') : tr('Criar cópia em rascunho'))}</button></section>`;
}
function renderImportFileControl() {
 const template = document.createElement('template');
 template.innerHTML = fileControl({ id: 'flow-transfer-file', accept: '.json,application/json', label: tr('Arquivo JSON do fluxo') });
 // The File is held by this module across local/global renders; its name is text, never markup.
 if (file) template.content.querySelector('[data-file-selection]').textContent = file.name;
 return template.innerHTML;
}
export function renderFlowTransferSettings() {
 const existing = document.querySelector('#flow-transfer-settings'); if (existing) open = existing.open;
 const flows = getState().flows || []; if (!flows.some(flow => flow.id === exportId)) exportId = flows[0]?.id || '';
 return `<details id="flow-transfer-settings" class="panel flow-transfer-settings"${open ? ' open' : ''}><summary>${esc(tr('Importar e exportar fluxos'))}</summary><p class="muted">${esc(tr('Transfira apenas a definição do fluxo. Contas, conversas, pedidos e arquivos não acompanham o JSON.'))}</p>${error ? `<p class="notice flow-transfer-error" role="alert">${esc(error)}</p>` : ''}${notice ? `<p class="notice" role="status">${esc(notice)}</p>` : ''}<div class="flow-transfer-grid"><form data-transfer-form="export" class="stack tight"><h3>${esc(tr('Exportar fluxo'))}</h3><label>${esc(tr('Fluxo para exportar'))}<select id="flow-transfer-flow"${busy || !flows.length ? ' disabled' : ''}>${flows.map(flow => `<option value="${esc(flow.id)}"${flow.id === exportId ? ' selected' : ''}>${esc(flow.name)}</option>`).join('')}</select></label><label>${esc(tr('Versão para exportar'))}<select id="flow-transfer-version"${busy ? ' disabled' : ''}><option value="draft"${exportVersion === 'draft' ? ' selected' : ''}>${esc(tr('Rascunho'))}</option><option value="published"${exportVersion === 'published' ? ' selected' : ''}>${esc(tr('Última versão publicada'))}</option></select></label><button type="submit" class="button"${busy || !flows.length ? ' disabled' : ''}>${esc(busy ? tr('Preparando prévia…') : tr('Prévia da exportação'))}</button></form><form data-transfer-form="import" class="stack tight"><h3>${esc(tr('Importar fluxo'))}</h3><label>${esc(tr('Arquivo JSON do fluxo'))}${renderImportFileControl()}</label><small>${esc(tr('JSON UTF-8, até 1 MiB. A importação cria um novo rascunho e nunca publica ou executa o fluxo.'))}</small><button type="submit" class="button"${busy ? ' disabled' : ''}>${esc(busy ? tr('Preparando prévia…') : tr('Prévia da importação'))}</button></form></div>${renderPreview()}</details>`;
}
