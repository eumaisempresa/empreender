const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const ui = require('../integrada/euplus-sync-ui.js');

const tick = () => new Promise((resolve) => setImmediate(resolve));
const future = new Date(Date.now() + 86400000).toISOString();
const emptyState = () => ({ modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} });

function clientStub(calls, overrides = {}) {
  let optedIn = false;
  return {
    isEnabled: true,
    setOptIn(value) { optedIn = value === true; },
    isOptedIn() { return optedIn; },
    clearSession() { calls.clear += 1; optedIn = false; },
    requestEmailCode(email) { calls.request.push(email); return Promise.resolve({ sent: true }); },
    confirmEmailCode(email, code) {
      calls.confirm.push({ email, code });
      return Promise.resolve({ accountId: 'account-contract', state: { saveProgressConsent: true }, expiresAt: future });
    },
    getContactMaterialsConsent() { return Promise.resolve({ consented: false }); },
    consentLearning() { calls.consent += 1; return Promise.resolve({ consented: true }); },
    getLearningState() { calls.load += 1; return Promise.resolve({ found: false }); },
    saveLearningState(state, revision) { calls.save.push({ state, revision }); return Promise.resolve({ saved: true, revision: 1 }); },
    ...overrides,
  };
}

function setup(client, getState, replaceState) {
  const dom = new JSDOM('<!doctype html><section id="root"></section>');
  const mounted = ui.mount({
    root: dom.window.document.querySelector('#root'),
    eventTarget: dom.window,
    frontId: 'empreender',
    client,
    getState,
    replaceState,
  });
  return { dom, mounted };
}

async function login(dom, mounted, email = 'aluno@example.com') {
  const panel = mounted.panel;
  panel.querySelector('[data-action="open-login"]').click();
  panel.querySelector('[data-login] [name=email]').value = email;
  panel.querySelector('[data-login]').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  panel.querySelector('[data-login] [name=code]').value = '123456';
  panel.querySelector('[data-login]').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  await tick();
}

test('login por request/confirmEmailCode salva o estado somente após confirmação positiva', async () => {
  const calls = { request: [], confirm: [], consent: 0, load: 0, save: [], clear: 0 };
  const state = { modules: { aula: { concluida: true } }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
  const client = clientStub(calls);
  const { dom, mounted } = setup(client, () => state);
  try {
    await login(dom, mounted);
    assert.deepEqual(calls.request, ['aluno@example.com']);
    assert.deepEqual(calls.confirm, [{ email: 'aluno@example.com', code: '123456' }]);
    assert.equal(calls.consent, 1);
    assert.equal(calls.load, 1);
    assert.equal(calls.save.length, 1);
    assert.deepEqual(calls.save[0].state, state);
    assert.match(mounted.panel.querySelector('[data-status]').textContent, /andamento sincronizado/i);
    assert.equal(mounted.panel.querySelector('[data-account]').hidden, false);
  } finally {
    mounted.destroy();
    dom.window.close();
  }
});

test('login restaura progresso remoto quando não há estado local genuíno', async () => {
  const calls = { request: [], confirm: [], consent: 0, load: 0, save: [], clear: 0 };
  const remote = { modules: { curso: { concluida: true } }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
  let state = emptyState();
  const client = clientStub(calls, { getLearningState: () => { calls.load += 1; return Promise.resolve({ found: true, revision: 7, state: remote }); } });
  const { dom, mounted } = setup(client, () => state, (next, isCurrent) => { if (!isCurrent()) return false; state = next; return true; });
  try {
    await login(dom, mounted);
    assert.deepEqual(state, remote);
    assert.equal(calls.load, 1);
    assert.equal(calls.save.length, 0);
    assert.match(mounted.panel.querySelector('[data-status]').textContent, /andamento sincronizado/i);
  } finally {
    mounted.destroy();
    dom.window.close();
  }
});

test('salvamento não confirmado mantém estado local e não publica falsa mensagem de sucesso', async () => {
  const calls = { request: [], confirm: [], consent: 0, load: 0, save: [], clear: 0 };
  const state = { modules: { local: { concluida: true } }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
  const client = clientStub(calls, { saveLearningState: (snapshot) => { calls.save.push(snapshot); return Promise.resolve({ saved: false }); } });
  const { dom, mounted } = setup(client, () => state);
  try {
    await login(dom, mounted);
    const status = mounted.panel.querySelector('[data-status]').textContent;
    assert.match(status, /sincronização não confirmada/i);
    assert.doesNotMatch(status, /andamento sincronizado|andamento salvo/i);
    assert.deepEqual(state.modules, { local: { concluida: true } });
  } finally {
    mounted.destroy();
    dom.window.close();
  }
});

test('logout invalida operação de restauração atrasada e não reativa a conta', async () => {
  const calls = { request: [], confirm: [], consent: 0, load: 0, save: [], clear: 0 };
  let release;
  let state = emptyState();
  const client = clientStub(calls, { getLearningState: () => { calls.load += 1; return new Promise((resolve) => { release = resolve; }); } });
  const { dom, mounted } = setup(client, () => state, (next, isCurrent) => { if (!isCurrent()) return false; state = next; return true; });
  try {
    await login(dom, mounted);
    assert.equal(calls.load, 1);
    mounted.panel.querySelector('[data-action="logout"]').click();
    release({ found: true, revision: 9, state: { modules: { leaked: { concluida: true } } } });
    await tick();
    await tick();
    assert.equal(mounted.panel.querySelector('[data-account]').hidden, true);
    assert.equal(mounted.panel.querySelector('[data-entry]').hidden, false);
    assert.deepEqual(state, emptyState());
    assert.match(mounted.panel.querySelector('[data-status]').textContent, /saiu da conta/i);
    assert.equal(calls.clear, 1);
  } finally {
    mounted.destroy();
    dom.window.close();
  }
});
