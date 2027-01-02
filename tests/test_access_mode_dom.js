const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const FRONT_ID = 'empreender';
const ROOT = path.join(__dirname, '..');

function loadUi(fetchImpl = () => new Promise(() => {}), url = 'http://localhost/' + FRONT_ID + '/', { includeAccessRoot = true } = {}) {
  const accessMarkup = includeAccessRoot ? '<section id="euplus-sync-root"></section>' : '';
  const dom = new JSDOM(`<!doctype html><title>EU+</title><a class="skip-link" href="#public-course-summary">Pular para o catálogo</a><header><nav aria-label="Navegação principal"><a href="#trilha">Trilha</a></nav></header><section id="public-course-summary"></section>${accessMarkup}<main id="app" tabindex="-1"></main><p id="save-status"></p><button id="export-backup"></button><button id="clear-data"></button>`, {
    url,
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

function focusTestManifest() {
  return Array.from({ length: 10 }, (_, index) => {
    const courseId = `curso-${String(index + 1).padStart(2, '0')}`;
    return {
      course_id: courseId,
      title: `Curso de teste ${index + 1}`,
      summary: 'Resumo de teste.',
      objective: 'Objetivo de teste.',
      estimated_minutes: 60,
      module_files: Array.from({ length: 7 }, (_, moduleIndex) => `${courseId}-modulo-${moduleIndex + 1}.json`),
      final_assessment: { title: 'Mini-prova', challenge: 'Desafio de teste.', rubric: ['critério'] }
    };
  });
}

function emptyLearningState() {
  return { modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
}

test('catálogo inicial e rerender automático não focam main; primeira ordem preserva skip-link e rota real foca main', async () => {
  const fetchImpl = (url) => url === './data/cursos.json'
    ? Promise.resolve({ ok: true, json: () => Promise.resolve(focusTestManifest()) })
    : Promise.resolve({ ok: true, json: () => Promise.resolve({ number: Number(url.match(/modulo-(\d+)\.json$/)[1]), title: 'Módulo de teste', outcome: 'Resultado.', lesson: 'Microaula final.', activity: 'Atividade.', book_prompt: 'Registro.', quiz: { question: '?', options: ['A', 'B'], answer_index: 0, explanation: 'Explicação.' } }) });
  const dom = loadUi(fetchImpl);
  const { window } = dom;
  const app = window.document.getElementById('app');
  const skip = window.document.querySelector('.skip-link');
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(app.textContent, /10 cursos/);
  assert.notEqual(window.document.activeElement, app, 'render inicial do catálogo não deve focar main');
  assert.ok(skip.compareDocumentPosition(window.document.querySelector('nav')) & window.Node.DOCUMENT_POSITION_FOLLOWING, 'skip-link fica antes da navegação');
  assert.ok(window.document.querySelector('nav').compareDocumentPosition(app) & window.Node.DOCUMENT_POSITION_FOLLOWING, 'skip-link/navegação precedem main no fluxo do documento');

  skip.focus();
  assert.equal(window.document.activeElement, skip, 'skip-link continua sendo um alvo focável');
  assert.equal(window.EUPlusFrontStagingBridge.replaceLearningState(emptyLearningState()), true);
  assert.equal(window.document.activeElement, skip, 'rerender automático do mesmo catálogo não rouba o foco');

  const routeChanged = new Promise((resolve) => window.addEventListener('hashchange', resolve, { once: true }));
  window.location.hash = '#curso/curso-01';
  await routeChanged;
  for (let attempt = 0; attempt < 50 && !app.textContent.includes('Microaula final.'); attempt += 1) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(window.document.activeElement, app, 'transição real para rota interna foca main');
  const returnedToCatalog = new Promise((resolve) => window.addEventListener('hashchange', resolve, { once: true }));
  window.location.hash = '#trilha';
  await returnedToCatalog;
  assert.equal(window.document.activeElement, app, 'retorno real à trilha mantém o destino de foco em main');
  dom.window.close();
});

test('hashes #acesso e #euplus-sync-root continuam focando o destino de acesso após render e rerender', async () => {
  const fetchImpl = (url) => url === './data/cursos.json'
    ? Promise.resolve({ ok: true, json: () => Promise.resolve(focusTestManifest()) })
    : new Promise(() => {});
  for (const hash of ['#acesso', '#euplus-sync-root']) {
    const dom = loadUi(fetchImpl, `http://localhost/${FRONT_ID}/${hash}`);
    const { window } = dom;
    const accessRoot = window.document.getElementById('euplus-sync-root');
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(window.document.activeElement, accessRoot, `${hash}: destino inicial de acesso focado`);
    window.EUPlusFrontStagingBridge.replaceLearningState(emptyLearningState());
    assert.equal(window.document.activeElement, accessRoot, `${hash}: rerender mantém o foco no destino de acesso`);
    dom.window.close();
  }
});

test('o contorno global mantém largura e deslocamento com dourado de contraste adequado', () => {
  const styles = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
  assert.match(styles, /a:focus-visible,button:focus-visible,input:focus-visible,textarea:focus-visible\{outline:3px solid #8a672d;outline-offset:3px\}/i);
});


test('ambos os hashes de acesso focam painel em transição e usam main se o painel não existe', async () => {
  const fetchImpl = (url) => url === './data/cursos.json'
    ? Promise.resolve({ ok: true, json: () => Promise.resolve(focusTestManifest()) })
    : new Promise(() => {});
  for (const hash of ['#acesso', '#euplus-sync-root']) {
    const withPanel = loadUi(fetchImpl, 'http://localhost/' + FRONT_ID + '/#trilha');
    const panelWindow = withPanel.window;
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    const panelHashChanged = new Promise((resolve) => panelWindow.addEventListener('hashchange', resolve, { once: true }));
    panelWindow.location.hash = hash;
    await panelHashChanged;
    assert.equal(panelWindow.document.activeElement, panelWindow.document.getElementById('euplus-sync-root'), `${hash}: transição foca painel`);
    withPanel.window.close();

    const withoutPanel = loadUi(fetchImpl, 'http://localhost/' + FRONT_ID + '/#trilha', { includeAccessRoot: false });
    const fallbackWindow = withoutPanel.window;
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    const fallbackHashChanged = new Promise((resolve) => fallbackWindow.addEventListener('hashchange', resolve, { once: true }));
    fallbackWindow.location.hash = hash;
    await fallbackHashChanged;
    assert.equal(fallbackWindow.document.activeElement, fallbackWindow.document.getElementById('app'), `${hash}: transição usa main de fallback`);
    withoutPanel.window.close();

    const initial = loadUi(fetchImpl, 'http://localhost/' + FRONT_ID + '/' + hash, { includeAccessRoot: false });
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(initial.window.document.activeElement, initial.window.document.getElementById('app'), `${hash}: inicial usa main de fallback`);
    initial.window.close();
  }
});

test('deep link inicial e mudança de hash aguardam o conteúdo do curso antes de focar main', async () => {
  const manifest = focusTestManifest();
  const requests = [];
  const fetchImpl = (url) => {
    if (url === './data/cursos.json') return Promise.resolve({ ok: true, json: () => Promise.resolve(manifest) });
    return new Promise((resolve) => requests.push({ url, resolve }));
  };
  const moduleData = (url) => {
    const number = Number(url.match(/modulo-(\d+)\.json$/)[1]);
    return { number, title: `Módulo ${number}`, outcome: 'Resultado.', lesson: 'Microaula final.', activity: 'Atividade.', book_prompt: 'Registro.', quiz: { question: '?', options: ['A', 'B'], answer_index: 0, explanation: 'Explicação.' } };
  };
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const direct = loadUi(fetchImpl, 'http://localhost/' + FRONT_ID + '/#curso/curso-01');
  const directMain = direct.window.document.getElementById('app');
  await tick(); await tick();
  assert.equal(requests.length, 7);
  assert.notEqual(direct.window.document.activeElement, directMain, 'loading de módulos não deve consumir foco inicial');
  requests.splice(0).forEach(({ url, resolve }) => resolve({ ok: true, json: () => Promise.resolve(moduleData(url)) }));
  for (let index = 0; index < 10 && !directMain.textContent.includes('Microaula final.'); index += 1) await tick();
  assert.equal(direct.window.document.activeElement, directMain);
  direct.window.close();
});
