const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createClient } = require('../integrada/euplus-course-client.js');

const FRONT_ID = 'empreender';
const ROOT = path.join(__dirname, '..');
const APP_SOURCE = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');

function fakeBridge() {
  const messages = [];
  let listener;
  const responseWindow = { length: 0, postMessage() {} };
  const hostWindow = {
    location: { href: 'https://trilhas.eumaisempresa.com.br/' + FRONT_ID + '/' },
    addEventListener(type, fn) { if (type === 'message') listener = fn; },
    removeEventListener() {}
  };
  const document = {
    createElement() {
      const frame = { contentWindow: { length: 1, frames: [responseWindow] }, style: {}, parentNode: null, setAttribute() {} };
      responseWindow.postMessage = (message, origin) => messages.push({ message, origin });
      return frame;
    },
    body: { appendChild(frame) {
      frame.parentNode = this;
      queueMicrotask(() => listener({ origin: 'https://bridge.test', source: responseWindow, data: { channel: 'euplus-course-v1', type: 'ready' } }));
    } },
    documentElement: { appendChild() {} }
  };
  return {
    messages,
    hostWindow,
    document,
    respond(result, ok = true, error = 'Falha simulada') {
      const item = messages.shift();
      if (!item) throw new Error('Nenhuma chamada pendente.');
      listener({ origin: item.origin, source: responseWindow, data: { channel: 'euplus-course-v1', type: 'response', requestId: item.message.requestId, ok, result: ok ? result : undefined, error: ok ? undefined : error } });
    }
  };
}

function clientWithBridge() {
  const bridge = fakeBridge();
  const client = createClient({
    enabled: true,
    bridgeUrl: 'https://script.google.com/macros/s/test/exec',
    bridgeOrigin: 'https://bridge.test',
    frontId: FRONT_ID,
    window: bridge.hostWindow,
    document: bridge.document,
    consent: false
  });
  return { client, bridge };
}

function availabilityHelper(context) {
  const start = APP_SOURCE.indexOf('  function showFinalAvailabilityStatus(');
  const end = APP_SOURCE.indexOf('\n  function renderAssessment(', start);
  assert.ok(start >= 0 && end > start, 'helper DOM de disponibilidade deve existir');
  return vm.runInNewContext(`(${APP_SOURCE.slice(start, end)})`, context);
}

function domNode() {
  return {
    textContent: '',
    attributes: {},
    children: [],
    setAttribute(name, value) { this.attributes[name] = value; },
    appendChild(child) { this.children.push(child); }
  };
}

function runIndicator(resultOrError, mode = 'result') {
  const status = domNode();
  const heading = domNode();
  const client = {
    getFinalAvailabilityReadOnly() {
      if (mode === 'throw') throw resultOrError;
      if (mode === 'reject') return Promise.reject(resultOrError);
      return Promise.resolve(resultOrError);
    },
    startFinalAssessment() { throw new Error('startFinalAssessment não deve ser chamado'); },
    submitFinalAssessment() { throw new Error('submitFinalAssessment não deve ser chamado'); }
  };
  const helper = availabilityHelper({ window: { EUPlusFinalAvailabilityClient: client }, el: () => status });
  helper({ course_id: 'curso-01' }, heading);
  return { status, heading };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test('consulta read-only envia exatamente {frontId, courseId}, sem sessão nem opt-in', async () => {
  const { client, bridge } = clientWithBridge();
  assert.equal(client.isOptedIn(), false);
  const pending = client.getFinalAvailabilityReadOnly(' curso-01 ');
  await tick();
  assert.equal(bridge.messages.length, 1);
  assert.deepEqual(bridge.messages[0].message.payload, { frontId: FRONT_ID, courseId: 'curso-01' });
  assert.deepEqual(Object.keys(bridge.messages[0].message.payload).sort(), ['courseId', 'frontId']);
  bridge.respond({ available: true });
  assert.deepEqual(await pending, { available: true });
  assert.equal(client.isOptedIn(), false);
});

test('duas chamadas simultâneas deduplicam, a resposta limpa a chave e a terceira chama a ponte', async () => {
  const { client, bridge } = clientWithBridge();
  const first = client.getFinalAvailabilityReadOnly('curso-01');
  const second = client.getFinalAvailabilityReadOnly('curso-01');
  await tick();
  assert.equal(bridge.messages.length, 1);
  bridge.respond({ available: false });
  assert.deepEqual(await Promise.all([first, second]), [{ available: false }, { available: false }]);
  const third = client.getFinalAvailabilityReadOnly('curso-01');
  await tick();
  assert.equal(bridge.messages.length, 1);
  bridge.respond({ available: true });
  assert.deepEqual(await third, { available: true });
});

test('erro da ponte permite nova tentativa e courseId vazio é recusado antes da RPC', async () => {
  const { client, bridge } = clientWithBridge();
  const failed = client.getFinalAvailabilityReadOnly('curso-02');
  await tick();
  assert.equal(bridge.messages.length, 1);
  bridge.respond(undefined, false, 'indisponível');
  await assert.rejects(failed, /indisponível/);
  const retry = client.getFinalAvailabilityReadOnly('curso-02');
  await tick();
  assert.equal(bridge.messages.length, 1);
  bridge.respond({ available: true });
  assert.deepEqual(await retry, { available: true });
  await assert.rejects(client.getFinalAvailabilityReadOnly(''), /courseId obrigatório/);
  assert.equal(bridge.messages.length, 0);
});

test('indicador DOM só confirma true, nega apenas false e não confirma inválido/erro', async () => {
  const available = runIndicator({ available: true });
  await tick();
  assert.match(available.status.textContent, /confirmada/);
  const unavailable = runIndicator({ available: false });
  await tick();
  assert.match(unavailable.status.textContent, /não está disponível/);
  for (const invalid of [{ available: 1 }, { available: 'true' }, {}, null]) {
    const unknown = runIndicator(invalid);
    await tick();
    assert.match(unknown.status.textContent, /Não foi possível confirmar/);
  }
  const rejected = runIndicator(new Error('ponte caiu'), 'reject');
  await tick();
  assert.match(rejected.status.textContent, /Não foi possível confirmar/);
  const thrown = runIndicator(new Error('ponte caiu'), 'throw');
  assert.match(thrown.status.textContent, /Não foi possível confirmar/);
  assert.equal(available.heading.children.length, 1);
});

test('helper de disponibilidade não registra handlers nem chama start/submit', () => {
  const start = APP_SOURCE.indexOf('  function showFinalAvailabilityStatus(');
  const end = APP_SOURCE.indexOf('\n  function renderAssessment(', start);
  const helperSource = APP_SOURCE.slice(start, end);
  assert.doesNotMatch(helperSource, /addEventListener\(['"](?:start|submit)/i);
  assert.doesNotMatch(helperSource, /startFinalAssessment|submitFinalAssessment/);
});
