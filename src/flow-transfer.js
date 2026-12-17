import { randomUUID, createHash } from 'node:crypto';

export const FLOW_TRANSFER_FORMAT = 'zigue-flow';
export const FLOW_TRANSFER_VERSION = 1;
export const FLOW_TRANSFER_LIMITS = Object.freeze({ bytes: 1024 * 1024, nodes: 500, edges: 2000, steps: 5000, depth: 16 });
export const FLOW_TRANSFER_ERRORS = Object.freeze({
  flow_transfer_invalid: 'Arquivo de fluxo inválido. Use um JSON Zigue válido.',
  flow_transfer_version: 'A versão deste arquivo de fluxo não é suportada.',
  flow_transfer_limit: 'O arquivo excede os limites de segurança de importação.',
  flow_transfer_fields: 'O arquivo contém campos não permitidos ou configuração privada.',
  flow_transfer_reference: 'O fluxo contém identificadores ou conexões inválidos.',
  flow_transfer_type: 'O arquivo contém um tipo de etapa ou valor não suportado.',
  flow_transfer_confirm: 'Revise a prévia e confirme explicitamente a transferência.',
  flow_transfer_unpublished: 'Este fluxo ainda não tem uma versão publicada.',
  flow_transfer_changed: 'O conteúdo mudou desde a prévia. Revise a nova prévia antes de confirmar.'
});
export class FlowTransferError extends Error {
  constructor(code) { super(FLOW_TRANSFER_ERRORS[code] || FLOW_TRANSFER_ERRORS.flow_transfer_invalid); this.name = 'FlowTransferError'; this.code = code; this.status = 400; }
}
const fail = code => { throw new FlowTransferError(code); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (o, key) => Object.hasOwn(o, key);
const ids = value => typeof value === 'string' && /^[\w-]{1,100}$/.test(value) && !['__proto__', 'constructor', 'prototype'].includes(value);
const nodeTypes = new Set(['menu', 'yesno', 'text', 'longtext', 'number', 'image', 'attachment', 'message', 'end', 'human', 'order_start', 'order_save', 'order_finish', 'order', 'trigger', 'resume', 'ask']);
const nodeKeys = ['id', 'type', 'label', 'prompt', 'required', 'field', 'capture', 'orderStart', 'orderFinish', 'next', 'options', 'invalidPrompt', 'templateId', 'fieldId', 'sourceNodeId', 'status', 'responseType', 'matchText', 'matchMode', 'priority', 'enabled', 'afterFinish', 'sendMode', 'delayMinutes', 'steps', 'position', 'min', 'max'];
function shape(value, allowed, required = []) {
  if (!object(value) || Object.keys(value).some(key => !allowed.includes(key))) fail('flow_transfer_fields');
  if (required.some(key => !own(value, key))) fail('flow_transfer_invalid');
}
function string(value, max, allowEmpty = true) {
  if (typeof value !== 'string' || value.length > max || (!allowEmpty && !value.trim()) || value.includes('\u0000')) fail('flow_transfer_type');
}
function optionalString(o, key, max) { if (own(o, key)) string(o[key], max); }
function boundedTree(value, depth = 0) {
  if (depth > FLOW_TRANSFER_LIMITS.depth) fail('flow_transfer_limit');
  if (typeof value === 'number' && !Number.isFinite(value)) fail('flow_transfer_type');
  if (value !== null && typeof value === 'object') {
    if (Object.keys(value).some(key => ['__proto__', 'prototype', 'constructor'].includes(key))) fail('flow_transfer_fields');
    for (const child of Object.values(value)) boundedTree(child, depth + 1);
  } else if (!['string', 'number', 'boolean'].includes(typeof value) && value !== null) fail('flow_transfer_type');
}
function parseDocument(input) {
  let serialized;
  try { serialized = typeof input === 'string' ? input.replace(/^\uFEFF/, '') : JSON.stringify(input); }
  catch { fail('flow_transfer_invalid'); }
  if (typeof serialized !== 'string') fail('flow_transfer_invalid');
  if (Buffer.byteLength(serialized, 'utf8') > FLOW_TRANSFER_LIMITS.bytes) fail('flow_transfer_limit');
  let parsed; try { parsed = JSON.parse(serialized); } catch { fail('flow_transfer_invalid'); }
  boundedTree(parsed); return parsed;
}
function validateGraph(graph) {
  shape(graph, ['start', 'nodes', 'edges'], ['start', 'nodes', 'edges']);
  if (!Array.isArray(graph.nodes) || !Array.isArray(graph.edges) || !graph.nodes.length) fail('flow_transfer_invalid');
  if (graph.nodes.length > FLOW_TRANSFER_LIMITS.nodes || graph.edges.length > FLOW_TRANSFER_LIMITS.edges) fail('flow_transfer_limit');
  const nodeIds = new Set(), edgeIds = new Set(); let stepsCount = 0;
  for (const node of graph.nodes) {
    shape(node, nodeKeys, ['id', 'type']);
    if (!ids(node.id) || nodeIds.has(node.id)) fail('flow_transfer_reference'); nodeIds.add(node.id);
    if (!nodeTypes.has(node.type)) fail('flow_transfer_type');
    for (const key of ['label', 'field']) optionalString(node, key, 200);
    optionalString(node, 'prompt', 20000); optionalString(node, 'invalidPrompt', 2000); optionalString(node, 'matchText', 500);
    for (const key of ['templateId', 'fieldId', 'sourceNodeId']) { optionalString(node, key, 100); if (node[key] && !ids(node[key])) fail('flow_transfer_reference'); }
    for (const key of ['required', 'capture', 'orderStart', 'orderFinish', 'enabled']) if (own(node, key) && typeof node[key] !== 'boolean') fail('flow_transfer_type');
    for (const key of ['min', 'max', 'priority', 'delayMinutes']) if (own(node, key) && (typeof node[key] !== 'number' || !Number.isFinite(node[key]))) fail('flow_transfer_type');
    if (node.delayMinutes !== undefined && (node.delayMinutes < 0 || node.delayMinutes > 525600)) fail('flow_transfer_type');
    for (const [key, values] of [['status', ['ready', 'cancelled']], ['responseType', ['message', 'image', 'document']], ['matchMode', ['exact', 'phrase']], ['sendMode', ['now', 'delay']]])
      if (own(node, key) && !values.includes(node[key])) fail('flow_transfer_type');
    if (own(node, 'position')) { shape(node.position, ['x', 'y'], ['x', 'y']); if (Object.values(node.position).some(v => typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 1000000)) fail('flow_transfer_type'); }
    if (own(node, 'options')) {
      if (!Array.isArray(node.options) || node.options.length > 500) fail('flow_transfer_limit');
      for (const option of node.options) { shape(option, ['value', 'label', 'next'], ['value', 'label']); string(option.value, 500); string(option.label, 300); }
    }
    if (own(node, 'steps')) {
      if (!Array.isArray(node.steps)) fail('flow_transfer_type'); stepsCount += node.steps.length;
      const stepIds = new Set();
      for (const step of node.steps) { shape(step, ['id', 'label', 'prompt', 'responseType'], ['id', 'label', 'prompt', 'responseType']);
        if (!ids(step.id) || stepIds.has(step.id)) fail('flow_transfer_reference'); stepIds.add(step.id);
        string(step.label, 200); string(step.prompt, 20000); if (!['message', 'image', 'document'].includes(step.responseType)) fail('flow_transfer_type'); }
    }
  }
  if (stepsCount > FLOW_TRANSFER_LIMITS.steps) fail('flow_transfer_limit');
  if (!ids(graph.start) || !nodeIds.has(graph.start)) fail('flow_transfer_reference');
  const reference = value => { if (value !== null && value !== undefined && value !== '' && (!ids(value) || !nodeIds.has(value))) fail('flow_transfer_reference'); };
  for (const node of graph.nodes) { reference(node.next); reference(node.afterFinish); reference(node.sourceNodeId); for (const option of node.options || []) reference(option.next); }
  for (const edge of graph.edges) {
    shape(edge, ['id', 'source', 'target', 'sourcePort', 'condition'], ['id', 'source', 'target', 'condition']);
    if (!ids(edge.id) || edgeIds.has(edge.id)) fail('flow_transfer_reference'); edgeIds.add(edge.id);
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) fail('flow_transfer_reference');
    if (own(edge, 'sourcePort') && edge.sourcePort !== 'afterFinish') fail('flow_transfer_type');
    shape(edge.condition, ['type', 'value'], ['type']);
    if (!['always', 'exact'].includes(edge.condition.type)) fail('flow_transfer_type');
    if (edge.condition.type === 'exact') string(edge.condition.value, 500, false);
    else if (own(edge.condition, 'value')) fail('flow_transfer_fields');
  }
  return graph;
}
const references = graph => {
  const variables = new Set(), modules = new Set(), templates = new Set();
  for (const node of graph.nodes) {
    if (node.type === 'order' || node.type.startsWith('order_') || node.orderStart || node.orderFinish) modules.add('orders');
    if (node.templateId) templates.add(node.templateId);
    for (const source of [node.prompt, node.invalidPrompt, ...(node.options || []).map(o => o.label), ...(node.steps || []).map(s => s.prompt)].filter(v => typeof v === 'string'))
      for (const match of source.matchAll(/{{\s*([a-zA-Z_][\w.-]*)\s*}}/g)) variables.add(match[1]);
  }
  return { variables: [...variables].sort(), modules: [...modules].sort(), orderTemplates: [...templates].sort() };
};
function warningsFor(document, context = {}) {
  const { graph } = document.flow, warnings = [{ code: 'flow_transfer_authored_text', values: [] }];
  let serialized = JSON.stringify(document.flow);
  if (/(?:bearer\s+[a-z0-9._~+/=-]{8,}|(?:token|password|senha|secret|api[_ -]?key)\s*[:=]\s*[^\s"<>]{6,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/i.test(serialized)) warnings.push({ code: 'flow_transfer_possible_secret', values: [] });
  if (/(?:\+\d[\d ()-]{8,}\d|\b\d{10,15}\b)/.test(serialized)) warnings.push({ code: 'flow_transfer_possible_phone', values: [] });
  if (/\/api\/(?:media|appearance\/logo)\//i.test(serialized)) warnings.push({ code: 'flow_transfer_private_link', values: [] });
  if (graph.nodes.some(node => node.type === 'trigger')) warnings.push({ code: 'flow_transfer_triggers_disabled', values: [] });
  if (graph.nodes.some(node => node.sendMode === 'delay')) warnings.push({ code: 'flow_transfer_delays_inactive', values: [] });
  const variableKeys = new Set((context.variables || []).map(v => typeof v === 'string' ? v : v.key));
  const missingVariables = document.references.variables.filter(key => !['pedido.numero', 'pedido.prazo_estimado'].includes(key) && !variableKeys.has(key));
  if (missingVariables.length) warnings.push({ code: 'flow_transfer_missing_variables', values: missingVariables });
  const activeModules = new Set(Array.isArray(context.modules) ? context.modules : Object.entries(context.modules || {}).filter(([, active]) => active).map(([key]) => key));
  const missingModules = document.references.modules.filter(key => !activeModules.has(key));
  if (missingModules.length) warnings.push({ code: 'flow_transfer_missing_modules', values: missingModules });
  const templateIds = new Set((context.orderTemplates || []).filter(t => typeof t === 'string' || t.published).map(t => typeof t === 'string' ? t : t.id));
  const missingTemplates = document.references.orderTemplates.filter(key => !templateIds.has(key));
  if (missingTemplates.length) warnings.push({ code: 'flow_transfer_missing_templates', values: missingTemplates });
  return warnings;
}
function validateDocument(input) {
  const document = parseDocument(input);
  shape(document, ['format', 'schemaVersion', 'flow', 'references'], ['format', 'schemaVersion', 'flow', 'references']);
  if (document.format !== FLOW_TRANSFER_FORMAT) fail('flow_transfer_invalid');
  if (document.schemaVersion !== FLOW_TRANSFER_VERSION) fail('flow_transfer_version');
  shape(document.flow, ['name', 'graph'], ['name', 'graph']); string(document.flow.name, 120, false);
  validateGraph(document.flow.graph);
  shape(document.references, ['variables', 'modules', 'orderTemplates'], ['variables', 'modules', 'orderTemplates']);
  const expected = references(document.flow.graph);
  for (const key of ['variables', 'modules', 'orderTemplates']) {
    if (!Array.isArray(document.references[key]) || JSON.stringify(document.references[key]) !== JSON.stringify(expected[key])) fail('flow_transfer_reference');
  }
  return document;
}
const fingerprint = document => createHash('sha256').update(JSON.stringify(document)).digest('hex');
function summary(document) { return { name: document.flow.name, nodes: document.flow.graph.nodes.length,
  edges: document.flow.graph.edges.length, steps: document.flow.graph.nodes.reduce((n, node) => n + (node.steps?.length || 0), 0), references: document.references }; }
const pick = (value, allowed) => Object.fromEntries(allowed.filter(key => own(value, key)).map(key => [key, value[key]]));
export function exportFlow({ flow, version = 'draft', preview = true, confirm = false, previewHash, ...context } = {}) {
  if (preview === false && confirm !== true) fail('flow_transfer_confirm');
  if (!object(flow) || !['draft', 'published'].includes(version)) fail('flow_transfer_invalid');
  const source = flow[version]; if (!source) fail('flow_transfer_unpublished');
  const graph = { start: source.start, nodes: Array.isArray(source.nodes) ? source.nodes.map(node => {
    const output = pick(node, nodeKeys);
    if (Array.isArray(output.options)) output.options = output.options.map(option => pick(option, ['value', 'label', 'next']));
    if (Array.isArray(output.steps)) output.steps = output.steps.map(step => pick(step, ['id', 'label', 'prompt', 'responseType']));
    if (object(output.position)) output.position = pick(output.position, ['x', 'y']);
    return output;
  }) : source.nodes, edges: Array.isArray(source.edges) ? source.edges.map(edge => {
    const output = pick(edge, ['id', 'source', 'target', 'sourcePort', 'condition']);
    if (object(output.condition)) output.condition = pick(output.condition, ['type', 'value']); return output;
  }) : [] };
  validateGraph(graph);
  const document = validateDocument({ format: FLOW_TRANSFER_FORMAT, schemaVersion: FLOW_TRANSFER_VERSION,
    flow: { name: flow.name, graph }, references: references(graph) });
  if (preview === false && previewHash !== fingerprint(document)) fail('flow_transfer_changed');
  return { document, fingerprint: fingerprint(document), filename: 'zigue-flow-' + flow.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70) + '.json', summary: summary(document), warnings: warningsFor(document, context) };
}
export function previewImport({ document: input, ...context } = {}) {
  const document = validateDocument(input);
  return { document, fingerprint: fingerprint(document), summary: summary(document), warnings: warningsFor(document, context) };
}
export function importFlow(engine, { document: input, confirm, previewHash, ...context } = {}) {
  if (confirm !== true) fail('flow_transfer_confirm');
  if (!engine || typeof engine.saveFlow !== 'function') fail('flow_transfer_invalid');
  const preview = previewImport({ document: input, ...context });
  if (previewHash !== preview.fingerprint) fail('flow_transfer_changed');
  const graph = structuredClone(preview.document.flow.graph);
  const nodeMap = new Map(graph.nodes.map(node => [node.id, randomUUID()]));
  graph.start = nodeMap.get(graph.start);
  for (const node of graph.nodes) {
    node.id = nodeMap.get(node.id);
    for (const key of ['next', 'afterFinish', 'sourceNodeId']) if (node[key]) node[key] = nodeMap.get(node[key]);
    for (const option of node.options || []) if (option.next) option.next = nodeMap.get(option.next);
    for (const step of node.steps || []) step.id = randomUUID();
    if (node.type === 'trigger') node.enabled = false;
  }
  for (const edge of graph.edges) { edge.id = randomUUID(); edge.source = nodeMap.get(edge.source); edge.target = nodeMap.get(edge.target); }
  const newFlowId = randomUUID(), name = preview.document.flow.name;
  const state = engine.saveFlow({ id: newFlowId, name, draft: graph });
  return { state, newFlowId, warnings: preview.warnings };
}
