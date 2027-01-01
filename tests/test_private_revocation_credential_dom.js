const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { createClient } = require('../integrada/euplus-course-client.js');

const ROOT = path.join(__dirname, '..');
const TOKEN = 'a'.repeat(64);
const manifest = Array.from({ length: 10 }, (_, courseIndex) => {
  const courseId = `curso-${String(courseIndex + 1).padStart(2, '0')}`;
  return {
    course_id: courseId,
    title: `Curso ${courseIndex + 1}`,
    summary: 'Resumo.', objective: 'Objetivo.',
    module_files: Array.from({ length: 7 }, (_, moduleIndex) => `${courseId}-modulo-${moduleIndex + 1}.json`),
    final_assessment: { title: 'Mini-prova', challenge: 'Desafio.', rubric: ['critério'] }
  };
});

function moduleData(url) {
  const number = Number(url.match(/modulo-(\d+)\.json$/)[1]);
  return { number, title: `Módulo ${number}`, outcome: 'Resultado.', lesson: 'Microaula.', activity: 'Atividade.', book_prompt: 'Pergunta.', quiz: { question: 'Pergunta?', options: ['A', 'B'], answer_index: 0, explanation: 'Feedback.' } };
}

async function load() {
  const dom = new JSDOM('<!doctype html><main id="app"></main><p id="save-status"></p><button id="export-backup"></button><button id="clear-data"></button>', { url: 'https://trilhas.example/empreender/', runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  window.scrollTo = () => {};
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.fetch = (url) => url === './data/cursos.json' ? Promise.resolve({ ok: true, json: () => Promise.resolve(manifest) }) : Promise.resolve({ ok: true, json: () => Promise.resolve(moduleData(url)) });
  window.EUPlusMF_CERTIFICATE_ENABLED = true;
  window.EUPlusCertificateClient = { hasSession: () => true };
  window.eval(fs.readFileSync(path.join(ROOT, 'progress.js'), 'utf8'));
  window.eval(fs.readFileSync(path.join(ROOT, 'integrada', 'euplus-course-progress.js'), 'utf8'));
  window.eval(fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8'));
  window.location.hash = '#certificado/curso-01';
  await new Promise((resolve) => setTimeout(resolve, 10));
  await new Promise((resolve) => setTimeout(resolve, 10));
  return dom;
}

test('credenciais de emissões distintas são exibidas, não entram no estado e podem ser usadas depois', async () => {
  const dom = await load();
  const { window } = dom;
  try {
    window.dispatchEvent(new window.CustomEvent('euplus:access-mode-changed', { detail: { mode: 'account', frontId: 'empreender', identityKey: 'account-A' } }));
    const reissuedToken = 'b'.repeat(64);
    const generation = window.EUPlusFrontStagingBridge.getAccountSessionGeneration();
    assert.equal(window.EUPlusCertificateDelivery.receiveIssueResult({ issued: true, verificationCode: 'EU-TEST-A', printedName: 'Ana Silva', issuedAt: '2026-12-24T12:00:00.000Z', displayRevocationToken: TOKEN }, 'curso-01', 'account-A', generation), true);
    const body = window.document.body.textContent;
    assert.match(body, new RegExp(TOKEN));
    assert.equal(window.location.search, '');
    assert.equal(JSON.stringify(window.EUPlusFrontStagingBridge.getLearningState()).includes(TOKEN), false);
    assert.equal(window.EUPlusCertificateDelivery.receiveIssueResult({ issued: true, verificationCode: 'EU-TEST-B', printedName: 'Ana Silva', issuedAt: '2026-12-24T12:00:00.000Z', displayRevocationToken: reissuedToken }, 'curso-01', 'account-A', generation), true, 'reemissão distinta revela sua própria credencial');
    assert.match(window.document.body.textContent, new RegExp(reissuedToken));
    assert.equal(window.EUPlusCertificateDelivery.receiveIssueResult({ issued: true, verificationCode: 'EU-TEST-B', printedName: 'Ana Silva', issuedAt: '2026-12-24T12:00:00.000Z', displayRevocationToken: reissuedToken }, 'curso-01'), false, 'a mesma credencial não é duplicada');
    assert.equal(window.document.body.textContent.match(new RegExp(reissuedToken, 'g')).length, 1);
    assert.doesNotMatch(window.document.body.textContent, /nesta cópia/);

    let received = '';
    window.EUPlusCertificateRevocationClient = { revokeCertificateDisplayByToken: (value) => { received = value; return Promise.resolve({ revoked: true }); } };
    const input = window.document.getElementById('revocation-credential-input');
    input.value = reissuedToken;
    const buttons = Array.from(window.document.querySelectorAll('button'));
    buttons.find((button) => button.textContent === 'Revogar exibição pública').click();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(received, reissuedToken);
    assert.match(window.document.body.textContent, /Exibição pública revogada/);
    window.EUPlusFrontStagingBridge.clearLearningState();
    assert.doesNotMatch(window.document.body.textContent, new RegExp(TOKEN));
    assert.doesNotMatch(window.document.body.textContent, new RegExp(reissuedToken));
  } finally { dom.window.close(); }
});

test('retorno sem credencial válida não altera a UI', async () => {
  const dom = await load();
  try {
    assert.equal(dom.window.EUPlusCertificateDelivery.receiveIssueResult({ serial: 'EU-NAO-E-SEGREDO' }), false);
    assert.doesNotMatch(dom.window.document.body.textContent, /EU-NAO-E-SEGREDO/);
  } finally { dom.window.close(); }
});

test('troca A→B descarta emissão tardia e entrega sem identidade', async () => {
  const dom = await load();
  const { window } = dom;
  function mode(mode, identityKey) {
    window.dispatchEvent(new window.CustomEvent('euplus:access-mode-changed', {
      detail: { mode, frontId: 'empreender', identityKey: identityKey || '' }
    }));
  }
  try {
    const accountAToken = 'c'.repeat(64);
    mode('account', 'account-A');
    mode('temporary');
    assert.equal(window.EUPlusCertificateDelivery.receiveIssueResult({ issued: true, verificationCode: 'EU-A', printedName: 'Ana Silva', issuedAt: '2026-12-24T12:00:00.000Z', displayRevocationToken: accountAToken }, 'curso-01', 'account-A', window.EUPlusFrontStagingBridge.getAccountSessionGeneration()), false);
    assert.doesNotMatch(window.document.body.textContent, new RegExp(accountAToken));
    mode('account', 'account-B');
    assert.equal(window.EUPlusCertificateDelivery.receiveIssueResult({ issued: true, verificationCode: 'EU-A-LATE', printedName: 'Ana Silva', issuedAt: '2026-12-24T12:00:00.000Z', displayRevocationToken: accountAToken }, 'curso-01', 'account-A', 1), false);
    assert.equal(window.EUPlusCertificateDelivery.receiveIssueResult({ issued: true, verificationCode: 'EU-A-UNKNOWN', printedName: 'Ana Silva', issuedAt: '2026-12-24T12:00:00.000Z', displayRevocationToken: accountAToken }, 'curso-01'), false);
    assert.doesNotMatch(window.document.body.textContent, new RegExp(accountAToken));
    mode('temporary');
    mode('account', 'account-A');
    assert.doesNotMatch(window.document.body.textContent, new RegExp(accountAToken));
    assert.doesNotMatch(window.document.body.textContent, /EU-A/,
      'resposta sem printedName/data válidos não pode virar certificado imprimível nem expor código como documento');
  } finally { dom.window.close(); }
});

test('cliente real mantém revogação sem sessão, mas falha fechado quando a ponte está desabilitada', async () => {
  const client = createClient({ frontId: 'empreender', enabled: false, consent: false });
  assert.equal(client.getSessionToken(), '');
  assert.equal(typeof client.revokeCertificateDisplayByToken, 'function');
  await assert.rejects(() => client.revokeCertificateDisplayByToken(TOKEN), /Sincronização desabilitada/);
  assert.equal(client.getSessionToken(), '');
});
