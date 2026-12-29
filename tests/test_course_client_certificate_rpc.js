const assert = require('node:assert/strict');
const test = require('node:test');
const { createClient } = require('../integrada/euplus-course-client.js');

const ATTEMPT = 'a'.repeat(64);
const LONG_TEXT = 'x'.repeat(160);
const BOOKS = Object.fromEntries(Array.from({ length: 7 }, (_, index) => [String(index + 1), `${index + 1} ${'resposta do Book canônico com conteúdo suficiente '.repeat(3)}`.trim()]));
const FINAL_FIELDS = {
  answerOptionIndexes: [1, 0, 2, 3, 1, 0, 2, 3, 1, 0],
  answers: [1, 0, 2, 3, 1, 0, 2, 3, 1, 0],
  text: LONG_TEXT,
  evidenceText: LONG_TEXT,
  justification: 'j'.repeat(80),
  rubricScores: [8, 7, 9],
  criteria: [true, false, true],
  rubricSelections: [1, 0, 1]
};

function fakeBridge({ deferStart = false } = {}) {
  const messages = [];
  const pendingStarts = [];
  let listener;
  const response = { length: 0, postMessage() {} };
  const hostWindow = {
    location: { href: 'https://trilhas.eumaisempresa.com.br/curso' },
    addEventListener(type, fn) { if (type === 'message') listener = fn; },
    removeEventListener() {}
  };
  const document = {
    createElement() {
      const frame = {
        contentWindow: { length: 1, frames: [response] },
        style: {},
        setAttribute() {},
        parentNode: null
      };
      response.postMessage = (message, origin) => {
        messages.push({ message, origin });
        if (deferStart && message.action === 'mfStartFinalAssessment') {
          pendingStarts.push({ message, origin });
          return;
        }
        queueMicrotask(() => listener({
          origin,
          source: response,
          data: { channel: 'euplus-course-v1', type: 'response', requestId: message.requestId, ok: true, result: message.action === 'mfStartFinalAssessment' ? { action: message.action, attemptToken: ATTEMPT, prompt: 'Enunciado', rubric: ['critério'] } : { action: message.action } }
        }));
      };
      return frame;
    },
    body: { appendChild(frame) {
      frame.parentNode = this;
      queueMicrotask(() => listener({ origin: 'https://bridge.test', source: response, data: { channel: 'euplus-course-v1', type: 'ready' } }));
    } },
    documentElement: { appendChild() {} }
  };
  return {
    messages, hostWindow, document,
    releasePendingStart(result = { attemptToken: ATTEMPT }) {
      const pending = pendingStarts.shift();
      if (!pending) throw new Error('Nenhuma resposta start pendente.');
      listener({ origin: pending.origin, source: response, data: { channel: 'euplus-course-v1', type: 'response', requestId: pending.message.requestId, ok: true, result } });
    }
  };
}

function clientWithBridge(bridgeOptions) {
  const bridge = fakeBridge(bridgeOptions);
  const client = createClient({
    enabled: true,
    bridgeUrl: 'https://script.google.com/macros/s/test/exec',
    bridgeOrigin: 'https://bridge.test',
    frontId: 'empreender',
    sessionToken: 'session-token',
    consent: false,
    window: bridge.hostWindow,
    document: bridge.document
  });
  return { client, bridge };
}

test('wrappers de certificação enviam payloads reais do backend sem consentimento de progresso', async () => {
  const { client, bridge } = clientWithBridge();
  await client.startModuleQuiz('curso-01', 2);
  await client.submitModuleQuiz('curso-01', ATTEMPT, 3);
  await client.saveCertificateEvidence('curso-01', BOOKS);
  await client.getCourseCertificationStatus('curso-01');
  await client.startFinalAssessment('curso-01');
  await client.submitFinalAssessment('curso-01', ATTEMPT, FINAL_FIELDS);

  assert.deepEqual(bridge.messages.map(({ message, origin }) => ({ origin, action: message.action, payload: message.payload })), [
    { origin: 'https://bridge.test', action: 'mfStartModuleQuiz', payload: { sessionToken: 'session-token', frontId: 'empreender', courseId: 'curso-01', moduleNumber: 2 } },
    { origin: 'https://bridge.test', action: 'mfSubmitModuleQuiz', payload: { sessionToken: 'session-token', frontId: 'empreender', courseId: 'curso-01', attemptToken: ATTEMPT, answerOptionIndex: 3 } },
    { origin: 'https://bridge.test', action: 'mfSaveCertificateEvidence', payload: { sessionToken: 'session-token', frontId: 'empreender', courseId: 'curso-01', books: BOOKS } },
    { origin: 'https://bridge.test', action: 'mfGetCourseCertificationStatus', payload: { sessionToken: 'session-token', frontId: 'empreender', courseId: 'curso-01' } },
    { origin: 'https://bridge.test', action: 'mfStartFinalAssessment', payload: { sessionToken: 'session-token', frontId: 'empreender', courseId: 'curso-01' } },
    { origin: 'https://bridge.test', action: 'mfSubmitFinalAssessment', payload: { sessionToken: 'session-token', frontId: 'empreender', courseId: 'curso-01', attemptToken: ATTEMPT, ...FINAL_FIELDS } }
  ]);
  assert.equal(client.isOptedIn(), false);
});

test('wrappers rejeitam opções malformadas antes do bridge', async () => {
  const { client, bridge } = clientWithBridge();
  await assert.rejects(client.startModuleQuiz('curso-01', 0), /moduleNumber inválido/);
  await assert.rejects(client.submitModuleQuiz('curso-01', 'token', 1), /attemptToken inválido/);
  await assert.rejects(client.submitModuleQuiz('curso-01', ATTEMPT, 1.5), /answerOptionIndex inválido/);
  await assert.rejects(client.saveCertificateEvidence('curso-01', [LONG_TEXT]), /objeto canônico/);
  await assert.rejects(client.saveCertificateEvidence('curso-01', { ...BOOKS, '8': LONG_TEXT }), /chaves canônicas/);
  await assert.rejects(client.saveCertificateEvidence('curso-01', { ...BOOKS, '3': 'curto' }), /pelo menos 80/);
  await assert.rejects(client.submitFinalAssessment('curso-01', ATTEMPT, { unknown: true }), /não permitido/);
  await assert.rejects(client.submitFinalAssessment('curso-01', ATTEMPT, { rubricScores: { x: 1 } }), /rubricScores inválido/);
  await assert.rejects(client.submitFinalAssessment('curso-01', ATTEMPT, { answers: { 0: 1 } }), /answers inválido/);
  assert.equal(bridge.messages.length, 0);
});

test('conta autenticada sem consentimento de progresso pode avaliar e salvar Books, mas nenhuma operação de sync ocorre', async () => {
  const { client, bridge } = clientWithBridge();
  assert.equal(client.isOptedIn(), false);
  await client.startFinalAssessment('curso-01');
  await client.saveCertificateEvidence('curso-01', BOOKS);
  await client.getCourseCertificationStatus('curso-01');
  assert.throws(() => client.getCourseProgress('curso-01'), /Opt-in explícito/);
  assert.throws(() => client.getLearningState(), /Opt-in explícito/);
  assert.equal(bridge.messages.some(({ message }) => ['mfSaveCourseProgress', 'mfGetCourseProgress', 'mfSetConsentPreferences', 'mfGetLearningState', 'mfSaveLearningState'].includes(message.action)), false);
});

test('wrappers exigem conta autenticada e não alteram consentimento de emissão', async () => {
  const bridge = fakeBridge();
  const client = createClient({ enabled: true, bridgeUrl: 'https://script.google.com/macros/s/test/exec', bridgeOrigin: 'https://bridge.test', frontId: 'empreender', consent: false, window: bridge.hostWindow, document: bridge.document });
  assert.throws(() => client.startFinalAssessment('curso-01'), /Sessão autenticada/);
  await assert.rejects(client.issueCourseCertificate('curso-01', 'Nome Completo', false), /Consentimento explícito/);
  await assert.rejects(client.issueCourseCertificate('curso-01', 'Nome Completo', true), /Sessão autenticada/);
  assert.equal(bridge.messages.length, 0);
});

test('emissão usa sessão existente sem criar ou renovar consentimento implicitamente', async () => {
  const { client, bridge } = clientWithBridge();
  await client.issueCourseCertificate('curso-01', 'Nome Completo', true);
  assert.deepEqual(bridge.messages.map(({ message }) => ({ action: message.action, payload: message.payload })), [
    { action: 'mfIssueCourseCertificate', payload: { sessionToken: 'session-token', frontId: 'empreender', courseId: 'curso-01', printedName: 'Nome Completo' } }
  ]);
  assert.equal(client.isOptedIn(), false);
});

test('resposta tardia de start não vincula tentativa a uma sessão diferente', async () => {
  const { client, bridge } = clientWithBridge({ deferStart: true });
  const startPromise = client.startFinalAssessment('curso-01');
  await new Promise((resolve) => setImmediate(resolve));
  bridge.releasePendingStart({ attemptToken: ATTEMPT });
  client.setSessionToken('different-session', { registered: true, emailVerified: true });
  await assert.rejects(startPromise, /sessão mudou durante o início/i);
  await assert.rejects(client.submitFinalAssessment('curso-01', ATTEMPT, FINAL_FIELDS), /Tentativa inválida para a sessão atual/);
  assert.equal(bridge.messages.some(({ message }) => message.action === 'mfSubmitFinalAssessment'), false);
});
