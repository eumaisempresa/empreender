const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const FRONT_ID = 'empreender';
const longText = (size) => 'x'.repeat(size);

function fixtureManifest() {
  return [{
    course_id: 'curso-01', title: 'Curso de teste', summary: 'Resumo.', objective: 'Objetivo.',
    module_files: Array.from({ length: 7 }, (_, index) => `curso-01-modulo-${index + 1}.json`),
    final_assessment: { title: 'Mini-prova', challenge: 'Desafio prático.', rubric: ['Critério um', 'Critério dois'] },
  }].concat(Array.from({ length: 9 }, (_, index) => ({
    course_id: `curso-${String(index + 2).padStart(2, '0')}`, title: `Curso ${index + 2}`, summary: 'Resumo.', objective: 'Objetivo.',
    module_files: Array.from({ length: 7 }, (_, module) => `curso-${String(index + 2).padStart(2, '0')}-modulo-${module + 1}.json`),
    final_assessment: { title: 'Mini-prova', challenge: 'Desafio.', rubric: ['Critério'] },
  })));
}

function moduleFixture(url) {
  const number = Number(url.match(/modulo-(\d+)\.json$/)[1]);
  return { number, title: `Módulo ${number}`, outcome: 'Resultado.', lesson: 'Microaula.', activity: 'Atividade.', book_prompt: 'Pergunta.', quiz: { question: 'Pergunta?', options: ['A', 'B'], answer_index: 0, explanation: 'Feedback.' } };
}

function loadUi({ client = null } = {}) {
  const manifest = fixtureManifest();
  const dom = new JSDOM('<!doctype html><title>EU+</title><main id="app"></main><p id="save-status"></p><button id="export-backup"></button><button id="clear-data"></button>', {
    url: 'http://localhost/empreender/', runScripts: 'outside-only',
  });
  const { window } = dom;
  window.confirm = () => true;
  window.scrollTo = () => {};
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.fetch = (url) => {
    if (url === './data/cursos.json') return Promise.resolve({ ok: true, json: () => Promise.resolve(manifest) });
    return Promise.resolve({ ok: true, json: () => Promise.resolve(moduleFixture(url)) });
  };
  window.EUPlusMF_CERTIFICATE_ENABLED = true;
  window.EUPlusFinalAvailabilityClient = { getFinalAvailabilityReadOnly: () => Promise.resolve({ available: true }) };
  if (client) window.EUPlusCertificateClient = client;
  window.eval(fs.readFileSync(path.join(ROOT, 'progress.js'), 'utf8'));
  window.eval(fs.readFileSync(path.join(ROOT, 'integrada', 'euplus-course-progress.js'), 'utf8'));
  window.eval(fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8'));
  return dom;
}

const tick = () => new Promise((resolve) => setImmediate(resolve));
async function certificatePanel(dom) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const panel = Array.from(dom.window.document.querySelectorAll('.panel')).find((item) => item.textContent.includes('Status remoto'));
    if (panel) return panel;
    await tick();
  }
  assert.fail('painel de certificado não foi montado após a renderização assíncrona');
}
async function openAssessment(dom) {
  const { window } = dom;
  window.location.hash = '#prova/curso-01';
  await tick(); await tick();
  assert.match(window.document.querySelector('.local-assessment-card').textContent, /Autoavaliação aberta/i);
}
function switchAccount(window, identity) {
  window.dispatchEvent(new window.CustomEvent('euplus:access-mode-changed', { detail: { mode: 'account', frontId: FRONT_ID, identityKey: identity } }));
}

 test('uso livre com ponte desligada monta formulário local e não exige login', async () => {
  const dom = loadUi();
  await openAssessment(dom);
  const { window } = dom;
  const local = window.document.querySelector('.local-assessment-card');
  assert.ok(local.querySelector('textarea[id^="local-assessment-"]'));
  assert.equal(local.querySelector('button').disabled, true);
  assert.equal(window.EUPlusCertificateClient, undefined);
  dom.window.close();
});

test('mini-prova local vazia permanece bloqueada e não usa campos da tentativa oficial', async () => {
  const dom = loadUi();
  await openAssessment(dom);
  const { window } = dom;
  const local = window.document.querySelector('.local-assessment-card');
  const button = local.querySelector('button');
  assert.equal(local.querySelector('textarea[id^="official-assessment-"]'), null);
  assert.equal(local.querySelector('textarea[id^="official-justification-"]'), null);
  assert.equal(button.disabled, true);
  button.click();
  assert.match(local.textContent, /pelo menos 150 caracteres/i);
  assert.equal(JSON.stringify(window.EUPlusFrontStagingBridge.getLearningState().assessments), JSON.stringify({ 'curso-01': {} }));
  dom.window.close();
});

test('mini-prova local exige entrega, justificativa e todos os critérios, mantendo edição em memória', async () => {
  const dom = loadUi();
  await openAssessment(dom);
  const { window } = dom;
  const local = window.document.querySelector('.local-assessment-card');
  const answer = local.querySelector('textarea[id^="local-assessment-"]');
  const justification = local.querySelector('textarea[id^="local-justification-"]');
  const button = local.querySelector('button');
  answer.value = longText(150); answer.dispatchEvent(new window.Event('input', { bubbles: true }));
  justification.value = longText(80); justification.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(button.disabled, true);
  local.querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = true; input.dispatchEvent(new window.Event('change', { bubbles: true })); });
  assert.equal(button.disabled, false);
  button.click();
  assert.match(local.textContent, /Autoavaliação aberta concluída/);
  assert.match(local.textContent, /não é aprovação oficial/);
  assert.equal(local.querySelector('.contribution-panel'), null, 'contribuição não aparece na conclusão local');
  assert.equal(local.querySelector('[data-eligible]'), null, 'conclusão local não cria elegibilidade');
  const saved = window.EUPlusFrontStagingBridge.getLearningState().assessments['curso-01'];
  assert.equal(saved.completed, true);
  assert.equal(saved.text, longText(150));
  assert.equal(saved.justification, longText(80));
  dom.window.close();
});

test('fluxo oficial permanece separado e convite só aparece com passed===true', async () => {
  const calls = [];
  const client = {
    hasSession: () => true,
    startFinalAssessment: () => Promise.resolve({ attemptToken: 'official-token', prompt: 'Enunciado oficial', rubric: ['Critério oficial'] }),
    submitFinalAssessment: (course, token, fields) => { calls.push({ course, token, fields }); return Promise.resolve({ passed: false, message: 'Reprovado pelo servidor.' }); },
  };
  const dom = loadUi({ client });
  await openAssessment(dom);
  const { window } = dom;
  const official = window.document.querySelector('.official-assessment-card');
  official.querySelector('button').click();
  await tick(); await tick();
  assert.match(official.textContent, /Enunciado oficial/);
  const officialAnswer = official.querySelector('textarea[id^="official-assessment-"]');
  const officialJustification = official.querySelector('textarea[id^="official-justification-"]');
  officialAnswer.value = longText(150); officialAnswer.dispatchEvent(new window.Event('input', { bubbles: true }));
  officialJustification.value = longText(80); officialJustification.dispatchEvent(new window.Event('input', { bubbles: true }));
  official.querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = true; input.dispatchEvent(new window.Event('change', { bubbles: true })); });
  official.querySelector('.official-assessment-content button.button-primary').click();
  await tick();
  assert.equal(calls.length, 1);
  assert.equal(official.querySelector('.assessment-contribution-invitation'), null);
  assert.equal(window.document.querySelector('.local-assessment-card .assessment-contribution-invitation'), null);
  dom.window.close();
});

test('consentimento de emissão tardio de A não autoriza emissão pela identidade B', async () => {
  let releaseConsent;
  const calls = [];
  const client = {
    hasSession: () => true,
    setCertificateConsent: () => { calls.push('consent-A'); return new Promise((resolve) => { releaseConsent = resolve; }); },
    getCourseCertificationStatus: () => { calls.push('status'); return Promise.resolve({ eligible: true }); },
    issueCourseCertificate: () => { calls.push('issue'); return Promise.resolve({ issued: true }); },
  };
  const dom = loadUi({ client });
  const { window } = dom;
  await tick(); await tick();
  window.location.hash = '#certificado/curso-01'; await tick(); await tick();
  switchAccount(window, 'A');
  const panel = await certificatePanel(dom);
  panel.querySelector('input[type="checkbox"]').checked = true;
  Array.from(panel.querySelectorAll('button')).find((button) => button.textContent.includes('Registrar consentimento de emissão')).click();
  await tick();
  assert.equal(typeof releaseConsent, 'function');
  switchAccount(window, 'B');
  releaseConsent({ saved: true });
  await tick(); await tick();
  const currentPanel = await certificatePanel(dom);
  currentPanel.querySelector('input.text-input').value = 'Ana Pessoa';
  Array.from(currentPanel.querySelectorAll('button')).find((button) => button.textContent.includes('Emitir certificado')).click();
  await tick();
  assert.deepEqual(calls, ['consent-A']);
  assert.equal(currentPanel.querySelector('input[type="checkbox"]').checked, false);
  assert.equal(window.document.querySelector('code.private-credential-value'), null, 'nenhuma credencial de A foi atribuída a B');
  dom.window.close();
});

test('emissão não chama issue após status de A resolver quando sessão já mudou para B', async () => {
  let releaseStatus;
  const calls = [];
  const client = {
    hasSession: () => true,
    setCertificateConsent: () => Promise.resolve({ saved: true, certificateConsent: true }),
    getCourseCertificationStatus: () => { calls.push('status'); return new Promise((resolve) => { releaseStatus = resolve; }); },
    issueCourseCertificate: () => { calls.push('issue'); return Promise.resolve({ issued: true }); },
  };
  const dom = loadUi({ client });
  const { window } = dom;
  await tick(); await tick(); window.location.hash = '#certificado/curso-01'; await tick(); await tick(); switchAccount(window, 'A');
  const panel = await certificatePanel(dom);
  panel.querySelector('input[type="checkbox"]').checked = true; Array.from(panel.querySelectorAll('button')).find((button) => button.textContent.includes('Registrar consentimento de emissão')).click(); await tick();
  window.EUPlusFrontStagingBridge.replaceLearningState({ modules: {}, books: { 'curso-01': Object.fromEntries(Array.from({ length: 7 }, (_, i) => [String(i + 1), longText(80)])) }, assessments: {}, certificates: {}, profile: {}, journey: {} });
  const printedName = panel.querySelector('input.text-input');
  printedName.value = 'Ana Pessoa';
  printedName.dispatchEvent(new window.Event('input', { bubbles: true }));
  panel.querySelector('button.button-primary').click(); await tick();
  switchAccount(window, 'B'); releaseStatus({ eligible: true }); await tick(); await tick();
  assert.deepEqual(calls, ['status']);
  dom.window.close();
});
