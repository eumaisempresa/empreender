const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { createClient } = require('../integrada/euplus-course-client.js');

const source = fs.readFileSync(path.join(__dirname, '..', 'integrada', 'euplus-course-client.js'), 'utf8');
const front = 'empreender';
const course = 'curso-01';
const session = 'authenticated-session-token';
const attempt = 'a'.repeat(64);

function bridgeHarness() {
  const messages = [];
  let listener;
  const responseWindow = { length: 0, postMessage() {} };
  const hostWindow = {
    location: { href: 'https://trilhas.eumaisempresa.com.br/empreender/' },
    addEventListener(type, fn) { if (type === 'message') listener = fn; },
    removeEventListener() {},
  };
  const document = {
    createElement() {
      const frame = { contentWindow: { length: 1, frames: [responseWindow] }, style: {}, parentNode: null, setAttribute() {} };
      responseWindow.postMessage = (message, origin) => messages.push({ message, origin });
      return frame;
    },
    body: { appendChild(frame) { frame.parentNode = this; queueMicrotask(() => listener({ origin: 'https://bridge.test', source: responseWindow, data: { channel: 'euplus-course-v1', type: 'ready' } })); } },
    documentElement: { appendChild() {} },
  };
  return {
    messages,
    hostWindow,
    document,
    respond(result, ok = true) {
      const item = messages.shift();
      assert.ok(item, 'havia uma chamada pendente');
      listener({ origin: item.origin, source: responseWindow, data: { channel: 'euplus-course-v1', type: 'response', requestId: item.message.requestId, ok, result, error: ok ? undefined : { message: 'falha' } } });
    },
  };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

function makeClient() {
  const bridge = bridgeHarness();
  const client = createClient({ enabled: true, bridgeUrl: 'https://script.google.com/macros/s/test/exec', bridgeOrigin: 'https://bridge.test', frontId: front, sessionToken: session, window: bridge.hostWindow, document: bridge.document });
  return { client, bridge };
}

test('cliente e allowlist expõem somente as RPCs oficiais da prova', () => {
  assert.match(source, /mfGetFinalAssessment/);
  assert.match(source, /mfStartFinalAssessment/);
  assert.match(source, /mfSubmitFinalAssessment/);
  assert.match(source, /authenticatedCoursePayload\(courseId\)/);
  assert.doesNotMatch(source, /mfCreateFinalAssessment|mfGradeFinalAssessment|mfApproveCertificate/);
});

test('get/start/submit usam payloads canônicos e não fazem chamada automática extra', async () => {
  const { client, bridge } = makeClient();
  const content = client.getFinalAssessment(course);
  await tick();
  assert.deepEqual(bridge.messages[0].message.payload, { sessionToken: session, frontId: front, courseId: course });
  bridge.respond({ available: true, mode: 'legacy_written' });
  assert.deepEqual(await content, { available: true, mode: 'legacy_written' });

  const started = client.startFinalAssessment(course);
  await tick();
  assert.deepEqual(bridge.messages[0].message.payload, { sessionToken: session, frontId: front, courseId: course });
  bridge.respond({ started: true, attemptToken: attempt, expiresAt: '2026-12-31T17:00:00.000Z', mode: 'legacy_written' });
  assert.equal((await started).started, true);

  const submitted = client.submitFinalAssessment(course, attempt, { text: 'x'.repeat(150), justification: 'y'.repeat(80), rubricScores: [7, 8, 9] });
  await tick();
  assert.deepEqual(bridge.messages[0].message.payload, {
    sessionToken: session, frontId: front, courseId: course, attemptToken: attempt,
    text: 'x'.repeat(150), justification: 'y'.repeat(80), rubricScores: [7, 8, 9],
  });
  bridge.respond({ submitted: true, score: 80, passed: true });
  assert.deepEqual(await submitted, { submitted: true, score: 80, passed: true });
  assert.equal(bridge.messages.length, 0);
});

test('tentativa fica vinculada à sessão e resposta sem submitted não é convertida pelo cliente', async () => {
  const { client, bridge } = makeClient();
  const started = client.startFinalAssessment(course);
  await tick();
  bridge.respond({ started: true, attemptToken: attempt });
  await started;
  client.setSessionToken('other-session', { saveProgressConsent: false });
  await assert.rejects(client.submitFinalAssessment(course, attempt, { text: 'x'.repeat(150), justification: 'y'.repeat(80), rubricSelections: [true, true, true] }), /Tentativa inválida para a sessão atual/);
});
