const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const FRONT_ID = 'empreender';
const ROOT = path.join(__dirname, '..');

function loadUi(fetchImpl = () => new Promise(() => {})) {
  const dom = new JSDOM('<!doctype html><title>EU+</title><section id="public-course-summary"></section><section id="euplus-sync-root"></section><main id="app"></main><p id="save-status"></p><button id="export-backup"></button><button id="clear-data"></button>', {
    url: 'http://localhost/' + FRONT_ID + '/',
    runScripts: 'outside-only',
  });
  const { window } = dom;
  window.confirm = () => true;
  window.scrollTo = () => {};
  window.HTMLElement.prototype.scrollIntoView = () => {};
  // The access-mode transitions are synchronous; callers can provide a manifest fixture when needed.
  window.fetch = fetchImpl;
  window.eval(fs.readFileSync(path.join(ROOT, 'progress.js'), 'utf8'));
  window.eval(fs.readFileSync(path.join(ROOT, 'integrada', 'euplus-course-progress.js'), 'utf8'));
  window.eval(fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8'));
  return dom;
}

function emitUiAccessMode(window, detail) {
  // This is the same real DOM event contract emitted by the sync UI, not a direct bridge call.
  window.dispatchEvent(new window.CustomEvent('euplus:access-mode-changed', { detail }));
}

function stateWithMarker(marker) {
  return { modules: { marker: { value: marker } }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
}

test('app carregado reage a eventos DOM reais: A→B, temporário, locked/expiração, limpeza e outra frente', () => {
  const dom = loadUi();
  const { window } = dom;
  const bridge = window.EUPlusFrontStagingBridge;
  assert.equal(bridge.getMode(), 'temporary');

  emitUiAccessMode(window, { mode: 'account', frontId: 'outra-frente', identityKey: 'A' });
  assert.equal(bridge.getMode(), 'temporary', 'evento de outra frente não altera o acesso público desta trilha');

  emitUiAccessMode(window, { mode: 'account', frontId: FRONT_ID, identityKey: 'A' });
  assert.equal(bridge.getMode(), 'account');
  assert.equal(bridge.replaceLearningState(stateWithMarker('A')), true);
  assert.equal(bridge.getLearningState().modules.marker.value, 'A');

  emitUiAccessMode(window, { mode: 'account', frontId: FRONT_ID, identityKey: 'B' });
  assert.equal(bridge.getMode(), 'account');
  assert.equal(Object.keys(bridge.getLearningState().modules).length, 0, 'troca A→B limpa o estado da identidade anterior');

  assert.equal(bridge.replaceLearningState(stateWithMarker('temporary-source')), true);
  emitUiAccessMode(window, { mode: 'temporary', frontId: FRONT_ID });
  assert.equal(bridge.getMode(), 'temporary');
  assert.equal(Object.keys(bridge.getLearningState().modules).length, 0, 'entrada temporária não conserva estado de conta');
  assert.match(window.document.getElementById('save-status').textContent, /^Seu progresso fica somente nesta sessão\. Se fechar ou recarregar esta página, as respostas podem se perder\./);

  emitUiAccessMode(window, { mode: 'account', frontId: FRONT_ID, identityKey: 'A' });
  assert.equal(bridge.replaceLearningState(stateWithMarker('logout')), true);
  emitUiAccessMode(window, { mode: 'locked', frontId: FRONT_ID, expiresAt: 'expired' });
  assert.equal(bridge.getMode(), 'temporary');
  assert.equal(Object.keys(bridge.getLearningState().modules).length, 0, 'logout/expiração limpa o estado imediatamente');
  assert.doesNotMatch(window.document.getElementById('save-status').textContent, /Valide seu e-mail/);

  dom.window.close();
});

test('logout/expiração bloqueia visualmente Book ativo e navegação direta', () => {
  const dom = loadUi();
  const { window } = dom;
  window.location.hash = '#book/curso-01';
  emitUiAccessMode(window, { mode: 'account', frontId: FRONT_ID, identityKey: 'account-a' });
  // Simula a tela que estava aberta antes de sair, sem depender do carregamento da rede.
  window.document.getElementById('app').innerHTML = '<article><h1>Book do curso</h1><textarea>texto privado</textarea></article>';
  emitUiAccessMode(window, { mode: 'locked', frontId: FRONT_ID, expiresAt: 'expired' });
  const main = window.document.getElementById('app');
  assert.match(main.textContent, /Acesso liberado/);
  assert.doesNotMatch(main.textContent, /Book do curso/);
  assert.equal(main.querySelector('textarea'), null);
  assert.doesNotMatch(window.document.getElementById('save-status').textContent, /Valide seu e-mail/);
  dom.window.close();
});

test('catálogo aparece após manifesto e carrega sob demanda só os sete módulos do curso aberto', async () => {
  const moduleRequests = [];
  const pendingModules = [];
  const manifest = Array.from({ length: 10 }, (_, courseIndex) => {
    const courseId = `curso-${String(courseIndex + 1).padStart(2, '0')}`;
    return {
      course_id: courseId,
      title: `Curso de teste ${courseIndex + 1}`,
      summary: 'Resumo de teste.',
      objective: 'Objetivo de teste.',
      estimated_workload_hours: 1,
      module_files: Array.from({ length: 7 }, (_, moduleIndex) => `${courseId}-modulo-${moduleIndex + 1}.json`),
      final_assessment: { title: 'Mini-prova', challenge: 'Desafio de teste.', rubric: ['critério 1'] }
    };
  });
  const fetchImpl = (url) => {
    if (url === './data/cursos.json') return Promise.resolve({ ok: true, json: () => Promise.resolve(manifest) });
    moduleRequests.push(url);
    return new Promise((resolve) => pendingModules.push({ url, resolve }));
  };
  const dom = loadUi(fetchImpl);
  const { window } = dom;
  const moduleData = (url) => {
    const number = Number(url.match(/modulo-(\d+)\.json$/)[1]);
    return {
      number,
      title: `Módulo ${number}`,
      outcome: 'Resultado de teste.',
      lesson: 'Microaula de teste.',
      activity: 'Atividade de teste.',
      book_prompt: 'Pergunta de teste.',
      quiz: { question: 'Pergunta?', options: ['A', 'B'], answer_index: 0, explanation: 'Feedback de teste.' }
    };
  };
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

  emitUiAccessMode(window, { mode: 'temporary', frontId: FRONT_ID });
  await tick();
  assert.match(window.document.getElementById('app').textContent, /10 cursos/);
  assert.equal(moduleRequests.length, 0, 'a entrada não deve aguardar nem baixar os 70 módulos');

  window.location.hash = '#curso/curso-01/modulo/1';
  await tick();
  assert.equal(moduleRequests.length, 7, 'abrir um curso baixa apenas seus sete módulos');
  assert.match(window.document.getElementById('app').textContent, /Acesso liberado/);
  assert.match(window.document.getElementById('app').textContent, /Carregando os módulos do curso/);
  const loadingStatus = window.document.getElementById('course-loading-status');

  pendingModules[0].resolve({ ok: true, json: () => Promise.resolve(moduleData(pendingModules[0].url)) });
  await tick();
  await tick();
  assert.match(window.document.getElementById('app').textContent, /1 de 7 módulos carregados/);
  assert.equal(window.document.getElementById('course-loading-status'), loadingStatus, 'atualiza o progresso sem reconstruir/refocar a página');

  pendingModules.slice(1).forEach(({ url, resolve }) => resolve({ ok: true, json: () => Promise.resolve(moduleData(url)) }));
  await tick();
  await tick();
  assert.match(window.document.getElementById('app').textContent, /Microaula de teste/);
  assert.equal(moduleRequests.length, 7);
  assert.equal(window.document.getElementById('public-course-summary').hidden, true, 'catálogo de apresentação fica oculto na rota interna');
  assert.equal(window.document.getElementById('euplus-sync-root').hidden, true, 'acesso global fica oculto na rota interna');
  assert.equal(window.document.querySelector('#app h1')?.textContent, 'Módulo 1', 'o conteúdo interno mantém seu H1 principal');
  window.location.hash = '#trilha';
  await tick();
  assert.equal(window.document.getElementById('public-course-summary').hidden, false, 'catálogo retorna na homepage da trilha');
  assert.equal(window.document.getElementById('euplus-sync-root').hidden, false, 'acesso retorna na homepage da trilha');
  dom.window.close();
});
