import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createEngine } from '../src/engine.js';

const question = (id, type = 'text', next = 'end', extra = {}) => ({
  id, type, label: id, field: id, prompt: `Pergunta ${id}`, required: true,
  capture: true, next, ...extra
});
const end = { id: 'end', type: 'end', label: 'Fim', prompt: 'Obrigado!', next: null };
const png = { id: 'fixture-png', name: 'pet-ficticio.png', mime: 'image/png', size: 100, url: '/api/media/fixture-png' };
let eventSequence = 0;
const inbound = (engine, text, extra = {}) => engine.inbound({
  provider: 'mock', eventId: `event-${++eventSequence}`, contactId: 'ficticio-a',
  name: 'Cliente fictício A', flowId: 'test-flow', text, ...extra
});
const conversation = engine => engine.getState().conversations.find(c => c.contactId === 'ficticio-a');
const install = (engine, nodes = [question('first'), end], extra = {}) => {
  engine.saveFlow({ id: 'test-flow', name: 'Fluxo de teste fictício', draft: { start: nodes[0].id, nodes }, ...extra });
  engine.publishFlow('test-flow');
};
const setup = t => {
  const dir = mkdtempSync(join(tmpdir(), 'zigue-engine-'));
  const dbPath = join(dir, 'state.sqlite');
  const engine = createEngine({ dbPath });
  let closed = false;
  t.after(() => { if (!closed) engine.close(); rmSync(dir, { recursive: true, force: true }); });
  return { engine, dbPath, close: () => { engine.close(); closed = true; } };
};

test('a saudação inicia o fluxo sem responder a primeira pergunta; um contato tem uma conversa', t => {
  const { engine } = setup(t);
  install(engine);
  inbound(engine, 'Oi');
  assert.equal(conversation(engine).nodeId, 'first');
  assert.equal(conversation(engine).answers.length, 0);
  assert.equal(conversation(engine).messages[0].text, 'Oi');
  assert.match(conversation(engine).messages.at(-1).text, /Pergunta first/);
  inbound(engine, 'Resposta da pergunta');
  assert.equal(engine.getState().conversations.length, 1);
  assert.equal(conversation(engine).answers[0].value, 'Resposta da pergunta');
  assert.equal(conversation(engine).completed, true);
});

test('dedup persistente não duplica respostas ou mensagens após reabrir SQLite', t => {
  const fixture = setup(t);
  install(fixture.engine, [question('first', 'text', 'second'), question('second'), end]);
  inbound(fixture.engine, 'Oi');
  const event = { provider: 'mock', eventId: 'retry-persistente', contactId: 'ficticio-a', text: 'Resposta única' };
  assert.equal(fixture.engine.inbound(event).duplicate, false);
  const before = fixture.engine.getState();
  fixture.close();
  const reopened = createEngine({ dbPath: fixture.dbPath });
  t.after(() => reopened.close());
  assert.equal(reopened.inbound(event).duplicate, true);
  assert.deepEqual(reopened.getState(), before);
});

test('dedup é por provedor, e a identidade do contato também', t => {
  const { engine } = setup(t);
  install(engine);
  const event = { eventId: 'id-reutilizado', contactId: 'ficticio-a', flowId: 'test-flow', text: 'Oi' };
  assert.equal(engine.inbound({ ...event, provider: 'mock' }).duplicate, false);
  assert.equal(engine.inbound({ ...event, provider: 'waha' }).duplicate, false);
  assert.equal(engine.getState().conversations.length, 2);
});

test('menu inválido preserva etapa, recupera e deduplica inclusive a mensagem inválida', t => {
  const { engine } = setup(t);
  install(engine, [question('first', 'menu', null, { options: [{ value: '1', label: 'Escolha A', next: 'second' }, { value: '2', label: 'Escolha B', next: 'end' }] }), question('second'), end]);
  inbound(engine, 'Oi');
  const invalid = { provider: 'mock', eventId: 'invalid-retry', contactId: 'ficticio-a', text: '9' };
  engine.inbound(invalid);
  const afterInvalid = conversation(engine);
  assert.equal(afterInvalid.nodeId, 'first');
  assert.equal(afterInvalid.answers.length, 0);
  assert.match(afterInvalid.messages.at(-1).text, /inválid|número/i);
  assert.match(afterInvalid.messages.at(-1).text, /1[.)] Escolha A/);
  assert.equal(engine.inbound(invalid).duplicate, true);
  assert.deepEqual(conversation(engine), afterInvalid);
  inbound(engine, '1');
  assert.equal(conversation(engine).nodeId, 'second');
  assert.equal(conversation(engine).answers[0].value, 'Escolha A');
});

test('sim/não aceita texto português e escolhe ramificação numérica', t => {
  const { engine } = setup(t);
  install(engine, [question('first', 'yesno', null, { options: [{ value: '1', label: 'Sim', next: 'second' }, { value: '2', label: 'Não', next: 'end' }] }), question('second'), end]);
  inbound(engine, 'Oi');
  inbound(engine, 'sim');
  assert.equal(conversation(engine).nodeId, 'second');
  const other = 'ficticio-b';
  inbound(engine, 'Oi', { contactId: other });
  inbound(engine, 'não', { contactId: other });
  assert.equal(engine.getState().conversations.find(c => c.contactId === other).completed, true);
});

test('pular só é permitido em campo opcional e o número respeita limites', t => {
  const { engine } = setup(t);
  install(engine, [question('first', 'text', 'optional'), question('optional', 'text', 'amount', { required: false }), question('amount', 'number', 'end', { min: 1, max: 20 }), end]);
  inbound(engine, 'Oi');
  assert.throws(() => inbound(engine, ''));
  assert.equal(conversation(engine).nodeId, 'first');
  inbound(engine, 'Obrigatório preenchido');
  inbound(engine, 'pular');
  assert.equal(conversation(engine).nodeId, 'amount');
  const optional = conversation(engine).answers.find(a => a.nodeId === 'optional');
  assert.equal(optional.skipped, true);
  assert.equal(optional.value, null);
  for (const value of ['zero', '0', '21']) {
    inbound(engine, value);
    assert.equal(conversation(engine).nodeId, 'amount');
  }
  inbound(engine, '2');
  assert.equal(conversation(engine).answers.at(-1).value, 2);
  assert.equal(conversation(engine).completed, true);
});

test('imagem mantém legenda e mídia; PDF não responde pergunta de imagem', t => {
  const { engine } = setup(t);
  install(engine, [question('first', 'image'), end]);
  inbound(engine, 'Oi');
  inbound(engine, 'Este PDF é fictício', { media: { ...png, id: 'fixture-pdf', name: 'exemplo.pdf', mime: 'application/pdf' } });
  assert.equal(conversation(engine).nodeId, 'first');
  assert.equal(conversation(engine).answers.length, 0);
  inbound(engine, 'Legenda da foto fictícia', { media: png });
  const answer = conversation(engine).answers[0];
  assert.equal(answer.value, 'Legenda da foto fictícia');
  assert.equal(answer.media.id, png.id);
  assert.equal(conversation(engine).messages.find(m => m.text === 'Legenda da foto fictícia').media.id, png.id);
  assert.equal(conversation(engine).completed, true);
});

test('pausa preserva respostas inbound; envio manual exige pausa e retomada reapresenta pergunta', t => {
  const { engine } = setup(t);
  install(engine);
  inbound(engine, 'Oi');
  const c = conversation(engine);
  assert.throws(() => engine.manualMessage(c.id, 'Manual antes de pausar'), /paus/i);
  engine.setConversation(c.id, { paused: true, tags: ['urgente', 'urgente', 'fictício'] });
  engine.manualMessage(c.id, 'Atendimento manual fictício');
  inbound(engine, 'Resposta recebida em pausa');
  assert.equal(conversation(engine).nodeId, 'first');
  assert.equal(conversation(engine).answers.length, 0);
  assert.ok(conversation(engine).messages.some(m => m.text === 'Resposta recebida em pausa'));
  assert.deepEqual(conversation(engine).tags, ['urgente', 'fictício']);
  engine.setConversation(c.id, { paused: false });
  assert.match(conversation(engine).messages.at(-1).text, /Pergunta first/);
  inbound(engine, 'Resposta após retomar');
  assert.equal(conversation(engine).answers[0].value, 'Resposta após retomar');
});

test('publicação cria snapshot: conversa em v1 continua em v1 e contato novo recebe v2', t => {
  const { engine } = setup(t);
  install(engine, [question('first', 'text', 'second'), question('second', 'text', 'end', { prompt: 'Mensagem da versão antiga' }), end]);
  inbound(engine, 'Oi');
  const flow = engine.getState().flows.find(f => f.id === 'test-flow');
  flow.draft.nodes.find(n => n.id === 'second').prompt = 'Mensagem da versão nova';
  engine.saveFlow(flow);
  engine.publishFlow(flow.id);
  inbound(engine, 'Resposta de A');
  assert.equal(conversation(engine).flowVersion, 1);
  assert.match(conversation(engine).messages.at(-1).text, /versão antiga/);
  inbound(engine, 'Oi', { contactId: 'ficticio-b' });
  inbound(engine, 'Resposta de B', { contactId: 'ficticio-b' });
  const b = engine.getState().conversations.find(c => c.contactId === 'ficticio-b');
  assert.equal(b.flowVersion, 2);
  assert.match(b.messages.at(-1).text, /versão nova/);
});

test('rascunho incompleto pode ser salvo, mas publicação inválida preserva versão anterior', t => {
  const { engine } = setup(t);
  install(engine);
  const flow = engine.getState().flows.find(f => f.id === 'test-flow');
  flow.draft.nodes[0].next = 'inexistente';
  engine.saveFlow(flow);
  assert.throws(() => engine.publishFlow(flow.id), /destino|próxima|etapa|existe/i);
  assert.equal(engine.getState().flows.find(f => f.id === flow.id).version, 1);
  inbound(engine, 'Oi');
  inbound(engine, 'Ainda usa a publicação válida');
  assert.equal(conversation(engine).completed, true);
});

test('publicação rejeita ciclo automático e opção numérica duplicada', t => {
  const { engine } = setup(t);
  const invalid = nodes => {
    engine.saveFlow({ id: 'invalid', name: 'Fluxo inválido fictício', draft: { start: nodes[0].id, nodes } });
    assert.throws(() => engine.publishFlow('invalid'));
  };
  invalid([question('a', 'message', 'b'), question('b', 'message', 'a')]);
  invalid([question('a', 'menu', null, { options: [{ value: '1', label: 'A', next: 'end' }, { value: '1', label: 'B', next: 'end' }] }), end]);
});

test('getState retorna cópia e erro de evento não consome dedup', t => {
  const { engine } = setup(t);
  install(engine);
  const detached = engine.getState();
  detached.flows.length = 0;
  detached.settings.ordersEnabled = false;
  assert.ok(engine.getState().flows.length > 0);
  assert.equal(engine.getState().settings.ordersEnabled, true);
  const event = { provider: 'mock', eventId: 'corrigivel', contactId: 'ficticio-a', flowId: 'fluxo-ainda-inexistente', text: 'Oi' };
  assert.throws(() => engine.inbound(event));
  assert.equal(engine.getState().conversations.length, 0);
  assert.equal(engine.inbound({ ...event, flowId: 'test-flow' }).duplicate, false);
});

const templateField = (id, type = 'text', extra = {}) => ({ id, label: id, type, required: true, instructions: '', ...extra });
const binaryOptions = [{ value: '1', label: 'Sim' }, { value: '2', label: 'Não' }];
const saveField = (fieldId, sourceNodeId, next, id = `save-${fieldId}`) => ({
  id, type: 'order_save', templateId: 'test-template', fieldId, sourceNodeId, next
});
const startOrder = { id: 'start-order', type: 'order_start', templateId: 'test-template', next: 'product' };
const finishOrder = { id: 'finish-order', type: 'order_finish', templateId: 'test-template', next: 'end' };
const confirmNodes = [
  question('confirm', 'yesno', null, { prompt: 'Confirma este pedido?', options: [{ value: '1', label: 'Sim', next: 'save-confirm' }, { value: '2', label: 'Não', next: 'save-cancel' }] }),
  saveField('approved', 'confirm', 'finish-order', 'save-confirm'),
  saveField('approved', 'confirm', 'cancel-order', 'save-cancel'),
  finishOrder,
  { id: 'cancel-order', type: 'order_finish', templateId: 'test-template', status: 'cancelled', next: 'end' },
  end
];
const initialMenu = question('welcome', 'menu', null, { prompt: 'Atendimento fictício', options: [{ value: '1', label: 'Consultar preços', next: 'prices' }, { value: '2', label: 'Contratar', next: 'start-order' }] });
const petFields = () => [
  templateField('product', 'menu', { options: [{ value: '1', label: 'Placa' }, { value: '2', label: 'Quadro' }] }),
  templateField('photo', 'image'),
  templateField('inscription', 'longtext', { required: false }),
  templateField('quantity', 'number', { min: 1, max: 20 }),
  templateField('approved', 'yesno', { options: binaryOptions })
];
const petNodes = () => [
  initialMenu,
  question('prices', 'message', 'end', { prompt: 'Valores fictícios: Placa R$40, Quadro R$80.' }),
  startOrder,
  question('product', 'menu', null, { options: [{ value: '1', label: 'Placa', next: 'save-product' }, { value: '2', label: 'Quadro', next: 'save-product' }] }),
  saveField('product', 'product', 'photo'),
  question('photo', 'image', 'save-photo'),
  saveField('photo', 'photo', 'inscription'),
  question('inscription', 'longtext', 'save-inscription', { required: false }),
  saveField('inscription', 'inscription', 'quantity'),
  question('quantity', 'number', 'save-quantity', { min: 1, max: 20 }),
  saveField('quantity', 'quantity', 'confirm'),
  ...confirmNodes
];
const installOrder = (engine, fields = petFields(), nodes = petNodes()) => {
  engine.saveOrderTemplate({ id: 'test-template', name: 'Modelo fictício', description: 'Somente fixtures de teste.', draft: { fields } });
  engine.publishOrderTemplate('test-template');
  install(engine, structuredClone(nodes));
};
const currentOrder = (engine, contactId = 'ficticio-a') => {
  const c = engine.getState().conversations.find(c => c.contactId === contactId);
  return engine.getState().orders.find(o => o.id === c?.orderId);
};
const orderField = (order, id) => order.fields.find(f => f.id === id);
const reachPetConfirmation = (engine, contactId = 'ficticio-a', inscription = 'pular') => {
  for (const text of ['Oi', '2', '2']) inbound(engine, text, { contactId });
  inbound(engine, 'Legenda da foto fictícia', { contactId, media: png });
  for (const text of [inscription, '2']) inbound(engine, text, { contactId });
};

test('pedido explícito reúne escolhas, mídia, legenda, campos e só fica pronto após confirmação', t => {
  const { engine } = setup(t);
  installOrder(engine);
  reachPetConfirmation(engine, 'ficticio-a', 'Para sempre no coração\nUma segunda linha.');
  assert.equal(conversation(engine).nodeId, 'confirm');
  assert.equal(currentOrder(engine).status, 'collecting');
  assert.equal(currentOrder(engine).number, 1);
  inbound(engine, 'sim');
  const order = currentOrder(engine);
  assert.equal(order.status, 'ready');
  assert.equal(order.templateId, 'test-template');
  assert.equal(order.templateVersion, 1);
  assert.equal(order.flowVersion, 1);
  assert.equal(orderField(order, 'product').value, 'Quadro');
  assert.equal(orderField(order, 'quantity').value, 2);
  assert.equal(orderField(order, 'photo').media.id, png.id);
  assert.equal(orderField(order, 'photo').caption, 'Legenda da foto fictícia');
  assert.equal(orderField(order, 'inscription').value, 'Para sempre no coração\nUma segunda linha.');
  assert.equal(order.missingFields.length, 0);
  assert.ok(order.messages.some(m => m.text === 'Oi'));
  assert.ok(order.messages.some(m => m.text === 'Legenda da foto fictícia' && m.media?.id === png.id));
  assert.ok(order.timeline.length >= 2);
  assert.ok(order.templateSnapshot);
  assert.ok(order.flowSnapshot);
  engine.orderAction(order.id, { responsible: 'Operador fictício', variant: 'Azul' });
  engine.orderAction(order.id, { status: 'processing' });
  assert.equal(currentOrder(engine).responsible, 'Operador fictício');
  assert.equal(currentOrder(engine).variant, 'Azul');
  assert.equal(currentOrder(engine).status, 'processing');
});

test('resposta não na confirmação cancela o pedido', t => {
  const { engine } = setup(t);
  installOrder(engine);
  reachPetConfirmation(engine);
  assert.equal(currentOrder(engine).status, 'collecting');
  inbound(engine, 'não');
  assert.equal(currentOrder(engine).status, 'cancelled');
  assert.equal(conversation(engine).completed, true);
});

test('fila reserva na entrada da contratação, mantém números e ignora timestamps externos', t => {
  const { engine } = setup(t);
  installOrder(engine);
  inbound(engine, 'Oi', { timestamp: '2039-01-01T00:00:00Z' });
  inbound(engine, 'Oi', { contactId: 'ficticio-b', timestamp: '1990-01-01T00:00:00Z' });
  assert.equal(engine.getState().orders.length, 0);
  inbound(engine, '2', { contactId: 'ficticio-b', timestamp: '2040-01-01T00:00:00Z' });
  inbound(engine, '2', { timestamp: '1980-01-01T00:00:00Z' });
  const b = currentOrder(engine, 'ficticio-b');
  const a = currentOrder(engine);
  assert.equal(b.number, 1);
  assert.equal(a.number, 2);
  assert.ok(b.createdAt <= a.createdAt);
  assert.ok(Date.parse(b.createdAt) > Date.parse('2020-01-01T00:00:00Z'));
  assert.ok(Date.parse(b.createdAt) < Date.parse('2039-01-01T00:00:00Z'));
  engine.orderAction(b.id, { status: 'waiting' });
  inbound(engine, 'Oi', { contactId: 'ficticio-c' });
  inbound(engine, '2', { contactId: 'ficticio-c' });
  assert.equal(currentOrder(engine, 'ficticio-c').number, 3);
  assert.equal(currentOrder(engine, 'ficticio-b').number, 1);
  engine.orderAction(b.id, { action: 'resume' });
  assert.equal(currentOrder(engine, 'ficticio-b').number, 1);
  assert.equal(currentOrder(engine).number, 2);
  assert.ok(conversation(engine).messages.some(m => m.sourceTimestamp === '1980-01-01T00:00:00.000Z'));
});

test('dedup na entrada e nas respostas nunca reserva dois pedidos nem avança duas etapas', t => {
  const { engine } = setup(t);
  installOrder(engine);
  inbound(engine, 'Oi');
  const startEvent = { provider: 'mock', eventId: 'begin-retry', contactId: 'ficticio-a', text: '2' };
  engine.inbound(startEvent);
  const reserved = engine.getState();
  assert.equal(engine.inbound(startEvent).duplicate, true);
  assert.deepEqual(engine.getState(), reserved);
  assert.equal(currentOrder(engine).number, 1);
  const answerEvent = { provider: 'mock', eventId: 'choice-retry', contactId: 'ficticio-a', text: '1' };
  engine.inbound(answerEvent);
  const saved = engine.getState();
  assert.equal(engine.inbound(answerEvent).duplicate, true);
  assert.deepEqual(engine.getState(), saved);
  assert.equal(conversation(engine).nodeId, 'photo');
  assert.equal(engine.getState().orders.length, 1);
});

test('módulo Pedidos desligado ignora nós de pedido e mantém fluxo completo utilizável', t => {
  const { engine } = setup(t);
  installOrder(engine);
  engine.configure({ ordersEnabled: false });
  reachPetConfirmation(engine);
  inbound(engine, '1');
  assert.equal(engine.getState().orders.length, 0);
  assert.equal(conversation(engine).completed, true);
  assert.ok(conversation(engine).messages.some(m => m.media?.id === png.id));
  inbound(engine, 'Oi', { contactId: 'ficticio-b' });
  inbound(engine, '1', { contactId: 'ficticio-b' });
  assert.equal(engine.getState().conversations.find(c => c.contactId === 'ficticio-b').completed, true);
  assert.equal(engine.getState().orders.length, 0);
});

test('modelos versionados são capturados pelo fluxo publicado e preservados no pedido', t => {
  const { engine } = setup(t);
  installOrder(engine);
  inbound(engine, 'Oi');
  const template = engine.getState().orderTemplates.find(m => m.id === 'test-template');
  template.draft.fields.find(f => f.id === 'quantity').max = 1;
  engine.saveOrderTemplate(template);
  engine.publishOrderTemplate(template.id);
  inbound(engine, '2');
  assert.equal(currentOrder(engine).templateVersion, 1);
  assert.equal(orderField(currentOrder(engine), 'quantity').max, 20);
  inbound(engine, 'Oi', { contactId: 'ficticio-b' });
  inbound(engine, '2', { contactId: 'ficticio-b' });
  assert.equal(currentOrder(engine, 'ficticio-b').templateVersion, 1);
  engine.publishFlow('test-flow');
  inbound(engine, 'Oi', { contactId: 'ficticio-c' });
  inbound(engine, '2', { contactId: 'ficticio-c' });
  assert.equal(currentOrder(engine, 'ficticio-c').templateVersion, 2);
  assert.equal(orderField(currentOrder(engine, 'ficticio-c'), 'quantity').max, 1);
  assert.equal(currentOrder(engine).templateVersion, 1);
  assert.equal(currentOrder(engine).flowVersion, 1);
});

test('obrigatórios ausentes bloqueiam alterações para pronto, em produção e concluído', t => {
  const { engine } = setup(t);
  installOrder(engine);
  inbound(engine, 'Oi');
  inbound(engine, '2');
  const order = currentOrder(engine);
  assert.ok(order.missingFields.some(f => (typeof f === 'string' ? f : f.id) === 'photo'));
  for (const status of ['ready', 'processing']) assert.throws(() => engine.orderAction(order.id, { status }), /obrigat|preench|campo|falt/i);
  assert.throws(() => engine.orderAction(order.id, { status: 'done' }));
  assert.throws(() => engine.prepareOrderFinalization(order.id, { text: 'Ainda não pode finalizar.', idempotencyKey: 'missing-fields-finalization' }), /obrigat|preench|campo|falt/i);
  assert.equal(currentOrder(engine).status, 'collecting');
});

test('esclarecimento tipado valida antes de retomar e aceita dez rodadas sem perder o pedido', t => {
  const { engine } = setup(t);
  installOrder(engine);
  reachPetConfirmation(engine);
  inbound(engine, '1');
  const order = currentOrder(engine);
  const beforeNode = conversation(engine).nodeId;
  engine.orderAction(order.id, { action: 'clarify', text: 'Envie uma foto mais nítida.', expectedType: 'image', fieldId: 'photo', required: true });
  assert.equal(currentOrder(engine).status, 'waiting');
  const bad = { provider: 'mock', eventId: 'clarification-invalid', contactId: 'ficticio-a', text: 'Ainda não é imagem' };
  engine.inbound(bad);
  assert.ok(conversation(engine).clarification);
  assert.equal(currentOrder(engine).status, 'waiting');
  const invalidState = engine.getState();
  assert.equal(engine.inbound(bad).duplicate, true);
  assert.deepEqual(engine.getState(), invalidState);
  inbound(engine, 'Foto corrigida fictícia', { media: { ...png, id: 'fixture-corrected' } });
  assert.equal(conversation(engine).clarification, null);
  assert.equal(conversation(engine).nodeId, beforeNode);
  assert.equal(currentOrder(engine).status, 'ready');
  assert.equal(orderField(currentOrder(engine), 'photo').media.id, 'fixture-corrected');
  for (let n = 1; n <= 10; n++) {
    engine.orderAction(order.id, { action: 'clarify', text: `Esclarecimento fictício ${n}`, expectedType: 'text' });
    inbound(engine, `Resposta fictícia ${n}`);
    assert.equal(currentOrder(engine).status, 'ready');
    assert.equal(conversation(engine).nodeId, beforeNode);
  }
  assert.equal(engine.getState().orders.length, 1);
  const updated = currentOrder(engine);
  for (let n = 1; n <= 10; n++) assert.ok(updated.answers.some(a => a.value === `Resposta fictícia ${n}`));
  assert.ok(updated.messages.some(m => m.text === 'Ainda não é imagem'));
  assert.equal(conversation(engine).completed, true);
});

test('retomar cancela esclarecimento pendente sem consumir a etapa do fluxo', t => {
  const { engine } = setup(t);
  installOrder(engine);
  inbound(engine, 'Oi');
  inbound(engine, '2');
  const beforeNode = conversation(engine).nodeId;
  const order = currentOrder(engine);
  engine.orderAction(order.id, { action: 'clarify', text: 'Qual detalhe?', expectedType: 'text' });
  engine.orderAction(order.id, { action: 'resume' });
  assert.equal(conversation(engine).clarification, null);
  assert.equal(conversation(engine).nodeId, beforeNode);
  assert.equal(currentOrder(engine).status, 'collecting');
  inbound(engine, '1');
  assert.equal(conversation(engine).nodeId, 'photo');
});

test('legenda sem download disponível fica no histórico e não satisfaz foto obrigatória', t => {
  const { engine } = setup(t);
  installOrder(engine);
  for (const text of ['Oi', '2', '1']) inbound(engine, text);
  assert.equal(conversation(engine).nodeId, 'photo');
  inbound(engine, 'Legenda recebida, mídia indisponível', { media: null });
  assert.equal(conversation(engine).nodeId, 'photo');
  assert.ok(conversation(engine).messages.some(m => m.text === 'Legenda recebida, mídia indisponível'));
  assert.equal(orderField(currentOrder(engine), 'photo').filled, false);
  assert.notEqual(currentOrder(engine).status, 'ready');
});

const flowerFields = () => [
  templateField('product', 'menu', { options: [{ value: '1', label: 'Rosas' }, { value: '2', label: 'Girassóis' }, { value: '3', label: 'Orquídeas' }] }),
  templateField('want-letter', 'yesno', { options: binaryOptions }),
  templateField('letter', 'longtext', { conditional: { fieldId: 'want-letter', operator: 'equals', value: '1' } }),
  templateField('want-image', 'yesno', { options: binaryOptions }),
  templateField('image', 'image', { conditional: { fieldId: 'want-image', operator: 'equals', value: '1' } }),
  templateField('approved', 'yesno', { options: binaryOptions })
];
const flowerNodes = () => [
  initialMenu,
  question('prices', 'message', 'end', { prompt: 'Preços fictícios das flores.' }),
  startOrder,
  question('product', 'menu', null, { options: [{ value: '1', label: 'Rosas', next: 'save-product' }, { value: '2', label: 'Girassóis', next: 'save-product' }, { value: '3', label: 'Orquídeas', next: 'save-product' }] }),
  saveField('product', 'product', 'want-letter'),
  question('want-letter', 'yesno', null, { options: [{ value: '1', label: 'Sim', next: 'save-letter-yes' }, { value: '2', label: 'Não', next: 'save-letter-no' }] }),
  saveField('want-letter', 'want-letter', 'letter', 'save-letter-yes'),
  saveField('want-letter', 'want-letter', 'want-image', 'save-letter-no'),
  question('letter', 'longtext', 'save-letter'),
  saveField('letter', 'letter', 'want-image'),
  question('want-image', 'yesno', null, { options: [{ value: '1', label: 'Sim', next: 'save-image-yes' }, { value: '2', label: 'Não', next: 'save-image-no' }] }),
  saveField('want-image', 'want-image', 'image', 'save-image-yes'),
  saveField('want-image', 'want-image', 'confirm', 'save-image-no'),
  question('image', 'image', 'save-image'),
  saveField('image', 'image', 'confirm'),
  ...confirmNodes
];

test('floricultura reúne flor, cartinha e foto com condicionais ativos', t => {
  const { engine } = setup(t);
  installOrder(engine, flowerFields(), flowerNodes());
  for (const text of ['Oi', '2', '2', 'sim']) inbound(engine, text);
  assert.equal(conversation(engine).nodeId, 'letter');
  assert.equal(orderField(currentOrder(engine), 'letter').active, true);
  inbound(engine, 'Você ilumina meus dias.\nCom carinho, exemplo fictício.');
  inbound(engine, 'sim');
  assert.equal(conversation(engine).nodeId, 'image');
  assert.equal(orderField(currentOrder(engine), 'image').active, true);
  inbound(engine, 'Foto fictícia para a cartinha', { media: png });
  assert.equal(currentOrder(engine).status, 'collecting');
  inbound(engine, '1');
  const order = currentOrder(engine);
  assert.equal(order.status, 'ready');
  assert.equal(orderField(order, 'product').value, 'Girassóis');
  assert.match(orderField(order, 'letter').value, /Você ilumina/);
  assert.equal(orderField(order, 'image').media.id, png.id);
  assert.equal(order.missingFields.length, 0);
});

test('floricultura sem cartinha e sem foto não exige campos condicionais inativos', t => {
  const { engine } = setup(t);
  installOrder(engine, flowerFields(), flowerNodes());
  for (const text of ['Oi', '2', '3', '2', '2']) inbound(engine, text);
  assert.equal(conversation(engine).nodeId, 'confirm');
  assert.equal(orderField(currentOrder(engine), 'letter').active, false);
  assert.equal(orderField(currentOrder(engine), 'image').active, false);
  inbound(engine, '1');
  const order = currentOrder(engine);
  assert.equal(order.status, 'ready');
  assert.equal(orderField(order, 'letter').filled, false);
  assert.equal(orderField(order, 'image').filled, false);
  assert.equal(order.missingFields.length, 0);
});

test('modelo rejeita dependência condicional futura e fluxo rejeita campo inexistente', t => {
  const { engine } = setup(t);
  engine.saveOrderTemplate({ id: 'invalid-template', name: 'Modelo inválido fictício', draft: { fields: [templateField('before', 'text', { conditional: { fieldId: 'after', operator: 'equals', value: '1' } }), templateField('after', 'yesno', { options: binaryOptions })] } });
  assert.throws(() => engine.publishOrderTemplate('invalid-template'), /condi|anterior|depend|campo/i);
  installOrder(engine);
  const flow = engine.getState().flows.find(f => f.id === 'test-flow');
  flow.draft.nodes.find(n => n.id === 'save-photo').fieldId = 'does-not-exist';
  engine.saveFlow(flow);
  assert.throws(() => engine.publishFlow(flow.id), /campo|modelo|existe/i);
});

test('um pedido aceita mais de trinta perguntas sequenciais sem perder respostas', t => {
  const { engine } = setup(t);
  const count = 35;
  const fields = Array.from({ length: count }, (_, n) => templateField(`detail-${n}`, 'longtext'));
  fields.push(templateField('approved', 'yesno', { options: binaryOptions }));
  const nodes = [{ ...startOrder, next: 'question-0' }];
  for (let n = 0; n < count; n++) {
    nodes.push(question(`question-${n}`, 'longtext', `save-detail-${n}`));
    nodes.push(saveField(`detail-${n}`, `question-${n}`, n + 1 === count ? 'confirm' : `question-${n + 1}`));
  }
  nodes.push(...confirmNodes);
  installOrder(engine, fields, nodes);
  inbound(engine, 'Oi');
  for (let n = 0; n < count; n++) inbound(engine, `Detalhe fictício ${n}`);
  assert.equal(conversation(engine).nodeId, 'confirm');
  assert.equal(currentOrder(engine).status, 'collecting');
  inbound(engine, '1');
  const order = currentOrder(engine);
  assert.equal(order.status, 'ready');
  assert.equal(order.fields.length, count + 1);
  assert.equal(order.missingFields.length, 0);
  for (let n = 0; n < count; n++) assert.equal(orderField(order, `detail-${n}`).value, `Detalhe fictício ${n}`);
});

test('finalização incompleta preserva o histórico e correção tipada preenche o campo antes de liberar', t => {
  const { engine } = setup(t);
  const fields = [templateField('product'), templateField('photo', 'image'), templateField('approved', 'yesno', { options: binaryOptions })];
  const nodes = [startOrder, question('product', 'text', 'save-product'), saveField('product', 'product', 'confirm'), ...confirmNodes];
  installOrder(engine, fields, nodes);
  for (const text of ['Oi', 'Produto fictício', '1']) inbound(engine, text);
  assert.equal(currentOrder(engine).status, 'waiting');
  assert.equal(conversation(engine).paused, true);
  assert.ok(orderField(currentOrder(engine), 'product').filled);
  assert.equal(orderField(currentOrder(engine), 'photo').filled, false);
  const order = currentOrder(engine);
  engine.orderAction(order.id, { action: 'clarify', text: 'Envie a foto faltante.', expectedType: 'image', fieldId: 'photo', required: true });
  inbound(engine, 'Aqui está a foto fictícia', { media: png });
  assert.equal(currentOrder(engine).status, 'ready');
  assert.equal(currentOrder(engine).missingFields.length, 0);
  assert.equal(conversation(engine).paused, false);
  assert.equal(conversation(engine).completed, true);
  assert.ok(currentOrder(engine).messages.some(m => m.text === 'Produto fictício'));
  assert.equal(orderField(currentOrder(engine), 'photo').media.id, png.id);
});

const pdf = { id: 'fixture-pdf', name: 'autorizacao-ficticia.pdf', mime: 'application/pdf', size: 100, url: '/api/media/fixture-pdf' };
const simpleOrderNodes = () => [
  question('welcome', 'menu', null, { prompt: 'Como podemos ajudar?', options: [{ value: '1', label: 'Consultar preços', next: 'prices' }, { value: '2', label: 'Fazer pedido', next: 'pet-photo' }] }),
  question('prices', 'message', 'end', { prompt: 'Preços de demonstração.' }),
  { id: 'pet-photo', type: 'order', label: 'Foto do pet', prompt: 'Envie a foto do pet.', responseType: 'image', next: 'authorization' },
  { id: 'authorization', type: 'order', label: 'Autorização', prompt: 'Envie a autorização em PDF.', responseType: 'document', next: 'thanks' },
  question('thanks', 'message', 'end', { prompt: 'Recebemos seus arquivos fictícios.' }),
  end
];
const simpleConversation = (engine, contactId = 'ficticio-a') => engine.getState().conversations.find(c => c.contactId === contactId);
const beginSimpleOrder = (engine, contactId = 'ficticio-a') => {
  inbound(engine, 'Oi', { contactId });
  inbound(engine, '2', { contactId });
};

test('cartões Pedido simples sem modelo juntam imagem e PDF no mesmo pedido, com legenda', t => {
  const { engine } = setup(t);
  install(engine, simpleOrderNodes());
  beginSimpleOrder(engine);
  assert.equal(conversation(engine).nodeId, 'pet-photo');
  assert.equal(engine.getState().orders.length, 1);
  const reserved = currentOrder(engine);
  assert.equal(reserved.number, 1);
  assert.notEqual(reserved.status, 'ready');
  inbound(engine, 'A foto fictícia do meu pet', { media: png });
  assert.equal(conversation(engine).nodeId, 'authorization');
  assert.equal(currentOrder(engine).id, reserved.id);
  assert.equal(orderField(currentOrder(engine), 'pet-photo').label, 'Foto do pet');
  assert.equal(orderField(currentOrder(engine), 'pet-photo').media.id, png.id);
  assert.equal(currentOrder(engine).fieldValues['pet-photo'].value, 'A foto fictícia do meu pet');
  inbound(engine, 'Autorização fictícia assinada', { media: pdf });
  const order = currentOrder(engine);
  assert.equal(engine.getState().orders.length, 1);
  assert.equal(order.id, reserved.id);
  assert.equal(order.status, 'ready');
  assert.equal(conversation(engine).completed, true);
  assert.equal(orderField(order, 'authorization').media.id, pdf.id);
  assert.equal(orderField(order, 'authorization').caption, 'Autorização fictícia assinada');
  assert.equal(order.fieldValues.authorization.value, 'Autorização fictícia assinada');
  assert.equal(order.missingFields.length, 0);
  assert.ok(order.messages.some(m => m.text === 'A foto fictícia do meu pet' && m.media?.id === png.id));
  assert.ok(order.messages.some(m => m.text === 'Autorização fictícia assinada' && m.media?.id === pdf.id));
});

test('Pedido imagem rejeita texto/PDF e Pedido documento rejeita imagem sem avançar ou sobrescrever', t => {
  const { engine } = setup(t);
  install(engine, simpleOrderNodes());
  beginSimpleOrder(engine);
  for (const event of [{ text: 'Ainda não é imagem' }, { text: 'PDF não é foto', media: pdf }]) {
    inbound(engine, event.text, event);
    assert.equal(conversation(engine).nodeId, 'pet-photo');
    assert.equal(currentOrder(engine).fieldValues['pet-photo']?.media ?? null, null);
    assert.notEqual(currentOrder(engine).status, 'ready');
  }
  const photoEvent = { provider: 'mock', eventId: 'simple-photo-retry', contactId: 'ficticio-a', text: 'Imagem correta fictícia', media: png };
  engine.inbound(photoEvent);
  const savedPhoto = currentOrder(engine).fieldValues['pet-photo'];
  const beforeRetry = engine.getState();
  assert.equal(engine.inbound(photoEvent).duplicate, true);
  assert.deepEqual(engine.getState(), beforeRetry);
  inbound(engine, 'Imagem não substitui documento', { media: { ...png, id: 'fixture-other-photo' } });
  assert.equal(conversation(engine).nodeId, 'authorization');
  assert.deepEqual(currentOrder(engine).fieldValues['pet-photo'], savedPhoto);
  assert.equal(currentOrder(engine).fieldValues.authorization?.media ?? null, null);
  assert.notEqual(currentOrder(engine).status, 'ready');
  inbound(engine, 'Documento correto fictício', { media: pdf });
  assert.equal(currentOrder(engine).status, 'ready');
  assert.equal(currentOrder(engine).fieldValues['pet-photo'].media.id, png.id);
  assert.equal(currentOrder(engine).fieldValues.authorization.media.id, pdf.id);
  assert.equal(engine.getState().orders.length, 1);
});

test('cartão Pedido mensagem grava texto com nome do cartão sem configuração de modelo', t => {
  const { engine } = setup(t);
  const nodes = [
    { id: 'brief', type: 'order', label: 'Texto da cartinha', prompt: 'Qual é o texto da cartinha?', responseType: 'message', next: 'thanks' },
    question('thanks', 'message', 'end', { prompt: 'Texto recebido.' }),
    end
  ];
  install(engine, nodes);
  inbound(engine, 'Oi');
  assert.equal(conversation(engine).nodeId, 'brief');
  assert.equal(engine.getState().orders.length, 1);
  inbound(engine, 'Legenda não substitui mensagem solicitada', { media: png });
  assert.equal(conversation(engine).nodeId, 'brief');
  assert.equal(currentOrder(engine).fieldValues.brief, undefined);
  assert.notEqual(currentOrder(engine).status, 'ready');
  inbound(engine, 'Primeira linha da cartinha fictícia.\nSegunda linha.');
  const order = currentOrder(engine);
  assert.equal(order.status, 'ready');
  assert.equal(order.fields.length, 1);
  assert.equal(orderField(order, 'brief').label, 'Texto da cartinha');
  assert.equal(orderField(order, 'brief').value, 'Primeira linha da cartinha fictícia.\nSegunda linha.');
  assert.equal(order.missingFields.length, 0);
});

test('Pedido simples preserva nomes dos cartões da versão publicada na contratação', t => {
  const { engine } = setup(t);
  install(engine, simpleOrderNodes());
  beginSimpleOrder(engine);
  const flow = engine.getState().flows.find(f => f.id === 'test-flow');
  flow.draft.nodes.find(n => n.id === 'pet-photo').label = 'Imagem favorita';
  flow.draft.nodes.find(n => n.id === 'authorization').label = 'Documento atualizado';
  engine.saveFlow(flow);
  engine.publishFlow(flow.id);
  inbound(engine, 'Foto da contratação anterior', { media: png });
  inbound(engine, 'Autorização da contratação anterior', { media: pdf });
  assert.equal(orderField(currentOrder(engine), 'pet-photo').label, 'Foto do pet');
  assert.equal(orderField(currentOrder(engine), 'authorization').label, 'Autorização');
  assert.equal(currentOrder(engine).flowVersion, 1);
  beginSimpleOrder(engine, 'ficticio-b');
  inbound(engine, 'Foto da contratação nova', { contactId: 'ficticio-b', media: png });
  inbound(engine, 'Autorização da contratação nova', { contactId: 'ficticio-b', media: pdf });
  assert.equal(orderField(currentOrder(engine, 'ficticio-b'), 'pet-photo').label, 'Imagem favorita');
  assert.equal(orderField(currentOrder(engine, 'ficticio-b'), 'authorization').label, 'Documento atualizado');
  assert.equal(currentOrder(engine, 'ficticio-b').flowVersion, 2);
  assert.equal(engine.getState().orders.length, 2);
});

test('sem comandos globais configurados, opção local 0 e textos retomar/novo são respostas comuns', t => {
  const { engine } = setup(t);
  install(engine, [question('first', 'menu', null, { options: [{ value: '0', label: 'Terminar consulta', next: 'end' }, { value: '1', label: 'Continuar', next: 'second' }] }), question('second'), end]);
  inbound(engine, 'Oi');
  inbound(engine, '0');
  assert.equal(conversation(engine).completed, true);
  assert.equal(conversation(engine).answers[0].value, 'Terminar consulta');
  const nodes = [question('first', 'text', 'second'), question('second', 'text', 'third'), question('third'), end];
  install(engine, nodes);
  inbound(engine, 'Oi', { contactId: 'ficticio-b' });
  for (const text of ['0', 'retomar', 'novo']) inbound(engine, text, { contactId: 'ficticio-b' });
  const b = simpleConversation(engine, 'ficticio-b');
  assert.equal(b.completed, true);
  assert.deepEqual(b.answers.map(a => a.value), ['0', 'retomar', 'novo']);
});

test('gatilhos explícitos avaliam legenda exata, preservam anexo avulso e retomam o mesmo pedido', t => {
  const { engine } = setup(t);
  const nodes = simpleOrderNodes();
  nodes.push(
    { id: 'trigger-menu', type: 'trigger', label: 'Voltar ao menu', matchText: '0', matchMode: 'exact', priority: 100, enabled: true, next: 'welcome' },
    { id: 'trigger-resume', type: 'trigger', label: 'Retomar pedido', matchText: 'retomar', matchMode: 'exact', priority: 100, enabled: true, next: 'resume-order' },
    { id: 'resume-order', type: 'resume', label: 'Retomar pedido suspenso', next: 'welcome' }
  );
  install(engine, nodes);
  beginSimpleOrder(engine);
  inbound(engine, 'CPF 0000', { media: png });
  assert.equal(conversation(engine).nodeId, 'authorization');
  const order = currentOrder(engine);
  assert.equal(orderField(order, 'pet-photo').media.id, png.id);
  assert.equal(order.fieldValues['pet-photo'].value, 'CPF 0000');
  const extraMedia = { ...png, id: 'trigger-extra-media' };
  inbound(engine, '0', { media: extraMedia });
  assert.equal(conversation(engine).nodeId, 'welcome');
  assert.equal(currentOrder(engine).id, order.id);
  assert.equal(currentOrder(engine).fieldValues.authorization, undefined);
  assert.ok(currentOrder(engine).attachments.some(a => (a.media?.id || a.id) === extraMedia.id));
  inbound(engine, '  RETOMAR!  ');
  assert.equal(conversation(engine).nodeId, 'authorization');
  assert.equal(engine.getState().orders.length, 1);
  assert.equal(currentOrder(engine).number, 1);
  assert.equal(currentOrder(engine).id, order.id);
  assert.deepEqual(currentOrder(engine).fieldValues['pet-photo'], order.fieldValues['pet-photo']);
  inbound(engine, 'Documento fictício após retomar', { media: pdf });
  assert.equal(currentOrder(engine).status, 'ready');
  assert.equal(engine.getState().orders.length, 1);
  assert.equal(currentOrder(engine).fieldValues.authorization.media.id, pdf.id);
});

test('gatilho frase usa palavras inteiras, é opt-in e pausa humano uma vez sem gravar comando como campo', t => {
  const { engine } = setup(t);
  const nodes = [
    question('first', 'text', 'second'), question('second', 'text', 'third'), question('third'), end,
    { id: 'support', type: 'human', label: 'Atendimento humano', prompt: 'Uma pessoa continuará a conversa.', next: null },
    { id: 'trigger-agent', type: 'trigger', label: 'Pedir agente', matchText: 'falar com agente', matchMode: 'phrase', priority: 10, enabled: true, next: 'support' },
    { id: 'disabled-trigger', type: 'trigger', label: 'Sem ativação', matchText: '0', matchMode: 'exact', priority: 99, next: 'support' }
  ];
  install(engine, nodes);
  inbound(engine, 'Oi');
  inbound(engine, '0');
  assert.equal(conversation(engine).nodeId, 'second');
  assert.equal(conversation(engine).answers[0].value, '0');
  inbound(engine, 'Quero falar com agentes');
  assert.equal(conversation(engine).nodeId, 'third');
  assert.equal(conversation(engine).paused, false);
  assert.equal(conversation(engine).answers[1].value, 'Quero falar com agentes');
  const request = { provider: 'mock', eventId: 'human-trigger-retry', contactId: 'ficticio-a', text: 'Quero FALAR COM AGENTE, por favor!' };
  engine.inbound(request);
  assert.equal(conversation(engine).paused, true);
  assert.equal(conversation(engine).nodeId, 'support');
  assert.equal(conversation(engine).answers.length, 2);
  const beforeRetry = engine.getState();
  assert.equal(engine.inbound(request).duplicate, true);
  assert.deepEqual(engine.getState(), beforeRetry);
  const outboundBefore = conversation(engine).messages.filter(m => m.direction === 'out').length;
  inbound(engine, 'Quero falar com agente de novo');
  assert.equal(conversation(engine).paused, true);
  assert.equal(conversation(engine).messages.filter(m => m.direction === 'out').length, outboundBefore);
});

test('gatilhos usam prioridade decrescente e id crescente para desempate determinístico', t => {
  const { engine } = setup(t);
  const trigger = (id, matchText, priority, next) => ({ id, type: 'trigger', matchText, matchMode: 'exact', priority, enabled: true, next });
  const nodes = [
    question('first'), end,
    question('winner-high', 'message', 'end', { prompt: 'Alta prioridade escolhida.' }),
    question('winner-low', 'message', 'end', { prompt: 'Baixa prioridade não deve vencer.' }),
    question('winner-a', 'message', 'end', { prompt: 'Primeiro por id escolhido.' }),
    question('winner-b', 'message', 'end', { prompt: 'Último por id não deve vencer.' }),
    trigger('trigger-low', 'ajuda', 1, 'winner-low'),
    trigger('trigger-high', 'ajuda', 20, 'winner-high'),
    trigger('trigger-b', 'equipe', 5, 'winner-b'),
    trigger('trigger-a', 'equipe', 5, 'winner-a')
  ];
  install(engine, nodes);
  inbound(engine, 'Oi');
  inbound(engine, 'ajuda');
  assert.ok(conversation(engine).messages.some(m => m.text === 'Alta prioridade escolhida.'));
  assert.ok(!conversation(engine).messages.some(m => m.text === 'Baixa prioridade não deve vencer.'));
  assert.equal(conversation(engine).answers.length, 0);
  inbound(engine, 'Oi', { contactId: 'ficticio-b' });
  inbound(engine, 'equipe', { contactId: 'ficticio-b' });
  const b = simpleConversation(engine, 'ficticio-b');
  assert.ok(b.messages.some(m => m.text === 'Primeiro por id escolhido.'));
  assert.ok(!b.messages.some(m => m.text === 'Último por id não deve vencer.'));
  assert.equal(b.answers.length, 0);
});

test('publicação rejeita opção local conflitante com gatilho ativo e conexão normal entrando em gatilho', t => {
  const { engine } = setup(t);
  const badFlow = (id, nodes) => engine.saveFlow({ id, name: 'Fluxo inválido de gatilho', draft: { start: nodes[0].id, nodes } });
  badFlow('conflict', [
    question('menu', 'menu', null, { options: [{ value: '0', label: 'Opção local zero', next: 'end' }, { value: '1', label: 'Outra opção', next: 'answer' }] }),
    question('answer'), end,
    { id: 'trigger-zero', type: 'trigger', matchText: '0', matchMode: 'exact', priority: 1, enabled: true, next: 'answer' }
  ]);
  assert.throws(() => engine.publishFlow('conflict'), /conflit|opção|gatilho|reservad/i);
  badFlow('incoming', [
    question('first', 'message', 'trigger-first'),
    { id: 'trigger-first', type: 'trigger', matchText: 'olá', matchMode: 'exact', priority: 1, enabled: true, next: 'end' },
    end
  ]);
  assert.throws(() => engine.publishFlow('incoming'), /gatilho|entrada|conex|receber|destino/i);
});

const groupedOrderNodes = () => [
  question('welcome', 'menu', null, { prompt: 'O que deseja?', options: [{ value: '1', label: 'Preços', next: 'prices' }, { value: '2', label: 'Contratar', next: 'group-order' }] }),
  question('prices', 'message', 'end', { prompt: 'Preços fictícios.' }),
  { id: 'group-order', type: 'order', label: 'Personalização fictícia', next: 'thanks', steps: [
    { id: 'customer-name', label: 'Nome do cliente', prompt: 'Qual é o seu nome?', responseType: 'message' },
    { id: 'pet-image', label: 'Foto do pet', prompt: 'Envie a foto do pet.', responseType: 'image' },
    { id: 'authorization-pdf', label: 'Autorização', prompt: 'Envie o documento em PDF.', responseType: 'document' },
    { id: 'inscription-text', label: 'Texto da gravação', prompt: 'Qual texto vai na gravação?', responseType: 'message' },
    { id: 'reference-image', label: 'Imagem de referência', prompt: 'Envie a imagem de referência.', responseType: 'image' }
  ] },
  question('thanks', 'message', 'end', { prompt: 'Dados fictícios recebidos.' }),
  end
];

test('um cartão Pedido agrupa cinco etapas de mensagem, foto e PDF no mesmo pedido', t => {
  const { engine } = setup(t);
  install(engine, groupedOrderNodes());
  beginSimpleOrder(engine);
  const id = currentOrder(engine).id;
  assert.equal(conversation(engine).nodeId, 'group-order');
  assert.equal(conversation(engine).orderStepIndex, 0);
  inbound(engine, 'Nome fictício da cliente');
  assert.equal(conversation(engine).nodeId, 'group-order');
  assert.equal(conversation(engine).orderStepIndex, 1);
  inbound(engine, 'PDF não vale como foto', { media: pdf });
  assert.equal(conversation(engine).orderStepIndex, 1);
  assert.equal(currentOrder(engine).fieldValues['pet-image'], undefined);
  const photoEvent = { provider: 'mock', eventId: 'grouped-photo-retry', contactId: 'ficticio-a', text: 'Legenda do pet fictício', media: png };
  engine.inbound(photoEvent);
  assert.equal(conversation(engine).orderStepIndex, 2);
  const afterPhoto = engine.getState();
  assert.equal(engine.inbound(photoEvent).duplicate, true);
  assert.deepEqual(engine.getState(), afterPhoto);
  inbound(engine, 'Autorização fictícia', { media: pdf });
  assert.equal(conversation(engine).orderStepIndex, 3);
  inbound(engine, 'Texto fictício para a gravação.');
  assert.equal(conversation(engine).orderStepIndex, 4);
  assert.notEqual(currentOrder(engine).status, 'ready');
  inbound(engine, 'Referência fictícia', { media: { ...png, id: 'grouped-reference' } });
  const order = currentOrder(engine);
  assert.equal(order.id, id);
  assert.equal(order.status, 'ready');
  assert.equal(engine.getState().orders.length, 1);
  assert.equal(order.fields.length, 5);
  assert.equal(order.fieldValues['customer-name'].value, 'Nome fictício da cliente');
  assert.equal(order.fieldValues['pet-image'].media.id, png.id);
  assert.equal(order.fieldValues['pet-image'].value, 'Legenda do pet fictício');
  assert.equal(order.fieldValues['authorization-pdf'].media.id, pdf.id);
  assert.equal(order.fieldValues['inscription-text'].value, 'Texto fictício para a gravação.');
  assert.equal(order.fieldValues['reference-image'].media.id, 'grouped-reference');
  assert.equal(conversation(engine).completed, true);
});

test('ask com arestas canônicas usa respostas arbitrárias normalizadas, fallback e posições persistidas', t => {
  const { engine } = setup(t);
  const nodes = [
    { id: 'intro', type: 'ask', label: 'Escolha', prompt: 'Digite ver preços ou quero contratar.', position: { x: 80, y: 80 } },
    { id: 'prices', type: 'message', label: 'Preços', prompt: 'Tabela fictícia de preços.', position: { x: 420, y: 80 } },
    { id: 'details', type: 'ask', label: 'Nome', prompt: 'Qual é o seu nome?', position: { x: 420, y: 300 } },
    { id: 'invalid', type: 'message', label: 'Recuperar', prompt: 'Escolha uma das respostas indicadas.', position: { x: 80, y: 300 } },
    { ...end, position: { x: 760, y: 180 } }
  ];
  const edges = [
    { id: 'prices-choice', source: 'intro', target: 'prices', condition: { type: 'exact', value: 'ver preços' } },
    { id: 'contract-choice', source: 'intro', target: 'details', condition: { type: 'exact', value: 'quero contratar' } },
    { id: 'fallback', source: 'intro', target: 'invalid', condition: { type: 'always' } },
    { id: 'prices-end', source: 'prices', target: 'end', condition: { type: 'always' } },
    { id: 'details-end', source: 'details', target: 'end', condition: { type: 'always' } },
    { id: 'retry', source: 'invalid', target: 'intro', condition: { type: 'always' } }
  ];
  engine.saveFlow({ id: 'test-flow', name: 'Arestas fictícias', draft: { start: 'intro', nodes, edges } });
  engine.publishFlow('test-flow');
  const flow = engine.getState().flows.find(f => f.id === 'test-flow');
  assert.deepEqual(flow.draft.nodes.find(n => n.id === 'intro').position, { x: 80, y: 80 });
  assert.equal(flow.draft.edges.find(e => e.id === 'contract-choice').condition.value, 'quero contratar');
  assert.equal(flow.draft.edges.find(e => e.id === 'retry').target, 'intro');
  inbound(engine, 'Oi');
  inbound(engine, '  QUERO CONTRATAR!  ');
  assert.equal(conversation(engine).nodeId, 'details');
  inbound(engine, 'Ana fictícia');
  assert.equal(conversation(engine).completed, true);
  assert.equal(engine.getState().orders.length, 0);
  inbound(engine, 'Oi', { contactId: 'ficticio-b' });
  inbound(engine, 'caminho inexistente', { contactId: 'ficticio-b' });
  const b = simpleConversation(engine, 'ficticio-b');
  assert.equal(b.nodeId, 'intro');
  assert.ok(b.messages.some(m => m.text === 'Escolha uma das respostas indicadas.'));
  inbound(engine, 'Oi', { contactId: 'ficticio-c' });
  inbound(engine, 'VER PRECOS.', { contactId: 'ficticio-c' });
  const c = simpleConversation(engine, 'ficticio-c');
  assert.equal(c.completed, true);
  assert.ok(c.messages.some(m => m.text === 'Tabela fictícia de preços.'));
});

const readySimpleOrder = engine => {
  install(engine, simpleOrderNodes());
  beginSimpleOrder(engine);
  inbound(engine, 'Foto fictícia', { media: png });
  inbound(engine, 'Autorização fictícia', { media: pdf });
  return currentOrder(engine);
};

test('finalização falha sem limpar conversa; sucesso preserva execução e novo oi só reserva ao contratar', t => {
  const { engine } = setup(t);
  const order = readySimpleOrder(engine);
  const text = 'Seu pedido fictício foi finalizado.';
  const idempotencyKey = 'finalization-retry-key';
  const before = conversation(engine);
  engine.prepareOrderFinalization(order.id, { text, idempotencyKey });
  assert.equal(currentOrder(engine).finalization.status, 'pending');
  assert.equal(currentOrder(engine).status, 'ready');
  assert.ok(!conversation(engine).messages.some(m => m.direction === 'out' && m.text === text));
  engine.completeOrderFinalization(order.id, { idempotencyKey, success: false, error: 'Falha fictícia de entrega' });
  assert.equal(currentOrder(engine).finalization.status, 'failed');
  assert.equal(currentOrder(engine).status, 'ready');
  assert.equal(conversation(engine).nodeId, before.nodeId);
  assert.equal(conversation(engine).orderId, before.orderId);
  assert.deepEqual(conversation(engine).answers, before.answers);
  assert.throws(() => engine.prepareOrderFinalization(order.id, { text: 'Outro texto', idempotencyKey }));
  assert.throws(() => engine.orderAction(order.id, { status: 'done' }));
  engine.prepareOrderFinalization(order.id, { text, idempotencyKey });
  engine.completeOrderFinalization(order.id, { idempotencyKey, success: true });
  const completedOrder = engine.getState().orders.find(o => o.id === order.id);
  assert.equal(completedOrder.status, 'done');
  assert.equal(conversation(engine).orderId, before.orderId);
  assert.deepEqual(conversation(engine).answers, before.answers);
  assert.equal(conversation(engine).completed, true);
  assert.equal(conversation(engine).messages.filter(m => m.direction === 'out' && m.text === text).length, 1);
  assert.ok(completedOrder.messages.some(m => m.direction === 'out' && m.text === text));
  const afterSuccess = engine.getState();
  assert.throws(() => engine.prepareOrderFinalization(order.id, { text: 'Outro texto após sucesso', idempotencyKey }));
  engine.completeOrderFinalization(order.id, { idempotencyKey, success: true });
  assert.deepEqual(engine.getState(), afterSuccess);
  inbound(engine, 'Oi');
  assert.equal(conversation(engine).nodeId, 'welcome');
  assert.equal(conversation(engine).orderId, null);
  assert.equal(engine.getState().orders.length, 1);
  inbound(engine, '2');
  assert.equal(engine.getState().orders.length, 2);
  assert.equal(currentOrder(engine).number, 2);
  assert.notEqual(currentOrder(engine).id, order.id);
});

test('sucesso tardio de finalização antiga preserva nova contratação e histórico arquivado', t => {
  const { engine } = setup(t);
  const oldOrder = readySimpleOrder(engine);
  const text = 'Pedido anterior fictício concluído.';
  const idempotencyKey = 'old-finalization-key';
  engine.prepareOrderFinalization(oldOrder.id, { text, idempotencyKey });
  inbound(engine, 'Oi');
  inbound(engine, '2');
  const active = currentOrder(engine);
  assert.notEqual(active.id, oldOrder.id);
  const before = conversation(engine);
  engine.completeOrderFinalization(oldOrder.id, { idempotencyKey, success: true });
  assert.equal(conversation(engine).orderId, active.id);
  assert.equal(conversation(engine).nodeId, before.nodeId);
  assert.deepEqual(conversation(engine).answers, before.answers);
  assert.equal(currentOrder(engine).status, active.status);
  const archived = engine.getState().orders.find(o => o.id === oldOrder.id);
  assert.equal(archived.status, 'done');
  assert.ok(archived.messages.some(m => m.direction === 'out' && m.text === text));
  assert.equal(archived.fieldValues['pet-photo'].media.id, png.id);
  const after = engine.getState();
  engine.completeOrderFinalization(oldOrder.id, { idempotencyKey, success: true });
  assert.deepEqual(engine.getState(), after);
});

test('finalização em pausa aguarda Devolver continue e executa afterFinish sem apagar respostas', t => {
  const { engine } = setup(t);
  const nodes = [
    { id: 'brief', type: 'order', label: 'Cartinha', prompt: 'Qual é o texto?', responseType: 'message', next: 'thanks', afterFinish: 'post-finalization' },
    question('thanks', 'message', 'end', { prompt: 'Texto recebido.' }), end,
    question('post-finalization', 'message', 'end', { prompt: 'Saída após finalizar o pedido fictício.' })
  ];
  install(engine, nodes);
  inbound(engine, 'Oi');
  inbound(engine, 'Texto fictício da cartinha.');
  const order = currentOrder(engine);
  const before = conversation(engine);
  engine.setConversation(before.id, { paused: true });
  engine.prepareOrderFinalization(order.id, { text: 'Finalização fictícia entregue.', idempotencyKey: 'paused-finalization' });
  engine.completeOrderFinalization(order.id, { idempotencyKey: 'paused-finalization', success: true });
  assert.equal(currentOrder(engine).status, 'done');
  assert.equal(conversation(engine).paused, true);
  assert.ok(conversation(engine).pendingFinalization);
  assert.deepEqual(conversation(engine).answers, before.answers);
  assert.ok(!conversation(engine).messages.some(m => m.text === 'Saída após finalizar o pedido fictício.'));
  engine.setConversation(before.id, { paused: false, resumeMode: 'continue' });
  assert.equal(conversation(engine).paused, false);
  assert.equal(conversation(engine).pendingFinalization ?? null, null);
  assert.equal(conversation(engine).orderId, before.orderId);
  assert.deepEqual(conversation(engine).answers, before.answers);
  assert.equal(engine.getState().orders.length, 1);
  assert.equal(conversation(engine).messages.filter(m => m.text === 'Saída após finalizar o pedido fictício.').length, 1);
});

test('Devolver restart inicia a publicação atual e preserva histórico e pedido anterior', t => {
  const { engine } = setup(t);
  const oldOrder = readySimpleOrder(engine);
  const before = conversation(engine);
  engine.setConversation(before.id, { paused: true });
  const flow = engine.getState().flows.find(f => f.id === 'test-flow');
  flow.draft.nodes.find(n => n.id === 'welcome').prompt = 'Menu da publicação mais recente.';
  engine.saveFlow(flow);
  engine.publishFlow(flow.id);
  engine.setConversation(before.id, { paused: false, resumeMode: 'restart' });
  assert.equal(conversation(engine).paused, false);
  assert.equal(conversation(engine).flowVersion, 2);
  assert.equal(conversation(engine).nodeId, 'welcome');
  assert.equal(conversation(engine).orderId, null);
  assert.deepEqual(conversation(engine).answers, []);
  assert.ok(conversation(engine).messages.some(m => m.text === 'Foto fictícia' && m.media?.id === png.id));
  assert.match(conversation(engine).messages.at(-1).text, /publicação mais recente/);
  assert.equal(engine.getState().orders.length, 1);
  const archived = engine.getState().orders.find(o => o.id === oldOrder.id);
  assert.equal(archived.fieldValues['pet-photo'].media.id, png.id);
  assert.equal(archived.flowVersion, 1);
});

test('agendamento de mensagem por trinta minutos retém na pausa, continua uma vez e cancela no restart', t => {
  let ms = Date.parse('2026-01-20T12:00:00Z');
  const engine = createEngine({ now: () => ms });
  t.after(() => engine.close());
  install(engine, [
    question('first', 'text', 'later'),
    question('later', 'message', 'end', { prompt: 'Mensagem fictícia após trinta minutos.', sendMode: 'delay', delayMinutes: 30 }),
    end
  ]);
  inbound(engine, 'Oi');
  inbound(engine, 'Começar espera');
  const firstJob = engine.getState().scheduledMessages[0];
  assert.equal(firstJob.status, 'pending');
  assert.equal(firstJob.dueAt, '2026-01-20T12:30:00.000Z');
  assert.equal(conversation(engine).nodeId, 'later');
  assert.ok(!conversation(engine).messages.some(m => m.text === 'Mensagem fictícia após trinta minutos.'));
  engine.processScheduled({ now: ms + 29 * 60000 });
  assert.equal(engine.getState().scheduledMessages[0].status, 'pending');
  const id = conversation(engine).id;
  engine.setConversation(id, { paused: true });
  ms += 31 * 60000;
  engine.processScheduled({ now: ms });
  assert.equal(engine.getState().scheduledMessages[0].status, 'pending');
  assert.ok(!conversation(engine).messages.some(m => m.text === 'Mensagem fictícia após trinta minutos.'));
  engine.setConversation(id, { paused: false, resumeMode: 'continue' });
  engine.processScheduled({ now: ms });
  assert.equal(engine.getState().scheduledMessages[0].status, 'sent');
  assert.equal(conversation(engine).completed, true);
  assert.equal(conversation(engine).messages.filter(m => m.text === 'Mensagem fictícia após trinta minutos.').length, 1);
  const afterSend = engine.getState();
  engine.processScheduled({ now: ms });
  assert.deepEqual(engine.getState(), afterSend);
  inbound(engine, 'Oi');
  inbound(engine, 'Segunda espera');
  const pending = engine.getState().scheduledMessages.find(j => j.status === 'pending');
  assert.ok(pending);
  engine.setConversation(id, { paused: true });
  engine.setConversation(id, { paused: false, resumeMode: 'restart' });
  assert.equal(engine.getState().scheduledMessages.find(j => j.id === pending.id).status, 'cancelled');
  assert.equal(conversation(engine).nodeId, 'first');
  ms += 60 * 60000;
  engine.processScheduled({ now: ms });
  assert.equal(conversation(engine).messages.filter(m => m.text === 'Mensagem fictícia após trinta minutos.').length, 1);
});

test('gatilho de retorno restaura índice da etapa agrupada sem perder respostas nem criar pedido extra', t => {
  const { engine } = setup(t);
  const nodes = groupedOrderNodes();
  nodes.push(
    { id: 'group-menu-trigger', type: 'trigger', matchText: '0', matchMode: 'exact', priority: 100, enabled: true, next: 'welcome' },
    { id: 'group-resume-trigger', type: 'trigger', matchText: 'retomar', matchMode: 'exact', priority: 100, enabled: true, next: 'group-resume' },
    { id: 'group-resume', type: 'resume', next: 'welcome' }
  );
  install(engine, nodes);
  beginSimpleOrder(engine);
  inbound(engine, 'Nome fictício');
  inbound(engine, 'Foto fictícia para o grupo', { media: png });
  assert.equal(conversation(engine).orderStepIndex, 2);
  const order = currentOrder(engine);
  inbound(engine, '0');
  assert.equal(conversation(engine).nodeId, 'welcome');
  inbound(engine, 'retomar');
  assert.equal(conversation(engine).nodeId, 'group-order');
  assert.equal(conversation(engine).orderStepIndex, 2);
  assert.equal(currentOrder(engine).id, order.id);
  assert.equal(engine.getState().orders.length, 1);
  assert.deepEqual(currentOrder(engine).fieldValues['customer-name'], order.fieldValues['customer-name']);
  assert.deepEqual(currentOrder(engine).fieldValues['pet-image'], order.fieldValues['pet-image']);
  inbound(engine, 'Autorização fictícia após retomar', { media: pdf });
  assert.equal(conversation(engine).orderStepIndex, 3);
  inbound(engine, 'Texto fictício após retomar');
  inbound(engine, 'Referência fictícia após retomar', { media: { ...png, id: 'reference-after-resume' } });
  assert.equal(currentOrder(engine).status, 'ready');
  assert.equal(engine.getState().orders.length, 1);
});

test('foto com legenda fora de Pedido fica na conversa e na resposta comum sem criar pedido', t => {
  const { engine } = setup(t);
  install(engine, [question('first', 'image'), end]);
  inbound(engine, 'Oi');
  const caption = 'Foto fictícia enviada fora de contratação.';
  inbound(engine, caption, { media: { ...png, id: 'outside-order-photo' } });
  const c = conversation(engine);
  assert.equal(engine.getState().orders.length, 0);
  assert.equal(c.orderId, null);
  assert.equal(c.answers.length, 1);
  assert.equal(c.answers[0].media.id, 'outside-order-photo');
  assert.equal(c.answers[0].caption, caption);
  assert.equal(c.answers[0].value, caption);
  assert.ok(c.messages.some(m => m.direction === 'in' && m.text === caption && m.media?.id === 'outside-order-photo'));
});

test('mídia na opção válida de menu vira anexo avulso do único pedido ativo sem preencher foto obrigatória', t => {
  const { engine } = setup(t);
  installOrder(engine);
  inbound(engine, 'Oi');
  inbound(engine, '2');
  assert.equal(conversation(engine).nodeId, 'product');
  const order = currentOrder(engine);
  const extraMedia = { ...png, id: 'unbound-menu-photo' };
  const event = { provider: 'mock', eventId: 'unbound-menu-photo-event', contactId: 'ficticio-a', text: '1', media: extraMedia };
  engine.inbound(event);
  assert.equal(conversation(engine).nodeId, 'photo');
  assert.equal(currentOrder(engine).id, order.id);
  assert.equal(orderField(currentOrder(engine), 'product').value, 'Placa');
  assert.equal(orderField(currentOrder(engine), 'photo').filled, false);
  assert.equal(currentOrder(engine).fieldValues.photo, undefined);
  assert.ok(!Object.values(currentOrder(engine).fieldValues).some(a => a.media?.id === extraMedia.id));
  const attachment = currentOrder(engine).attachments.find(a => (a.media?.id || a.id) === extraMedia.id);
  assert.ok(attachment);
  assert.equal(attachment.caption, '1');
  assert.ok(currentOrder(engine).messages.some(m => m.text === '1' && m.media?.id === extraMedia.id));
  const beforeRetry = engine.getState();
  assert.equal(engine.inbound(event).duplicate, true);
  assert.deepEqual(engine.getState(), beforeRetry);
  assert.equal(currentOrder(engine).attachments.filter(a => (a.media?.id || a.id) === extraMedia.id).length, 1);
});

test('mídia sem campo vinculado com dois pedidos ativos permanece somente na conversa', t => {
  const { engine } = setup(t);
  const firstOrder = readySimpleOrder(engine);
  beginSimpleOrder(engine);
  inbound(engine, 'Segunda foto fictícia', { media: { ...png, id: 'second-order-photo' } });
  inbound(engine, 'Segundo documento fictício', { media: { ...pdf, id: 'second-order-document' } });
  const secondOrder = currentOrder(engine);
  assert.notEqual(secondOrder.id, firstOrder.id);
  assert.equal(engine.getState().orders.filter(o => !['done', 'cancelled'].includes(o.status)).length, 2);
  inbound(engine, 'Oi');
  assert.equal(conversation(engine).nodeId, 'welcome');
  assert.equal(conversation(engine).orderId, null);
  const before = engine.getState().orders;
  const ambiguousMedia = { ...png, id: 'ambiguous-conversation-only' };
  const caption = 'Arquivo avulso sem pedido especificado.';
  inbound(engine, caption, { media: ambiguousMedia });
  assert.equal(conversation(engine).nodeId, 'welcome');
  assert.ok(conversation(engine).messages.some(m => m.text === caption && m.media?.id === ambiguousMedia.id));
  const orders = engine.getState().orders;
  assert.equal(orders.length, 2);
  for (const order of orders) {
    const prior = before.find(o => o.id === order.id);
    assert.deepEqual(order.fieldValues, prior.fieldValues);
    assert.deepEqual(order.attachments, prior.attachments);
    assert.ok(!order.attachments.some(a => (a.media?.id || a.id) === ambiguousMedia.id));
    assert.ok(!Object.values(order.fieldValues).some(a => a.media?.id === ambiguousMedia.id));
    assert.ok(!order.messages.some(m => m.media?.id === ambiguousMedia.id));
  }
});

test('auditoria deduplica ação por id, registra editor do fluxo e remove credenciais extras do ator', t => {
  const { engine } = setup(t);
  install(engine);
  const beforeCount = engine.getState().auditEvents?.length || 0;
  const privateMarker = 'DADO_FICTICIO_NAO_DEVE_APARECER_NA_AUDITORIA';
  const actor = { id: 'operator-fixture', username: 'ana.ficticia', name: 'Ana Fictícia', password: privateMarker, passwordHash: privateMarker, token: privateMarker, arbitraryExtra: privateMarker };
  const entry = { id: 'audit-flow-save-fixture', actor, action: 'flow.save', targetId: 'test-flow' };
  engine.recordAudit(entry);
  const state = engine.getState();
  const audit = state.auditEvents.find(a => a.id === entry.id);
  assert.ok(audit);
  assert.equal(state.auditEvents.length, beforeCount + 1);
  assert.deepEqual(audit.actor, { id: actor.id, username: actor.username, name: actor.name });
  assert.equal(audit.action, entry.action);
  assert.equal(audit.targetId, 'test-flow');
  const updatedBy = state.flows.find(f => f.id === 'test-flow').updatedBy;
  assert.equal(updatedBy.id, actor.id);
  assert.equal(updatedBy.username, actor.username);
  assert.equal(updatedBy.name, actor.name);
  assert.ok(Number.isFinite(Date.parse(updatedBy.at)));
  assert.deepEqual(Object.keys(updatedBy).sort(), ['at', 'id', 'name', 'username']);
  assert.ok(!JSON.stringify(state).includes(privateMarker));
  engine.recordAudit(entry);
  assert.deepEqual(engine.getState(), state);
});
