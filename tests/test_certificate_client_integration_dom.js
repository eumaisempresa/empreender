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
function load(client, certificateEnabled) {
  const dom = new JSDOM('<main id="app" tabindex="-1"></main><p id="save-status"></p><button id="export-backup"></button><button id="clear-data"></button>', { url: 'https://example.test/empreender/', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.scrollTo = () => {};
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  dom.window.fetch = (url) => url === './data/cursos.json'
    ? Promise.resolve({ ok: true, json: () => Promise.resolve(manifest) })
    : Promise.resolve({ ok: true, json: () => Promise.resolve(moduleData(Number(url.match(/m(\d+)\.json/)[1]))) });
  dom.window.EUPlusMF_CERTIFICATE_ENABLED = arguments.length < 2 ? true : certificateEnabled;
  dom.window.EUPlusFinalAvailabilityClient = { getFinalAvailabilityReadOnly: () => Promise.resolve({ available: true }) };
  if (client) dom.window.EUPlusCertificateClient = client;
  dom.window.eval(fs.readFileSync(path.join(ROOT, 'progress.js'), 'utf8'));
  dom.window.eval(fs.readFileSync(path.join(ROOT, 'integrada', 'euplus-course-progress.js'), 'utf8'));
  dom.window.eval(fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8'));
  return dom;
}
async function open(dom, hash) { dom.window.location.hash = hash; for (let i = 0; i < 4; i += 1) await tick(); }
async function submitAssessment(dom) {
  const text = dom.window.document.querySelector('#official-assessment-curso-01');
  const justification = dom.window.document.querySelector('#official-justification-curso-01');
  text.value = 'x'.repeat(160); text.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  justification.value = 'y'.repeat(90); justification.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  dom.window.document.querySelectorAll('.official-assessment-content input[type=\"checkbox\"]').forEach((input) => input.dispatchEvent(new dom.window.Event('change', { bubbles: true })));
  dom.window.document.querySelector('.official-assessment-content button.button-primary').click();
  await tick();
}

test('serviço de certificados falha fechado quando a flag não é estritamente true', async () => {
  const client = { hasSession: () => true };
  for (const flag of [undefined, false]) {
    const dom = load(client, flag);
    await open(dom, '#certificado/curso-01');
    assert.match(dom.window.document.body.textContent, /A certificação está desligada no momento/i);
    assert.equal([...dom.window.document.querySelectorAll('button')].some((button) => /Emitir certificado|Consultar elegibilidade/i.test(button.textContent)), false);
    dom.window.close();
  }
  const enabledDom = load(client, true);
  await open(enabledDom, '#certificado/curso-01');
  assert.doesNotMatch(enabledDom.window.document.body.textContent, /A certificação está desligada no momento/i);
  enabledDom.window.close();
});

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

test('prova final Empreender envia notas numéricas 0–10 para três critérios', async () => {
  let payload; const client = {
    hasSession: () => true,
    startFinalAssessment: async () => ({
      attemptToken: 'assessment-attempt', prompt: 'Enunciado', rubric: ['critério 1', 'critério 2', 'critério 3'],
      rubricScoring: { mode: 'criteria_scaled', criterionCount: 3, minScore: 0, maxScorePerCriterion: 10, step: 1, maxScore: 30, passScore: 70, passScorePercent: 70 }
    }),
    submitFinalAssessment: async (...args) => { payload = args; return { received: true, submitted: true, score: 70, passed: true }; }
  };
  const dom = load(client); await open(dom, '#prova/curso-01');
  dom.window.document.querySelector('button.button-primary').click(); await tick();
  const text = dom.window.document.querySelector('#official-assessment-curso-01');
  assert.match(dom.window.document.querySelector('.official-assessment-content').textContent, /Aprovação a partir de 70%\./);
  assert.doesNotMatch(dom.window.document.querySelector('.official-assessment-content').textContent, /70 de 30 pontos/);
  const justification = dom.window.document.querySelector('#official-justification-curso-01');
  text.value = 'x'.repeat(160); text.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  justification.value = 'y'.repeat(90); justification.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  const scores = [...dom.window.document.querySelectorAll('.official-assessment-content select')];
  assert.equal(scores.length, 3);
  for (const select of scores) { select.value = '7'; select.dispatchEvent(new dom.window.Event('change', { bubbles: true })); }
  dom.window.document.querySelector('.official-assessment-content button.button-primary').click(); await tick();
  assert.equal(payload[0], 'curso-01'); assert.equal(payload[1], 'assessment-attempt');
  assert.deepEqual(Object.keys(payload[2]).sort(), ['justification', 'rubricScores', 'text']);
  assert.equal(payload[2].text, 'x'.repeat(160)); assert.equal(payload[2].justification, 'y'.repeat(90));
  assert.deepEqual(Array.from(payload[2].rubricScores), [7, 7, 7]);
  assert.match(dom.window.document.querySelector('.assessment-card .status-line').textContent, /70%/);
  dom.window.close();
});

test('prova oficial booleana submete [true,true,false] e aceita reprovação do servidor', async () => {
  let payload;
  const client = {
    hasSession: () => true,
    startFinalAssessment: async () => ({ attemptToken: 'boolean-attempt', prompt: 'Enunciado', rubric: ['a', 'b', 'c'] }),
    submitFinalAssessment: async (...args) => { payload = args; return { submitted: true, score: 40, passed: false }; }
  };
  const dom = load(client); await open(dom, '#prova/curso-01');
  const start = dom.window.document.querySelector('.official-assessment-card > button.button-primary');
  assert.equal(start.disabled, false); start.click(); await tick();
  const content = dom.window.document.querySelector('.official-assessment-content');
  content.querySelector('textarea[id^="official-assessment-"]').value = 'x'.repeat(160);
  content.querySelector('textarea[id^="official-justification-"]').value = 'y'.repeat(90);
  const checks = [...content.querySelectorAll('input[type="checkbox"]')];
  checks[0].checked = true; checks[1].checked = true; checks[2].checked = false;
  checks.forEach((input) => input.dispatchEvent(new dom.window.Event('change', { bubbles: true })));
  const submit = content.querySelector('button.button-primary'); assert.equal(submit.disabled, false);
  submit.click(); await tick();
  assert.deepEqual(Array.from(payload[2].rubricSelections), [true, true, false]);
  assert.match(dom.window.document.querySelector('.official-assessment-card > .status-line').textContent, /não aprovada/i);
  assert.equal(dom.window.document.querySelector('.assessment-contribution-invitation'), null);
  dom.window.close();
});

test('prova oficial booleana aceita todos false e aprovação, mas fica bloqueada enquanto aguarda disponibilidade', async () => {
  let resolveAvailability; let payload;
  const pending = new Promise((resolve) => { resolveAvailability = resolve; });
  const client = {
    hasSession: () => true,
    startFinalAssessment: async () => ({ attemptToken: 'all-false-attempt', prompt: 'Enunciado', rubric: ['a', 'b', 'c'] }),
    submitFinalAssessment: async (...args) => { payload = args; return { submitted: true, score: 80, passed: true }; }
  };
  const dom = load(client); dom.window.EUPlusFinalAvailabilityClient = { getFinalAvailabilityReadOnly: () => pending };
  await open(dom, '#prova/curso-01');
  const start = dom.window.document.querySelector('.official-assessment-card > button.button-primary');
  assert.equal(start.disabled, true); start.click(); await tick();
  assert.equal(dom.window.document.querySelector('.official-assessment-content').children.length, 0);
  resolveAvailability({ available: true }); await tick(); assert.equal(start.disabled, false);
  start.click(); await tick();
  const content = dom.window.document.querySelector('.official-assessment-content');
  content.querySelector('textarea[id^="official-assessment-"]').value = 'x'.repeat(160);
  content.querySelector('textarea[id^="official-justification-"]').value = 'y'.repeat(90);
  const checks = [...content.querySelectorAll('input[type="checkbox"]')];
  checks.forEach((input) => { input.checked = false; input.dispatchEvent(new dom.window.Event('change', { bubbles: true })); });
  content.querySelector('button.button-primary').click(); await tick();
  assert.deepEqual(Array.from(payload[2].rubricSelections), [false, false, false]);
  assert.match(dom.window.document.querySelector('.official-assessment-card > .status-line').textContent, /aprovada/i);
  assert.equal(dom.window.document.querySelectorAll('.assessment-contribution-invitation').length, 1);
  dom.window.close();
});

test('sessão ausente recusa carregar prova; login em memória permite hash→carregar sem nova autenticação', async () => {
  let sessionToken = '';
  const calls = [];
  const client = {
    getSessionToken: () => sessionToken,
    hasSession: () => Boolean(sessionToken),
    getFinalAssessment: async (...args) => { calls.push(['getFinalAssessment', ...args]); return { available: true, prompt: 'Prova oficial', rubric: ['critério'] }; },
    startFinalAssessment: async (...args) => { calls.push(['startFinalAssessment', ...args]); return { attemptToken: 'session-attempt', prompt: 'Prova oficial', rubric: ['critério'] }; },
    submitFinalAssessment: async (...args) => { calls.push(['submitFinalAssessment', ...args]); return { submitted: true, score: 70, passed: true }; }
  };
  const dom = load(client);
  await open(dom, '#prova/curso-01');
  dom.window.document.querySelector('button.button-primary').click(); await tick();
  assert.match(dom.window.document.querySelector('.assessment-card .status-line').textContent, /Entre na conta autenticada/);
  sessionToken = 'session-after-login';
  await open(dom, '#trilha');
  await open(dom, '#prova/curso-01');
  dom.window.document.querySelector('button.button-primary').click(); await tick();
  assert.deepEqual(calls.slice(0, 2), [['getFinalAssessment', 'curso-01'], ['startFinalAssessment', 'curso-01']]);
  assert.equal(calls.some((call) => call[0] === 'requestEmailCode' || call[0] === 'confirmEmailCode'), false);
  dom.window.close();
});


test('envio oficial fica desabilitado até os campos mínimos e volta a desabilitar quando ficam inválidos', async () => {
  let calls = 0;
  const client = {
    hasSession: () => true,
    startFinalAssessment: async () => ({ attemptToken: 'controls-attempt', prompt: 'Enunciado', rubric: ['critério'] }),
    submitFinalAssessment: async () => { calls += 1; return { submitted: true, score: 0, passed: false }; }
  };
  const dom = load(client); await open(dom, '#prova/curso-01');
  dom.window.document.querySelector('button.button-primary').click(); await tick();
  const content = dom.window.document.querySelector('.official-assessment-content');
  const text = content.querySelector('textarea[id^="official-assessment-"]');
  const justification = content.querySelector('textarea[id^="official-justification-"]');
  const submit = content.querySelector('button.button-primary');
  assert.equal(submit.disabled, true);
  text.value = 'x'.repeat(150); text.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  justification.value = 'y'.repeat(80); justification.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  assert.equal(submit.disabled, false, 'modo booleano aceita rubric false sem exigir nota boa');
  text.value = 'curto'; text.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  assert.equal(submit.disabled, true);
  submit.click(); await tick();
  assert.equal(calls, 0, 'botão inválido não chama o serviço');
  dom.window.close();
});

test('rubrica numérica aceita zero, mas exige nota em cada critério', async () => {
  let payload;
  const client = {
    hasSession: () => true,
    startFinalAssessment: async () => ({ attemptToken: 'zero-attempt', prompt: 'Enunciado', rubric: ['a', 'b'], rubricScoring: { mode: 'criteria_scaled', criterionCount: 2, minScore: 0, maxScorePerCriterion: 10, step: 1 } }),
    submitFinalAssessment: async (...args) => { payload = args; return { submitted: true, score: 0, passed: false }; }
  };
  const dom = load(client); await open(dom, '#prova/curso-01');
  dom.window.document.querySelector('button.button-primary').click(); await tick();
  const content = dom.window.document.querySelector('.official-assessment-content');
  const text = content.querySelector('textarea[id^="official-assessment-"]');
  const justification = content.querySelector('textarea[id^="official-justification-"]');
  text.value = 'x'.repeat(150); text.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  justification.value = 'y'.repeat(80); justification.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  const selects = [...content.querySelectorAll('select')];
  selects[0].value = '0'; selects[0].dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  assert.equal(content.querySelector('button.button-primary').disabled, true);
  selects[1].value = '0'; selects[1].dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  assert.equal(content.querySelector('button.button-primary').disabled, false);
  content.querySelector('button.button-primary').click(); await tick();
  assert.deepEqual(Array.from(payload[2].rubricScores), [0, 0]);
  dom.window.close();
});

test('certificado Empreender não depende de Books nem chama salvamento de evidência', async () => {
  const calls = []; const client = {
    hasSession: () => true,
    getCourseCertificationStatus: async () => { calls.push('status'); return { eligible: false, message: 'Ainda não elegível' }; },
    setCertificateConsent: async (value) => { calls.push(['issue-consent', value]); return { saved: true, certificateConsent: value }; },
    setCertificateDisplayConsent: async (value) => { calls.push(['display-consent', value]); return { saved: true, certificateDisplayConsent: value }; },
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
  page.querySelector('input.text-input').value = 'Ana Silva'; page.querySelector('input.text-input').dispatchEvent(new dom.window.Event('input', { bubbles: true })); issue().click(); await tick();
  assert.deepEqual(calls.map((call) => Array.isArray(call) ? call[0] : call), ['issue-consent', 'status']);
  assert.doesNotMatch(page.body.textContent, /Complete os sete Books|evidência de Books/i);
  assert.equal(calls.some((call) => Array.isArray(call) && call[0] === 'issue'), false);
  assert.equal(calls.some((call) => Array.isArray(call) && call[0] === 'display-consent'), false);
  dom.window.close();
});

test('gate de emissão exige nome completo depois da elegibilidade remota', async () => {
  const client = {
    hasSession: () => true,
    setCertificateConsent: async (value) => ({ saved: true, certificateConsent: value }),
    getCourseCertificationStatus: async () => ({ eligible: true, courseId: 'curso-01', certificateConsent: true, finalAssessment: { submitted: true, complete: true, passed: true, score: 80 } })
  };
  const dom = load(client);
  try {
    dom.window.dispatchEvent(new dom.window.CustomEvent('euplus:access-mode-changed', { detail: { mode: 'account', frontId: 'empreender', identityKey: 'account-name-gate' } }));
    await open(dom, '#certificado/curso-01');
    const page = dom.window.document;
    const button = [...page.querySelectorAll('button')].find((item) => item.textContent.includes('Emitir certificado'));
    const consent = page.querySelector('input[type="checkbox"]');
    const name = page.querySelector('input.text-input');
    assert.equal(button.disabled, true);
    consent.checked = true;
    consent.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    [...page.querySelectorAll('button')].find((item) => item.textContent.includes('Registrar consentimento de emissão')).click();
    await tick(); await tick();
    assert.equal(button.disabled, true, 'sem nome impresso o botão permanece fechado mesmo com elegibilidade remota');
    name.value = 'Ana';
    name.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    assert.equal(button.disabled, true, 'um único nome não satisfaz o nome impresso completo');
    assert.match([...page.querySelectorAll('.status-line')].find((line) => line.textContent.includes('Emissão bloqueada')).textContent, /informe o nome completo/i);
    name.value = 'Ana Silva';
    name.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    assert.equal(button.disabled, false, 'nome completo válido libera o gate visual após os demais requisitos');
    assert.equal(page.querySelectorAll('input[type="checkbox"]')[1].checked, false, 'consentimento público segue separado e desmarcado');
  } finally { dom.window.close(); }
});

test('cliente ausente não fabrica certificado', async () => {
  const dom = load(null); await open(dom, '#certificado/curso-01');
  const buttons = [...dom.window.document.querySelectorAll('button')];
  assert.equal(buttons.some((button) => /Consultar elegibilidade|Emitir certificado/i.test(button.textContent)), false);
  assert.match(dom.window.document.body.textContent, /A certificação está desligada no momento/i);
  assert.equal((dom.window.document.body.textContent.match(/Para solicitar o certificado:/g) || []).length, 1, 'requisitos do certificado não aparecem duplicados');
  assert.doesNotMatch(dom.window.document.body.textContent, /REAL-|Código:/);
  dom.window.close();
});

test('rota pública do certificado exibe uma única cópia dos requisitos', async () => {
  const dom = load({});
  await open(dom, '#certificado/curso-01');
  const rule = 'Para solicitar o certificado:';
  assert.equal((dom.window.document.body.textContent.match(new RegExp(rule, 'g')) || []).length, 1, 'requisitos do certificado não aparecem duplicados na rota pública');
  dom.window.close();
});

test('emissão privada sem consentimento público nem token de display renderiza sem exigir Books', async () => {
  let evidenceCalls = 0;
  const client = {
    hasSession: () => true,
    setCertificateConsent: async () => ({ saved: true, certificateConsent: true }),
    setCertificateDisplayConsent: async () => ({ saved: true, certificateDisplayConsent: true }),
    getCourseCertificationStatus: async () => ({ eligible: true, courseId: 'curso-01', certificateConsent: true, finalAssessment: { submitted: true, complete: true, passed: true, score: 70 } }),
    issueCourseCertificate: async () => ({ issued: true, printedName: 'Ana Silva', issuedAt: '2026-12-24T12:00:00.000Z', verificationCode: 'REAL-COMPLETE' }),
    saveCertificateEvidence: async () => { evidenceCalls += 1; throw new Error('não deve ser chamado'); }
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
    page.querySelector('input.text-input').dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    [...page.querySelectorAll('button')].find((button) => button.textContent.includes('Emitir certificado')).click();
    await tick();
    const renderedText = dom.window.document.body.textContent;
    assert.equal(evidenceCalls, 0);
    assert.equal(page.querySelectorAll('input[type="checkbox"]')[1].checked, false);
    assert.match(renderedText, /Certificado de Formação EU\+ Empreender/);
    assert.match(renderedText, /Bruno Vieira/);
    assert.match(renderedText, /Administrador · CRA-ES 28692/);
    assert.match(renderedText, /Certificado emitido nos termos do art\. 42 da Lei nº 9\.394\/1996 \(LDB\)/);
    assert.match(renderedText, /não é diploma oficial/);
    assert.match(renderedText, /REAL-COMPLETE/);
  } finally { dom.window.close(); }
});

test('retorno tardio incompleto com token válido é descartado após troca de conta', async () => {
  const token = 'd'.repeat(64);
  let release;
  const client = {
    hasSession: () => true,
    setCertificateConsent: async () => ({ saved: true, certificateConsent: true }),
    getCourseCertificationStatus: async () => ({ eligible: true, courseId: 'curso-01', certificateConsent: true, finalAssessment: { submitted: true, complete: true, passed: true, score: 70 } }),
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
    page.querySelector('input.text-input').dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    [...page.querySelectorAll('button')].find((button) => button.textContent.includes('Emitir certificado')).click();
    await tick();
    assert.equal(typeof release, 'function');

    mode('account-B');
    release({ issued: true, displayRevocationToken: token });
    await tick(); await tick();
    assert.doesNotMatch(dom.window.document.body.textContent, new RegExp(token));

    dom.window.dispatchEvent(new dom.window.CustomEvent('euplus:access-mode-changed', { detail: { mode: 'temporary', frontId: 'empreender' } }));
    mode('account-A');
    await tick();
    assert.doesNotMatch(dom.window.document.body.textContent, new RegExp(token));
    assert.doesNotMatch(dom.window.document.body.textContent, /Código:/);
  } finally { dom.window.close(); }
});

test('retorno tardio da emissão A não atravessa logout e novo login A', async () => {
  const token = 'e'.repeat(64);
  let release;
  const client = {
    hasSession: () => true,
    setCertificateConsent: async () => ({ saved: true, certificateConsent: true }),
    getCourseCertificationStatus: async () => ({ eligible: true, courseId: 'curso-01', certificateConsent: true, finalAssessment: { submitted: true, complete: true, passed: true, score: 80 } }),
    issueCourseCertificate: async () => new Promise((resolve) => { release = resolve; })
  };
  const dom = load(client);
  try {
    const mode = (nextMode, identityKey) => dom.window.dispatchEvent(new dom.window.CustomEvent('euplus:access-mode-changed', { detail: { mode: nextMode, frontId: 'empreender', identityKey } }));
    const button = (text) => [...dom.window.document.querySelectorAll('button')].find((item) => item.textContent.includes(text));
    mode('account', 'account-A');
    await open(dom, '#certificado/curso-01');
    dom.window.document.querySelector('input[type="checkbox"]').checked = true;
    button('Registrar consentimento de emissão').click(); await tick();
    const name = dom.window.document.querySelector('input.text-input'); name.value = 'Ana Silva'; name.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    button('Emitir certificado').click(); await tick();
    assert.equal(typeof release, 'function');
    mode('temporary');
    mode('account', 'account-A');
    await open(dom, '#certificado/curso-01');
    release({ issued: true, verificationCode: 'LATE-A', printedName: 'Ana Silva', issuedAt: '2026-12-24T12:00:00.000Z', displayRevocationToken: token });
    await tick(); await tick();
    assert.doesNotMatch(dom.window.document.body.textContent, new RegExp(token));
    assert.doesNotMatch(dom.window.document.body.textContent, /LATE-A/);
    assert.equal(dom.window.document.querySelector('.certificate-paper'), null);
    assert.equal(button('Emitir certificado').disabled, true, 'a sessão A nova não recebe desbloqueio do finally obsoleto');
  } finally { dom.window.close(); }
});

test('mini-prova aprovada exibe exatamente um convite de contribuição voluntária', async () => {
  const client = {
    hasSession: () => true,
    startFinalAssessment: async () => ({ attemptToken: 'approved-attempt', prompt: 'Enunciado', rubric: ['critério'] }),
    submitFinalAssessment: async () => ({ submitted: true, score: 70, passed: true, message: 'Aprovada' })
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

test('submissão com passed verdadeiro mas sem submitted e score oficial não mostra aprovação nem convite', async () => {
  const client = {
    hasSession: () => true,
    startFinalAssessment: async () => ({ attemptToken: 'invalid-approved-attempt', prompt: 'Enunciado', rubric: ['critério'] }),
    submitFinalAssessment: async () => ({ passed: true, score: 100, message: 'resposta incompleta' })
  };
  const dom = load(client);
  await open(dom, '#prova/curso-01');
  dom.window.document.querySelector('button.button-primary').click(); await tick();
  await submitAssessment(dom);
  assert.equal(dom.window.document.querySelectorAll('.assessment-contribution-invitation').length, 0);
  assert.match(dom.window.document.querySelector('.assessment-card .status-line').textContent, /não aprovada/i);
  dom.window.close();
});

test('nota local ou resposta sem submitted verdadeiro não fabrica consentência/aprovação', async () => {
  const client = {
    hasSession: () => true,
    startFinalAssessment: async () => ({ attemptToken: 'invalid-local-attempt', prompt: 'Enunciado', rubric: ['critério'] }),
    submitFinalAssessment: async () => ({ passed: true, score: 69.99 })
  };
  const dom = load(client);
  await open(dom, '#prova/curso-01');
  dom.window.document.querySelector('button.button-primary').click(); await tick();
  await submitAssessment(dom);
  assert.equal(dom.window.document.querySelectorAll('.assessment-contribution-invitation').length, 0);
  assert.doesNotMatch(dom.window.document.querySelector('.assessment-card .status-line').textContent, /Prova aprovada/i);
  dom.window.close();
});

test('nota oficial acima de 100 não aprova nem exibe convite', async () => {
  const client = {
    hasSession: () => true,
    startFinalAssessment: async () => ({ attemptToken: 'out-of-range-score-attempt', prompt: 'Enunciado', rubric: ['critério'] }),
    submitFinalAssessment: async () => ({ submitted: true, passed: true, score: 101 })
  };
  const dom = load(client);
  await open(dom, '#prova/curso-01');
  dom.window.document.querySelector('button.button-primary').click(); await tick();
  await submitAssessment(dom);
  assert.equal(dom.window.document.querySelectorAll('.assessment-contribution-invitation').length, 0);
  assert.doesNotMatch(dom.window.document.querySelector('.assessment-card .status-line').textContent, /Prova aprovada/i);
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
    submitFinalAssessment: async () => ({ submitted: true, score: 70, passed: true, message: 'Aprovada' })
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
      if (consentCalls === 1) { backendConsent = value; return Promise.resolve({ saved: true, certificateConsent: true }); }
      return new Promise((resolve) => { release = () => { resolve({ saved: true, certificateConsent: true }); }; });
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

test('resposta genérica não confirma consentimento nem permite pedido; exibição permanece independente', async () => {
  const calls = [];
  const client = {
    hasSession: () => true,
    setCertificateConsent: async (value) => { calls.push(['issue-consent', value]); return {}; },
    setCertificateDisplayConsent: async (value) => { calls.push(['display-consent', value]); return { saved: true }; },
    getCourseCertificationStatus: async () => { calls.push('status'); return { eligible: true }; },
    issueCourseCertificate: async (...args) => { calls.push(['issue', ...args]); return { issued: true }; }
  };
  const dom = load(client);
  try {
    dom.window.dispatchEvent(new dom.window.CustomEvent('euplus:access-mode-changed', { detail: { mode: 'account', frontId: 'empreender', identityKey: 'account-unconfirmed' } }));
    await open(dom, '#certificado/curso-01');
    const page = dom.window.document;
    const button = (text) => [...page.querySelectorAll('button')].find((item) => item.textContent.includes(text));
    const boxes = () => [...page.querySelectorAll('input[type="checkbox"]')];
    boxes()[0].checked = true;
    button('Registrar consentimento de emissão').click(); await tick();
    assert.match(page.body.textContent, /não confirmou o consentimento de emissão/i);
    page.querySelector('input.text-input').value = 'Ana Silva';
    button('Emitir certificado').click(); await tick();
    assert.deepEqual(calls, [['issue-consent', true]], 'emissão não pode ser chamada após resposta genérica');
    boxes()[1].checked = true;
    button('Registrar consentimento de exibição').click(); await tick();
    assert.match(page.body.textContent, /não confirmou o consentimento de exibição/i);
    assert.equal(boxes()[0].checked, true);
    assert.equal(calls.some((item) => Array.isArray(item) && item[0] === 'issue'), false);
  } finally { dom.window.close(); }
});

test('consentimentos aceitos exigem saved e o campo semântico correspondente ao pedido', async () => {
  const calls = [];
  const client = {
    hasSession: () => true,
    setCertificateConsent: async (value) => { calls.push(['issue-consent', value]); return { saved: true, certificateConsent: value }; },
    setCertificateDisplayConsent: async (value) => { calls.push(['display-consent', value]); return { saved: true, certificateDisplayConsent: value }; },
    getCourseCertificationStatus: async () => { calls.push('status'); return { eligible: false }; },
    issueCourseCertificate: async (...args) => { calls.push(['issue', ...args]); return { issued: true }; }
  };
  const dom = load(client);
  try {
    dom.window.dispatchEvent(new dom.window.CustomEvent('euplus:access-mode-changed', { detail: { mode: 'account', frontId: 'empreender', identityKey: 'account-explicit' } }));
    await open(dom, '#certificado/curso-01');
    const page = dom.window.document;
    const button = (text) => [...page.querySelectorAll('button')].find((item) => item.textContent.includes(text));
    const boxes = [...page.querySelectorAll('input[type="checkbox"]')];
    boxes[0].checked = true; button('Registrar consentimento de emissão').click(); await tick();
    assert.match(page.body.textContent, /Consentimento de emissão registrado/i);
    boxes[1].checked = true; button('Registrar consentimento de exibição').click(); await tick();
    assert.match(page.body.textContent, /Consentimento de exibição registrado/i);
    assert.equal(calls.some((item) => Array.isArray(item) && item[0] === 'issue'), false);
    assert.deepEqual(calls, [['issue-consent', true], 'status', ['display-consent', true]]);
  } finally { dom.window.close(); }
});

test('documento emitido independe de exibição pública, mas some ao retirar emissão', async () => {
  const token = 'a'.repeat(64);
  let printCalls = 0;
  const client = {
    hasSession: () => true,
    setCertificateConsent: async (value) => ({ saved: true, certificateConsent: value }),
    setCertificateDisplayConsent: async (value) => ({ saved: true, certificateDisplayConsent: value, revocationTokens: [token] }),
    getCourseCertificationStatus: async () => ({ eligible: true, courseId: 'curso-01', certificateConsent: true, finalAssessment: { submitted: true, complete: true, passed: true, score: 70 } }),
    issueCourseCertificate: async () => ({ issued: true, verificationCode: 'V23-PRINT', printedName: 'Ana Silva', issuedAt: '2026-12-24T12:00:00.000Z', displayRevocationToken: token })
  };
  const dom = load(client);
  try {
    dom.window.print = () => { printCalls += 1; };
    dom.window.dispatchEvent(new dom.window.CustomEvent('euplus:access-mode-changed', { detail: { mode: 'account', frontId: 'empreender', identityKey: 'account-print' } }));
    await open(dom, '#certificado/curso-01');
    const buttons = () => [...dom.window.document.querySelectorAll('button')];
    const byText = (text) => buttons().find((button) => button.textContent.includes(text));
    const boxes = () => [...dom.window.document.querySelectorAll('input[type="checkbox"]')];
    boxes()[0].checked = true; byText('Registrar consentimento de emissão').click(); await tick();
    boxes()[1].checked = true; byText('Registrar consentimento de exibição').click(); await tick();
    dom.window.document.querySelector('input.text-input').value = 'Ana Silva'; dom.window.document.querySelector('input.text-input').dispatchEvent(new dom.window.Event('input', { bubbles: true })); byText('Emitir certificado').click(); await tick(); await tick();
    assert.ok(dom.window.document.querySelector('.certificate-paper'));
    byText('Imprimir / salvar em PDF').click(); assert.equal(printCalls, 1);
    boxes()[1].checked = false; boxes()[1].dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    assert.ok(dom.window.document.querySelector('.certificate-paper'), 'retirar exibição pública não remove o documento privado');
    byText('Imprimir / salvar em PDF').click(); assert.equal(printCalls, 2, 'impressão continua liberada sem exibição pública');
    boxes()[0].checked = false; boxes()[0].dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    assert.equal(dom.window.document.querySelector('.certificate-paper'), null, 'retirar emissão remove o documento imprimível');
    assert.equal(Array.from(dom.window.document.querySelectorAll('button')).some((button) => button.textContent.includes('Imprimir / salvar em PDF')), false, 'Ctrl+P não encontra documento imprimível');
    boxes()[0].checked = true; byText('Registrar consentimento de emissão').click(); await tick();
    await open(dom, '#certificado/curso-01');
    assert.ok(dom.window.document.querySelector('.certificate-paper'), 'novo aceite de emissão confirmado restaura o documento');
    assert.equal(dom.window.document.querySelector('code.private-credential-value').textContent, token, 'token privado é preservado');
  } finally { dom.window.close(); }
});

test('revogação pública não remove o certificado privado nem seu cache', async () => {
  const token = 'b'.repeat(64); let revocationCalls = 0;
  const client = {
    hasSession: () => true,
    setCertificateConsent: async (value) => ({ saved: true, certificateConsent: value }),
    setCertificateDisplayConsent: async (value) => ({ saved: true, certificateDisplayConsent: value }),
    getCourseCertificationStatus: async () => ({ eligible: true, courseId: 'curso-01', certificateConsent: true, finalAssessment: { submitted: true, complete: true, passed: true, score: 70 } }),
    issueCourseCertificate: async () => ({ issued: true, verificationCode: 'V23-REVOKE', printedName: 'Ana Silva', issuedAt: '2026-12-24T12:00:00.000Z', displayRevocationToken: token })
  };
  const dom = load(client);
  try {
    dom.window.EUPlusCertificateRevocationClient = { revokeByToken: async (value) => { revocationCalls += 1; assert.equal(value, token); return { revoked: true }; } };
    dom.window.dispatchEvent(new dom.window.CustomEvent('euplus:access-mode-changed', { detail: { mode: 'account', frontId: 'empreender', identityKey: 'account-revoke' } }));
    await open(dom, '#certificado/curso-01');
    const button = (text) => [...dom.window.document.querySelectorAll('button')].find((item) => item.textContent.includes(text));
    const boxes = [...dom.window.document.querySelectorAll('input[type="checkbox"]')];
    boxes[0].checked = true; button('Registrar consentimento de emissão').click(); await tick();
    boxes[1].checked = true; button('Registrar consentimento de exibição').click(); await tick();
    dom.window.document.querySelector('input.text-input').value = 'Ana Silva'; dom.window.document.querySelector('input.text-input').dispatchEvent(new dom.window.Event('input', { bubbles: true })); button('Emitir certificado').click(); await tick(); await tick();
    assert.ok(dom.window.document.querySelector('.certificate-paper'));
    const credentialInput = dom.window.document.querySelector('input[type="password"]'); credentialInput.value = token;
    button('Revogar exibição pública').click(); await tick();
    assert.equal(revocationCalls, 1); assert.ok(dom.window.document.querySelector('.certificate-paper'));
    assert.match(dom.window.document.body.textContent, /Exibição pública revogada/);
  } finally { dom.window.close(); }
});

test('trocar identidade não reapresenta documento nem consentimento da sessão anterior', async () => {
  const client = {
    hasSession: () => true,
    setCertificateConsent: async (value) => ({ saved: true, certificateConsent: value }),
    setCertificateDisplayConsent: async (value) => ({ saved: true, certificateDisplayConsent: value }),
    getCourseCertificationStatus: async () => ({ eligible: true, courseId: 'curso-01', certificateConsent: true, finalAssessment: { submitted: true, complete: true, passed: true, score: 70 } }),
    issueCourseCertificate: async () => ({ issued: true, verificationCode: 'V23-IDENTITY', printedName: 'Ana Silva', issuedAt: '2026-12-24T12:00:00.000Z', displayRevocationToken: 'c'.repeat(64) })
  };
  const dom = load(client);
  try {
    const mode = (identityKey) => dom.window.dispatchEvent(new dom.window.CustomEvent('euplus:access-mode-changed', { detail: { mode: 'account', frontId: 'empreender', identityKey } }));
    mode('account-A'); await open(dom, '#certificado/curso-01');
    const button = (text) => [...dom.window.document.querySelectorAll('button')].find((item) => item.textContent.includes(text));
    const boxes = [...dom.window.document.querySelectorAll('input[type="checkbox"]')];
    boxes[0].checked = true; button('Registrar consentimento de emissão').click(); await tick();
    boxes[1].checked = true; button('Registrar consentimento de exibição').click(); await tick();
    dom.window.document.querySelector('input.text-input').value = 'Ana Silva'; dom.window.document.querySelector('input.text-input').dispatchEvent(new dom.window.Event('input', { bubbles: true })); button('Emitir certificado').click(); await tick(); await tick();
    assert.ok(dom.window.document.querySelector('.certificate-paper'));
    mode('account-B'); await open(dom, '#certificado/curso-01');
    assert.equal(dom.window.document.querySelector('.certificate-paper'), null);
    assert.equal([...dom.window.document.querySelectorAll('input[type="checkbox"]')][1].checked, false);
  } finally { dom.window.close(); }
});
