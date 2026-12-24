const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const manifest = Array.from({ length: 10 }, (_, courseIndex) => ({
  course_id: 'curso-01', title: 'Curso teste', summary: 'Resumo', objective: 'Objetivo',
  module_files: Array.from({ length: 7 }, (_, i) => `m${i + 1}.json`),
  final_assessment: { title: 'Mini-prova', challenge: 'Desafio', deliverable: 'Entrega', rubric: ['critério local'] }
})).map((course, index) => ({ ...course, course_id: `curso-${String(index + 1).padStart(2, '0')}` }));
function moduleData(number) {
  return { number, title: `Módulo ${number}`, outcome: 'Resultado', lesson: 'Aula', activity: 'Atividade', book_prompt: 'Registro', quiz: { question: 'Local?', options: ['A', 'B'], answer_index: 0, explanation: 'local' } };
}
function load(client) {
  const dom = new JSDOM('<main id="app" tabindex="-1"></main><p id="save-status"></p><button id="export-backup"></button><button id="clear-data"></button>', { url: 'https://example.test/empreender/', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.scrollTo = () => {};
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  dom.window.fetch = (url) => url === './data/cursos.json'
    ? Promise.resolve({ ok: true, json: () => Promise.resolve(manifest) })
    : Promise.resolve({ ok: true, json: () => Promise.resolve(moduleData(Number(url.match(/m(\d+)\.json/)[1]))) });
  if (client) dom.window.EUPlusCertificateClient = client;
  dom.window.eval(fs.readFileSync(path.join(ROOT, 'progress.js'), 'utf8'));
  dom.window.eval(fs.readFileSync(path.join(ROOT, 'integrada', 'euplus-course-progress.js'), 'utf8'));
  dom.window.eval(fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8'));
  return dom;
}
async function open(dom, hash) { dom.window.location.hash = hash; for (let i = 0; i < 4; i += 1) await tick(); }
function sevenBooks(dom) {
  const state = dom.window.EUPlusFrontStagingBridge.getLearningState();
  state.books['curso-01'] = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [String(i + 1), 'x'.repeat(80)]));
  dom.window.EUPlusFrontStagingBridge.replaceLearningState(state);
}

async function submitAssessment(dom) {
  const text = dom.window.document.querySelector('#official-assessment-curso-01');
  const justification = dom.window.document.querySelector('#official-justification-curso-01');
  text.value = 'x'.repeat(160); justification.value = 'y'.repeat(90);
  dom.window.document.querySelector('.official-assessment-content button.button-primary').click();
  await tick();
}

 test('sessão presente renderiza opções reais e preserva índice no quiz transitório sem progresso local', async () => {
  const calls = []; const client = { hasSession: () => true, startModuleQuiz: async () => ({ attemptToken: 'attempt', questions: [{ question: 'Servidor?', options: [{ id: 'a', text: 'um' }, { id: 'b', text: 'dois' }] }] }), submitModuleQuiz: async (...args) => { calls.push(args); return { passed: false, feedback: [{ correct: false, explanation: '<explicação segura>' }] }; } };
  const dom = load(client); await open(dom, '#curso/curso-01/modulo/1');
  const before = dom.window.EUPlusFrontStagingBridge.getLearningState();
  dom.window.document.querySelector('.official-quiz-panel button').click(); await tick();
  const options = [...dom.window.document.querySelectorAll('.official-quiz-panel .quiz-option span')].map((node) => node.textContent);
  assert.deepEqual(options.sort(), ['dois', 'um']);
  const selected = [...dom.window.document.querySelectorAll('.official-quiz-panel input')].find((input) => input.value === '1'); selected.click();
  dom.window.document.querySelector('.official-quiz-panel button.button-primary').click(); await tick();
  assert.equal(calls[0][0], 'curso-01');
  assert.equal(calls[0][1], 'attempt');
  assert.equal(calls[0][2], 1);
  const feedback = dom.window.document.querySelector('.official-quiz-feedback');
  assert.match(feedback.textContent, /Questão 1: incorreta/);
  assert.match(feedback.textContent, /<explicação segura>/);
  assert.equal(feedback.querySelectorAll('script').length, 0);
  assert.deepEqual(dom.window.EUPlusFrontStagingBridge.getLearningState(), before);
  dom.window.close();
});

test('mini-prova envia somente o contrato oficial', async () => {
  let payload; const client = {
    hasSession: () => true,
    startFinalAssessment: async () => ({ attemptToken: 'assessment-attempt', prompt: 'Enunciado', rubric: ['critério'] }),
    submitFinalAssessment: async (...args) => { payload = args; return { received: true }; }
  };
  const dom = load(client); await open(dom, '#prova/curso-01');
  dom.window.document.querySelector('button.button-primary').click(); await tick();
  const text = dom.window.document.querySelector('#official-assessment-curso-01');
  const justification = dom.window.document.querySelector('#official-justification-curso-01');
  text.value = 'x'.repeat(160); justification.value = 'y'.repeat(90);
  dom.window.document.querySelector('.official-assessment-content button.button-primary').click(); await tick();
  assert.equal(payload[0], 'curso-01'); assert.equal(payload[1], 'assessment-attempt');
  assert.deepEqual(Object.keys(payload[2]).sort(), ['justification', 'rubricScores', 'text']);
  assert.equal(payload[2].text, 'x'.repeat(160)); assert.equal(payload[2].justification, 'y'.repeat(90));
  assert.deepEqual(Array.from(payload[2].rubricScores), [false]);
  dom.window.close();
});

test('sem consentimento não envia Books; após consentimento envia Books antes do status e nega emissão se inelegível', async () => {
  const calls = []; const client = {
    hasSession: () => true,
    getCourseCertificationStatus: async () => { calls.push('status'); return { eligible: false, message: 'Ainda não elegível' }; },
    setCertificateConsent: async (value) => { calls.push(['issue-consent', value]); return {}; },
    setCertificateDisplayConsent: async (value) => { calls.push(['display-consent', value]); return {}; },
    saveCertificateEvidence: async (...args) => { calls.push(['books', ...args]); return {}; },
    issueCourseCertificate: async (...args) => { calls.push(['issue', ...args]); return { issued: true, code: 'REAL-1' }; }
  };
  const dom = load(client);
  dom.window.dispatchEvent(new dom.window.CustomEvent('euplus:access-mode-changed', { detail: { mode: 'account', frontId: 'empreender', identityKey: 'account-test' } }));
  await open(dom, '#certificado/curso-01');
  let page = dom.window.document;
  const issue = () => [...page.querySelectorAll('button')].find((button) => button.textContent.includes('Emitir certificado'));
  issue().click(); await tick(); assert.deepEqual(calls, []);
  page.querySelector('input[type="checkbox"]').checked = true;
  [...page.querySelectorAll('button')].find((button) => button.textContent.includes('Registrar consentimento de emissão')).click(); await tick();
  page.querySelector('input.text-input').value = 'Ana Silva'; sevenBooks(dom);
  await open(dom, '#certificado/curso-01'); page = dom.window.document;
  page.querySelector('input[type="checkbox"]').checked = true;
  [...page.querySelectorAll('button')].find((button) => button.textContent.includes('Registrar consentimento de emissão')).click(); await tick();
  page.querySelector('input.text-input').value = 'Ana Silva'; issue().click(); await tick();
  assert.deepEqual(calls.map((call) => Array.isArray(call) ? call[0] : call), ['issue-consent', 'issue-consent', 'books', 'status']);
  const savedBooks = calls.find((call) => Array.isArray(call) && call[0] === 'books')[2];
  assert.equal(Array.isArray(savedBooks), false);
  assert.deepEqual(Object.keys(savedBooks).sort(), ['1', '2', '3', '4', '5', '6', '7']);
  assert.equal(calls.some((call) => Array.isArray(call) && call[0] === 'issue'), false);
  assert.equal(calls.some((call) => Array.isArray(call) && call[0] === 'display-consent'), false);
  dom.window.close();
});

test('cliente ausente não fabrica certificado', async () => {
  const dom = load(null); await open(dom, '#certificado/curso-01');
  const buttons = [...dom.window.document.querySelectorAll('button')];
  assert.equal(buttons.some((button) => /Consultar elegibilidade|Emitir certificado/i.test(button.textContent)), false);
  assert.match(dom.window.document.body.textContent, /solicitação e a emissão de certificados ainda não estão disponíveis/i);
  assert.doesNotMatch(dom.window.document.body.textContent, /REAL-|Código:/);
  dom.window.close();
});

test('emissão completa renderiza o certificado obrigatório', async () => {
  const client = {
    hasSession: () => true,
    setCertificateConsent: async () => ({ saved: true }),
    saveCertificateEvidence: async () => ({ saved: true }),
    getCourseCertificationStatus: async () => ({ eligible: true }),
    issueCourseCertificate: async () => ({ issued: true, printedName: 'Ana Silva', issuedAt: '2026-12-24T12:00:00.000Z', code: 'REAL-COMPLETE' }),
  };
  const dom = load(client);
  try {
    dom.window.dispatchEvent(new dom.window.CustomEvent('euplus:access-mode-changed', { detail: { mode: 'account', frontId: 'empreender', identityKey: 'account-A' } }));
    await open(dom, '#certificado/curso-01');
    const page = dom.window.document;
    page.querySelector('input[type="checkbox"]').checked = true;
    [...page.querySelectorAll('button')].find((button) => button.textContent.includes('Registrar consentimento de emissão')).click();
    await tick();
    page.querySelector('input.text-input').value = 'Ana Silva';
    sevenBooks(dom);
    await open(dom, '#certificado/curso-01');
    page.querySelector('input[type="checkbox"]').checked = true;
    [...page.querySelectorAll('button')].find((button) => button.textContent.includes('Registrar consentimento de emissão')).click();
    await tick();
    page.querySelector('input.text-input').value = 'Ana Silva';
    [...page.querySelectorAll('button')].find((button) => button.textContent.includes('Emitir certificado oficial')).click();
    await tick();
    const renderedText = dom.window.document.body.textContent;
    assert.match(renderedText, /Certificado de Formação EU\+ Empreender/);
    assert.match(renderedText, /Bruno Vieira/);
    assert.match(renderedText, /Administrador · CRA-ES 28692/);
    assert.match(renderedText, /Certificado emitido nos termos do art\. 42 da Lei nº 9\.394\/1996 \(LDB\)/);
    assert.match(renderedText, /não é diploma oficial/);
    assert.match(renderedText, /REAL-COMPLETE/);
  } finally { dom.window.close(); }
});

test('retorno tardio incompleto com token válido só volta para a identidade A após troca de conta', async () => {
  const token = 'd'.repeat(64);
  let release;
  const client = {
    hasSession: () => true,
    setCertificateConsent: async () => ({ saved: true }),
    saveCertificateEvidence: async () => ({ saved: true }),
    getCourseCertificationStatus: async () => ({ eligible: true }),
    issueCourseCertificate: async () => new Promise((resolve) => { release = resolve; }),
  };
  const dom = load(client);
  try {
    const mode = (identityKey) => dom.window.dispatchEvent(new dom.window.CustomEvent('euplus:access-mode-changed', { detail: { mode: 'account', frontId: 'empreender', identityKey } }));
    mode('account-A');
    await open(dom, '#certificado/curso-01');
    const page = dom.window.document;
    page.querySelector('input[type="checkbox"]').checked = true;
    [...page.querySelectorAll('button')].find((button) => button.textContent.includes('Registrar consentimento de emissão')).click();
    await tick();
    page.querySelector('input.text-input').value = 'Ana Silva';
    sevenBooks(dom);
    await open(dom, '#certificado/curso-01');
    page.querySelector('input[type="checkbox"]').checked = true;
    [...page.querySelectorAll('button')].find((button) => button.textContent.includes('Registrar consentimento de emissão')).click();
    await tick();
    page.querySelector('input.text-input').value = 'Ana Silva';
    [...page.querySelectorAll('button')].find((button) => button.textContent.includes('Emitir certificado oficial')).click();
    await tick();
    assert.equal(typeof release, 'function');

    mode('account-B');
    release({ issued: true, displayRevocationToken: token });
    await tick(); await tick();
    assert.doesNotMatch(dom.window.document.body.textContent, new RegExp(token));

    dom.window.dispatchEvent(new dom.window.CustomEvent('euplus:access-mode-changed', { detail: { mode: 'temporary', frontId: 'empreender' } }));
    mode('account-A');
    await tick();
    assert.match(dom.window.document.body.textContent, new RegExp(token));
    assert.doesNotMatch(dom.window.document.body.textContent, /Código:/);
  } finally { dom.window.close(); }
});

test('mini-prova aprovada exibe exatamente um convite de contribuição voluntária', async () => {
  const client = {
    hasSession: () => true,
    startFinalAssessment: async () => ({ attemptToken: 'approved-attempt', prompt: 'Enunciado', rubric: ['critério'] }),
    submitFinalAssessment: async () => ({ passed: true, message: 'Aprovada' })
  };
  const dom = load(client);
  await open(dom, '#prova/curso-01');
  dom.window.document.querySelector('button.button-primary').click(); await tick();
  await submitAssessment(dom);
  assert.equal(dom.window.document.querySelectorAll('.assessment-contribution-invitation').length, 1);
  assert.equal(dom.window.document.querySelectorAll('.assessment-contribution-invitation .contribution-message').length, 1);
  assert.match(dom.window.document.querySelector('.assessment-contribution-invitation .contribution-message').textContent, /Você recebeu aqui conteúdo de qualidade/);
  assert.equal(dom.window.document.querySelector('.assessment-contribution-invitation a').href, 'https://www.asaas.com/000/c/sn1pse2obv3fpi7w');
  dom.window.close();
});

test('mini-prova reprovada não exibe convite de contribuição', async () => {
  const client = {
    hasSession: () => true,
    startFinalAssessment: async () => ({ attemptToken: 'failed-attempt', prompt: 'Enunciado', rubric: ['critério'] }),
    submitFinalAssessment: async () => ({ passed: false, message: 'Reprovada' })
  };
  const dom = load(client);
  await open(dom, '#prova/curso-01');
  dom.window.document.querySelector('button.button-primary').click(); await tick();
  await submitAssessment(dom);
  assert.equal(dom.window.document.querySelectorAll('.assessment-contribution-invitation').length, 0);
  dom.window.close();
});

test('erro no envio da mini-prova não exibe convite de contribuição', async () => {
  const client = {
    hasSession: () => true,
    startFinalAssessment: async () => ({ attemptToken: 'error-attempt', prompt: 'Enunciado', rubric: ['critério'] }),
    submitFinalAssessment: async () => { throw new Error('falha de rede'); }
  };
  const dom = load(client);
  await open(dom, '#prova/curso-01');
  dom.window.document.querySelector('button.button-primary').click(); await tick();
  await submitAssessment(dom);
  assert.equal(dom.window.document.querySelectorAll('.assessment-contribution-invitation').length, 0);
  assert.match(dom.window.document.querySelector('.assessment-card .status-line').textContent, /Não foi possível enviar/);
  dom.window.close();
});

test('nova tentativa remove convite obsoleto e uma nova aprovação não duplica', async () => {
  let attempt = 0;
  const client = {
    hasSession: () => true,
    startFinalAssessment: async () => ({ attemptToken: `attempt-${++attempt}`, prompt: 'Enunciado', rubric: ['critério'] }),
    submitFinalAssessment: async () => ({ passed: true, message: 'Aprovada' })
  };
  const dom = load(client);
  await open(dom, '#prova/curso-01');
  const start = dom.window.document.querySelector('button.button-primary');
  start.click(); await tick();
  await submitAssessment(dom);
  assert.equal(dom.window.document.querySelectorAll('.assessment-contribution-invitation').length, 1);
  start.click(); await tick();
  assert.equal(dom.window.document.querySelectorAll('.assessment-contribution-invitation').length, 0);
  await submitAssessment(dom);
  assert.equal(dom.window.document.querySelectorAll('.assessment-contribution-invitation').length, 1);
  dom.window.close();
});

test('consentimento de emissão não é pré-marcado após logout e novo login, inclusive com retorno tardio', async () => {
  let backendConsent = true;
  let release;
  let consentCalls = 0;
  const calls = [];
  const client = {
    hasSession: () => true,
    setCertificateConsent: (value) => {
      calls.push(value);
      consentCalls += 1;
      if (consentCalls === 1) { backendConsent = value; return Promise.resolve({ saved: true }); }
      return new Promise((resolve) => { release = () => { resolve({ saved: true }); }; });
    }
  };
  const dom = load(client);
  const mode = (identityKey, modeName = 'account') => dom.window.dispatchEvent(new dom.window.CustomEvent('euplus:access-mode-changed', { detail: { mode: modeName, frontId: 'empreender', identityKey } }));
  try {
    mode('account-A');
    await open(dom, '#certificado/curso-01');
    const checkbox = () => dom.window.document.querySelector('input[type="checkbox"]');
    assert.equal(checkbox().checked, false);
    checkbox().checked = true;
    [...dom.window.document.querySelectorAll('button')].find((button) => button.textContent.includes('Registrar consentimento de emissão')).click();
    await tick();
    assert.deepEqual(calls, [true]);
    await open(dom, '#trilha');
    await open(dom, '#certificado/curso-01');
    assert.equal(checkbox().checked, true, 'consentimento confirmado permanece marcado na mesma geração da sessão');
    checkbox().checked = false;
    checkbox().dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    await open(dom, '#trilha');
    await open(dom, '#certificado/curso-01');
    assert.equal(checkbox().checked, false, 'alterar o checkbox invalida a confirmação em memória');

    mode('', 'temporary');
    mode('account-A');
    await open(dom, '#certificado/curso-01');
    assert.equal(backendConsent, true);
    assert.equal(checkbox().checked, false);

    checkbox().checked = true;
    [...dom.window.document.querySelectorAll('button')].find((button) => button.textContent.includes('Registrar consentimento de emissão')).click();
    checkbox().checked = false;
    mode('', 'temporary');
    backendConsent = false;
    release();
    await tick();
    mode('account-A');
    await open(dom, '#certificado/curso-01');
    assert.equal(backendConsent, false);
    assert.equal(checkbox().checked, false);
    assert.deepEqual(calls, [true, true]);
  } finally { dom.window.close(); }
});
