import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createEngine } from '../src/engine.js';
import { exportFlow, previewImport, importFlow, FLOW_TRANSFER_LIMITS, FLOW_TRANSFER_ERRORS } from '../src/flow-transfer.js';
import { catalogs, warningSources, localizeFlowTransferError } from '../public/i18n-flow-transfer.js';

export function portableFixture() {
 const n = (id, type, prompt, next = null, extra = {}) => ({ id, type, prompt, next, label: id, ...extra });
 const graph = { start: 'menu', nodes: [
  n('menu', 'ask', 'Choose: 1 prices, 2 order, 3 help, 4 other'),
  n('prices', 'message', 'Prices for {{empresa.nome}}', 'end'),
  n('order', 'order', '', 'confirm', { afterFinish: 'followup', steps: [
   { id: 'name', prompt: 'Your name?', label: 'Free name label', responseType: 'message' },
   { id: 'notes', prompt: 'Your note?', label: 'Free note label', responseType: 'message' },
   { id: 'address', prompt: 'Your address?', label: 'Free address label', responseType: 'message' },
   { id: 'photo', prompt: 'Your photo?', label: 'Free photo label', responseType: 'image' },
   { id: 'document', prompt: 'Your PDF?', label: 'Free document label', responseType: 'document' }
  ] }),
  n('confirm', 'message', 'Collection ready', 'end'), n('help', 'human', 'A human will help'),
  n('other', 'message', 'Other', 'end'), n('followup', 'message', 'Follow up', 'end', { sendMode: 'delay', delayMinutes: 30 }),
  n('end', 'end', 'Done'), n('global', 'trigger', '', 'menu', { enabled: true, matchText: '0', matchMode: 'exact', priority: 2 })
 ], edges: [
  ...[['1', 'prices'], ['2', 'order'], ['3', 'help'], ['4', 'other']].map(([value, target]) => ({ id: 'route-' + value, source: 'menu', target, condition: { type: 'exact', value } })),
  ...[['prices', 'end'], ['order', 'confirm'], ['confirm', 'end'], ['other', 'end'], ['followup', 'end'], ['global', 'menu']].map(([source, target]) => ({ id: source + '-next', source, target, condition: { type: 'always' } })),
  { id: 'order-after-finalize', source: 'order', sourcePort: 'afterFinish', target: 'followup', condition: { type: 'always' } }
 ] };
 return { id: 'private-source-flow-id', name: 'Synthetic <script>unsafe()</script>', draft: graph, published: structuredClone(graph), version: 5,
  publishedTemplates: { secret: { customer: 'PRIVATE CUSTOMER' } }, credential: 'PRIVATE TOKEN', conversationId: 'PRIVATE CONVERSATION' };
}
const context = { variables: [{ key: 'empresa.nome', value: 'PRIVATE BUSINESS VALUE' }], modules: { orders: true } };
function engine() { const directory = mkdtempSync(join(tmpdir(), 'zigue-transfer-')); const engine = createEngine({ dbPath: join(directory, 'state.sqlite') }); return { engine, close() { engine.close(); rmSync(directory, { recursive: true, force: true }); } }; }
const copy = value => JSON.parse(JSON.stringify(value));

test('flow export whitelist preserves declarative graph only: four routes, grouped order, labels, photo/PDF, trigger and delay', () => {
 const original = portableFixture(), before = JSON.stringify(original);
 original.draft.nodes[0].token = 'NEVER EXPORTED'; original.draft.nodes[0].contactId = 'PRIVATE PHONE';
 const result = exportFlow({ flow: original, version: 'published', ...context });
 assert.equal(result.document.format, 'zigue-flow'); assert.equal(result.document.schemaVersion, 1);
 assert.equal(result.document.flow.graph.edges.filter(e => e.condition.type === 'exact').length, 4);
 assert.equal(result.document.flow.graph.nodes.find(n => n.type === 'order').steps.length, 5);
 assert.equal(result.document.flow.graph.nodes.find(n => n.type === 'order').steps[4].responseType, 'document');
 assert.equal(result.document.flow.graph.nodes.find(n => n.type === 'trigger').enabled, true);
 assert.equal(result.document.flow.graph.nodes.find(n => n.id === 'followup').delayMinutes, 30);
 const serialized = JSON.stringify(result.document);
 for (const forbidden of ['PRIVATE', 'credential', 'conversationId', 'publishedTemplates', 'NEVER EXPORTED', 'contactId']) assert(!serialized.includes(forbidden));
 assert.deepEqual(result.document.references, { variables: ['empresa.nome'], modules: ['orders'], orderTemplates: [] });
 assert.equal(result.fingerprint.length, 64); assert(result.filename.endsWith('.json')); assert(!result.filename.includes('<'));
 assert.equal(JSON.stringify({ ...original, draft: portableFixture().draft }), before);
});

test('flow final export requires explicit confirmation and exact reviewed fingerprint; changed draft is not downloaded', () => {
 const flow = portableFixture(), preview = exportFlow({ flow });
 assert.throws(() => exportFlow({ flow, preview: false }), e => e.code === 'flow_transfer_confirm');
 assert.throws(() => exportFlow({ flow, preview: false, confirm: true }), e => e.code === 'flow_transfer_changed');
 assert.deepEqual(exportFlow({ flow, preview: false, confirm: true, previewHash: preview.fingerprint }).document, preview.document);
 flow.draft.nodes[0].prompt = 'Changed private content';
 assert.throws(() => exportFlow({ flow, preview: false, confirm: true, previewHash: preview.fingerprint }), e => e.code === 'flow_transfer_changed');
 assert.throws(() => exportFlow({ flow: { ...flow, published: null }, version: 'published' }), e => e.code === 'flow_transfer_unpublished');
});

test('import creates a new inactive draft, remaps every internal ID/reference, keeps external references and never changes settings or runtime', () => {
 const fixture = portableFixture(), preview = exportFlow({ flow: fixture, ...context });
 const app = engine(); try {
  const before = app.engine.getState(), imported = importFlow(app.engine, { document: preview.document, confirm: true, previewHash: preview.fingerprint, ...context });
  const flow = imported.state.flows.find(f => f.id === imported.newFlowId);
  assert(flow); assert.equal(flow.name, fixture.name); assert.equal(flow.published, null); assert.equal(flow.version, 0);
  assert.notEqual(flow.id, fixture.id); assert.deepEqual(imported.state.settings, before.settings);
  assert.deepEqual(imported.state.conversations, before.conversations); assert.deepEqual(imported.state.orders, before.orders); assert.deepEqual(imported.state.scheduledMessages, before.scheduledMessages);
  const originalIds = new Set(fixture.draft.nodes.map(n => n.id)); const newIds = new Set(flow.draft.nodes.map(n => n.id));
  assert.equal(newIds.size, originalIds.size); assert(flow.draft.nodes.every(n => !originalIds.has(n.id)));
  assert(newIds.has(flow.draft.start));
  for (const n of flow.draft.nodes) { for (const key of ['next', 'afterFinish', 'sourceNodeId']) if (n[key]) assert(newIds.has(n[key])); for (const o of n.options || []) if (o.next) assert(newIds.has(o.next)); }
  for (const edge of flow.draft.edges) { assert(newIds.has(edge.source)); assert(newIds.has(edge.target)); assert(!fixture.draft.edges.some(e => e.id === edge.id)); }
  const order = flow.draft.nodes.find(n => n.type === 'order'); assert.equal(order.steps.length, 5); assert(!order.steps.some(s => fixture.draft.nodes.find(n => n.type === 'order').steps.some(o => o.id === s.id)));
  assert.deepEqual(order.steps.map(s => s.label), fixture.draft.nodes.find(n => n.type === 'order').steps.map(s => s.label));
  assert.equal(flow.draft.nodes.find(n => n.type === 'trigger').enabled, false);
  assert.equal(flow.draft.nodes.find(n => n.sendMode === 'delay').delayMinutes, 30);
  // Deliberate publication and simulation afterwards prove this is the real graph, not a visual-only export.
  app.engine.publishFlow(flow.id);
  const say = (eventId, text, media) => app.engine.inbound({ eventId, contactId: 'synthetic-transfer', provider: 'mock', flowId: flow.id, text, media });
  say('open', 'hello'); say('menu-2', '2'); say('field-name', 'Synthetic'); say('field-note', 'A custom note'); say('field-address', 'Synthetic street');
  say('field-photo', 'Photo caption', { id: 'synthetic-photo', mime: 'image/png', name: 'photo.png', size: 100 });
  const state = say('field-pdf', 'PDF caption', { id: 'synthetic-document', mime: 'application/pdf', name: 'original.pdf', size: 100 }).state;
  const savedOrder = state.orders.find(o => o.conversationId === state.conversations.find(c => c.contactId === 'synthetic-transfer').id);
  assert.equal(savedOrder.status, 'ready'); assert.equal(Object.keys(savedOrder.fieldValues).length, 5);
  assert.deepEqual(Object.values(savedOrder.fieldValues).map(v => v.label), order.steps.map(s => s.label));
 } finally { app.close(); }
});

test('flow preview warnings identify authored secrets/phones/private links, inactive triggers/delays and missing dependencies without transferring values', () => {
 const flow = portableFixture(); flow.draft.nodes[0].prompt = 'api_key=synthetic-example-value +15550000001 /api/media/private-file {{custom.missing}}';
 flow.draft.nodes.find(n => n.type === 'order').templateId = 'external-model';
 const result = exportFlow({ flow, variables: [] }); const codes = result.warnings.map(w => w.code);
 for (const code of ['flow_transfer_authored_text', 'flow_transfer_possible_secret', 'flow_transfer_possible_phone', 'flow_transfer_private_link', 'flow_transfer_triggers_disabled', 'flow_transfer_delays_inactive', 'flow_transfer_missing_variables', 'flow_transfer_missing_modules', 'flow_transfer_missing_templates']) assert(codes.includes(code), code);
 assert.deepEqual(result.document.references.orderTemplates, ['external-model']);
 assert(!JSON.stringify(result.document).includes('PRIVATE BUSINESS VALUE'));
 const preview = previewImport({ document: '\uFEFF' + JSON.stringify(result.document), ...context }); assert.equal(preview.fingerprint, result.fingerprint);
});

test('import rejects unsupported format/version/types, all unknown transport/private fields, prototype keys and broken references before writing', () => {
 const preview = exportFlow({ flow: portableFixture() }), app = engine(); try {
  const before = JSON.stringify(app.engine.getState()); const malformed = [];
  for (const mutate of [
   d => d.schemaVersion = 2, d => d.format = 'another-app', d => d.flow.graph.nodes[0].type = 'execute-script',
   d => d.flow.graph.nodes[0].recipient = '15550000001', d => d.flow.graph.nodes[0].config = { token: 'synthetic' },
   d => d.flow.graph.nodes[0].media = { url: 'http://127.0.0.1/private' }, d => d.flow.graph.nodes[0].url = 'https://evil.example/run',
   d => d.credentials = { token: 'synthetic' }, d => d.flow.graph.edges[0].target = 'missing',
   d => d.flow.graph.nodes[1].next = 'missing', d => d.flow.graph.nodes[0].id = '__proto__',
   d => d.flow.graph.nodes[1].id = d.flow.graph.nodes[0].id, d => d.flow.graph.edges[0].condition.type = 'javascript',
   d => d.flow.graph.nodes[2].steps[0].responseType = 'html', d => d.references.variables = [],
   d => d.flow.graph.nodes[2].steps[0].id = d.flow.graph.nodes[2].steps[1].id,
   d => d.flow.graph.nodes[2].position = { x: 0, y: 0, css: 'position:fixed' }
  ]) { const value = copy(preview.document); mutate(value); malformed.push(value); }
  malformed.push('{broken', '{"constructor":{}}');
  for (const document of malformed) { assert.throws(() => previewImport({ document })); assert.throws(() => importFlow(app.engine, { document, confirm: true, previewHash: preview.fingerprint })); }
  assert.throws(() => importFlow(app.engine, { document: preview.document, previewHash: preview.fingerprint }), e => e.code === 'flow_transfer_confirm');
  assert.throws(() => importFlow(app.engine, { document: preview.document, confirm: true, previewHash: 'wrong' }), e => e.code === 'flow_transfer_changed');
  assert.equal(JSON.stringify(app.engine.getState()), before);
 } finally { app.close(); }
});

test('flow import bounds bytes, depth and graph complexity, never fetches resources, and preserves harmless authored HTML as literal text', () => {
 assert.throws(() => previewImport({ document: ' '.repeat(FLOW_TRANSFER_LIMITS.bytes + 1) }), e => e.code === 'flow_transfer_limit');
 const doc = exportFlow({ flow: portableFixture() }).document;
 const large = copy(doc); large.flow.graph.nodes = Array.from({ length: 501 }, (_, i) => ({ id: 'n' + i, type: 'end' }));
 assert.throws(() => previewImport({ document: large }), e => e.code === 'flow_transfer_limit');
 const deep = { a: {} }; let last = deep.a; for (let i = 0; i < 30; i++) last = last.a = {};
 assert.throws(() => previewImport({ document: deep }), e => e.code === 'flow_transfer_limit');
 const beforeFetch = globalThis.fetch; let network = 0; globalThis.fetch = () => { network++; throw new Error('No network'); };
 try { const value = previewImport({ document: doc }); assert.equal(value.summary.name, 'Synthetic <script>unsafe()</script>'); assert.equal(network, 0); }
 finally { globalThis.fetch = beforeFetch; }
});

test('flow transfer catalogs have complete five-language parity and every backend error/warning is localized', () => {
 const expected = Object.keys(catalogs['pt-BR']).sort();
 for (const locale of ['pt-BR', 'en', 'es', 'ru', 'id']) { assert.deepEqual(Object.keys(catalogs[locale]).sort(), expected); for (const value of Object.values(catalogs[locale])) assert(typeof value === 'string' && value.trim()); for (const value of Object.values(FLOW_TRANSFER_ERRORS)) assert(localizeFlowTransferError(value, locale)); for (const source of Object.values(warningSources)) assert(catalogs[locale][source]); }
 assert.equal(localizeFlowTransferError('unknown private business text', 'en'), null);
});
