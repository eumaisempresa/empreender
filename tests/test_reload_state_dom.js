const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const TEST_TEXT = 'TESTE ' + 'x'.repeat(139); // 145 caracteres
const TEST_STATE = { modules: {}, books: { 'curso-01': { '2': TEST_TEXT } }, assessments: {}, certificates: {}, profile: {}, journey: {} };

function loadIsolatedDom() {
  const dom = new JSDOM('<!doctype html><main id="app"></main><p id="save-status"></p><button id="export-backup"></button><button id="clear-data"></button>', {
    url: 'https://published.example/empreender/',
    runScripts: 'outside-only',
  });
  const { window } = dom;
  window.fetch = () => new Promise(() => {});
  window.scrollTo = () => {};
  window.eval(fs.readFileSync(path.join(ROOT, 'progress.js'), 'utf8'));
  window.eval(fs.readFileSync(path.join(ROOT, 'integrada/euplus-course-progress.js'), 'utf8'));
  window.eval(fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8'));
  return dom;
}

test('JSDOM isolado reproduz que a sessão em memória some no reload', () => {
  const first = loadIsolatedDom();
  assert.equal(first.window.EUPlusFrontStagingBridge.replaceLearningState(TEST_STATE), true);
  assert.equal(first.window.EUPlusFrontStagingBridge.getLearningState().books['curso-01']['2'], TEST_TEXT);
  first.window.close();

  const afterReload = loadIsolatedDom();
  assert.deepEqual(JSON.parse(JSON.stringify(afterReload.window.EUPlusFrontStagingBridge.getLearningState())), {
    modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {},
  });
  afterReload.window.close();
});

test('mensagem de perda aparece antes da saída e não promete importação', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /Seu progresso e suas respostas ficam somente nesta sessão\. Ao fechar ou recarregar a página, eles serão perdidos\./);
  assert.match(html, /imprimir ou salvar o Book em PDF e baixar uma cópia dos dados/i);
  assert.match(html, /não pode ser importada automaticamente/i);
});

test('contratos de conta e temporário permanecem distintos', () => {
  const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert.match(app, /accessMode === 'temporary' \? TEMPORARY_SESSION_WARNING : ''/);
  assert.match(app, /accessMode === 'account'/);
  assert.match(app, /window\.EUPlusFrontStagingBridge/);
  assert.match(app, /euplus:access-mode-changed/);
  const syncUi = fs.readFileSync(path.join(ROOT, 'integrada/euplus-sync-ui.js'), 'utf8');
  const adapter = fs.readFileSync(path.join(ROOT, 'euplus-sync-adapter.js'), 'utf8');
  const config = fs.readFileSync(path.join(ROOT, 'euplus-mf-config.js'), 'utf8');
  assert.match(adapter, /root\.EUPlusMF_STAGING_ENABLED === true/);
  assert.match(config, /EUPlusMF_STAGING_ENABLED = true/);
  assert.match(config, /EUPlusMF_CERTIFICATE_ENABLED = false/);
  assert.doesNotMatch(config, /mfSyntheticV18/);
  assert.match(syncUi, /Sincronização não configurada/);
  assert.doesNotMatch(app, /syncEnabled/);
});
