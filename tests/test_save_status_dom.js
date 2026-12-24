const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const ui = require('../integrada/euplus-sync-ui.js');

const tick = () => new Promise((resolve) => setImmediate(resolve));
const emptyState = () => ({ modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} });

function make(overrides = {}, state = { modules: { aula: { concluida: true } }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} }) {
  const dom = new JSDOM('<!doctype html><p id="save-status">Ainda não confirmado.</p><section id="root"></section>');
  const calls = { load: 0, save: 0, consent: 0 };
  const client = {
    isEnabled: true,
    requestEmailCode: async () => ({ sent: true }),
    confirmEmailCode: async () => ({ accountId: 'account-a', state: { saveProgressConsent: true } }),
    consentLearning: async () => { calls.consent += 1; },
    getLearningState: async () => { calls.load += 1; return { found: false }; },
    saveLearningState: async () => { calls.save += 1; return { saved: true, revision: 2 }; },
    ...overrides,
  };
  const mounted = ui.mount({ root: dom.window.document.querySelector('#root'), eventTarget: dom.window, client, getState: () => state });
  return { dom, mounted, calls, state };
}

async function login(x) {
  const p = x.mounted.panel;
  p.querySelector('[data-action="open-login"]').click();
  p.querySelector('[data-login] [name=email]').value = 'ana@example.com';
  p.querySelector('[data-login]').dispatchEvent(new x.dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  p.querySelector('[data-login] [name=code]').value = '123456';
  p.querySelector('[data-login]').dispatchEvent(new x.dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick(); await tick();
}

test('status salvo só aparece após confirmação saved:true', async () => {
  const x = make();
  await login(x);
  assert.equal(x.calls.save, 1);
  assert.match(x.mounted.panel.querySelector('[data-status]').textContent, /andamento sincronizado/i);
  x.mounted.destroy(); x.dom.window.close();
});

test('status recuperado só aparece após restauração confirmada restored/saved', async () => {
  const remote = { modules: { remoto: { concluida: true } }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
  let state = emptyState();
  const x = make({
    getLearningState: async () => ({ found: true, revision: 7, state: remote }),
    saveLearningState: async () => { throw new Error('não deve salvar ao restaurar'); },
  }, state);
  x.mounted.destroy(); x.dom.window.close();
  const dom = new JSDOM('<!doctype html><p id="save-status">Pendente.</p><section id="root"></section>');
  const client = {
    isEnabled: true, requestEmailCode: async () => ({ sent: true }),
    confirmEmailCode: async () => ({ accountId: 'account-a', state: { saveProgressConsent: true } }),
    consentLearning: async () => {}, getLearningState: async () => ({ found: true, revision: 7, state: remote }),
    saveLearningState: async () => { throw new Error('não deve salvar ao restaurar'); },
  };
  const mounted = ui.mount({ root: dom.window.document.querySelector('#root'), client, getState: () => state, replaceState: (next, guard) => { if (!guard()) return false; state = next; return true; } });
  const y = { dom, mounted };
  await login(y);
  assert.deepEqual(state, remote);
  assert.match(mounted.panel.querySelector('[data-status]').textContent, /andamento sincronizado/i);
  assert.doesNotMatch(mounted.panel.querySelector('[data-status]').textContent, /não confirmada/i);
  mounted.destroy(); dom.window.close();
});

test('saved:false mantém aviso pendente e nunca publica sucesso', async () => {
  const x = make({ saveLearningState: async () => ({ saved: false }) });
  await login(x);
  const status = x.mounted.panel.querySelector('[data-status]').textContent;
  assert.match(status, /sincronização não confirmada/i);
  assert.doesNotMatch(status, /andamento sincronizado|andamento salvo/i);
  x.mounted.destroy(); x.dom.window.close();
});
