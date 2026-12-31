const assert = require('node:assert/strict');
const test = require('node:test');
const { createClient } = require('../integrada/euplus-course-client.js');

function makeBridge() {
  let listener;
  const messages = [];
  const response = {
    length: 0,
    postMessage(message, origin) {
      messages.push({ message, origin });
      queueMicrotask(() => listener({ origin, source: response, data: {
        channel: 'euplus-course-v1', type: 'response', requestId: message.requestId, ok: true,
        result: { saved: true }
      } }));
    }
  };
  const hostWindow = {
    location: { href: 'https://trilhas.eumaisempresa.com.br/curso' },
    addEventListener(type, callback) { if (type === 'message') listener = callback; },
    removeEventListener() {}
  };
  const document = {
    createElement() {
      return { contentWindow: { length: 1, frames: [response] }, style: {}, setAttribute() {}, parentNode: null };
    },
    body: { appendChild(frame) {
      frame.parentNode = this;
      queueMicrotask(() => listener({ origin: 'https://bridge.test', source: response, data: { channel: 'euplus-course-v1', type: 'ready' } }));
    } },
    documentElement: { appendChild() {} }
  };
  return { hostWindow, document, messages };
}

test('saveCourseProgress envia somente campos aceitos e mantém avaliação local intacta', async () => {
  const bridge = makeBridge();
  const client = createClient({
    enabled: true,
    bridgeUrl: 'https://bridge.test/bridge',
    bridgeOrigin: 'https://bridge.test',
    frontId: 'empreender',
    sessionToken: 'synthetic-session',
    window: bridge.hostWindow,
    document: bridge.document
  });
  client.setSessionToken('synthetic-session', { saveProgressConsent: true });
  assert.equal(client.setOptIn(true), true);

  const localProgress = {
    modulos: { '1': { concluido: true } },
    books: { '1': { concluido: true } },
    avaliacoes: { 'mini-prova': { concluida: true, score: 99, answer: 'estado local' } },
    booksText: 'Texto oficial de Books com conteúdo suficiente para atender ao limite mínimo exigido pelo contrato.',
    evidences: 'Evidências oficiais com conteúdo suficiente para atender ao limite mínimo exigido pelo contrato.',
    gestorProfileComplete: true
  };
  const before = structuredClone(localProgress);

  await client.saveCourseProgress('curso-01', localProgress);

  const request = bridge.messages.find(({ message }) => message.type === 'request');
  assert.ok(request, 'uma mensagem RPC deve ser emitida');
  assert.equal(request.message.action, 'mfSaveCourseProgress');
  assert.deepEqual(Object.keys(request.message.payload).sort(), ['courseId', 'frontId', 'progress', 'sessionToken'].sort());
  assert.deepEqual(request.message.payload.progress, {
    modulos: { '1': { concluido: true } },
    books: { '1': { concluido: true } },
    booksText: localProgress.booksText,
    evidences: localProgress.evidences,
    gestorProfileComplete: true
  });
  assert.equal(Object.prototype.hasOwnProperty.call(request.message.payload.progress, 'avaliacoes'), false);
  assert.deepEqual(localProgress, before);
});
