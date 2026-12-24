const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const ui = require('../integrada/euplus-sync-ui.js');

const tick = () => new Promise((resolve) => setImmediate(resolve));
const emptyState = () => ({ modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} });

function setup(overrides = {}, initialState = emptyState()) {
  const dom = new JSDOM('<!doctype html><section id="root"></section>');
  let state = initialState;
  const calls = { request: 0, confirm: 0, consent: 0, clear: 0, optIns: [] };
  const client = {
    isEnabled: true,
    setOptIn(value) { calls.optIns.push(value); },
    isOptedIn() { return calls.optIns.at(-1) === true; },
    clearSession() { calls.clear += 1; },
    requestEmailCode() { calls.request += 1; return Promise.resolve({ sent: true }); },
    confirmEmailCode() { calls.confirm += 1; return Promise.resolve({ accountId: 'account-a', state: { saveProgressConsent: true } }); },
    consentLearning() { calls.consent += 1; return Promise.resolve({ consented: true }); },
    getLearningState() { return Promise.resolve({ found: false }); },
    saveLearningState() { return Promise.resolve({ saved: true, revision: 1 }); },
    ...overrides,
  };
  const mounted = ui.mount({
    root: dom.window.document.querySelector('#root'), eventTarget: dom.window, frontId: 'empreender', client,
    getState: () => state,
    clearState: () => { state = emptyState(); calls.clear += 1; },
    replaceState: (next, guard) => { if (!guard()) return false; state = next; return true; },
  });
  return { dom, mounted, client, calls, getState: () => state };
}

async function login(x, email = 'ana@example.com') {
  const p = x.mounted.panel;
  p.querySelector('[data-action="open-login"]').click();
  p.querySelector('[data-login] [name=email]').value = email;
  p.querySelector('[data-login]').dispatchEvent(new x.dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  p.querySelector('[data-login] [name=code]').value = '123456';
  p.querySelector('[data-login]').dispatchEvent(new x.dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick(); await tick();
}

test('logout encerra opt-in efetivo e limpa sessão sem revogar consentimento durável', async () => {
  const x = setup();
  await login(x);
  assert.equal(x.mounted.panel.querySelector('[data-account]').hidden, false);
  assert.equal(x.calls.consent, 1);
  x.mounted.panel.querySelector('[data-action="logout"]').click();
  assert.equal(x.calls.clear, 2, 'limpa coordenador e sessão do cliente');
  assert.equal(x.mounted.panel.querySelector('[data-account]').hidden, true);
  assert.equal(x.mounted.panel.querySelector('[data-entry]').hidden, false);
  assert.deepEqual(x.getState(), emptyState());
  assert.equal(x.calls.consent, 1, 'logout não chama revogação de consentimento durável');
  assert.match(x.mounted.panel.querySelector('[data-status]').textContent, /saiu da conta/i);
  x.mounted.destroy(); x.dom.window.close();
});

test('sessão expirada limpa acesso privado mas mantém estudo aberto', async () => {
  const x = setup({ getLearningState: () => Promise.reject(Object.assign(new Error('sessão expirada'), { code: 'SESSION_EXPIRED' })) });
  await login(x);
  assert.equal(x.calls.clear, 2);
  assert.equal(x.mounted.panel.querySelector('[data-account]').hidden, true);
  assert.equal(x.mounted.panel.querySelector('[data-entry]').hidden, false);
  x.mounted.panel.querySelector('[data-action="study"]').click();
  assert.match(x.mounted.panel.querySelector('[data-status]').textContent, /sem conta e sem código/i);
  x.mounted.destroy(); x.dom.window.close();
});

test('resposta tardia de restauração não reativa a conta após logout nem contamina nova conta', async () => {
  let release;
  const remoteA = { modules: { privadoA: { concluida: true } }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
  const x = setup({ getLearningState: () => new Promise((resolve) => { release = resolve; }) }, emptyState());
  await login(x);
  x.mounted.panel.querySelector('[data-action="logout"]').click();
  release({ found: true, revision: 4, state: remoteA });
  await tick(); await tick();
  assert.equal(x.mounted.panel.querySelector('[data-account]').hidden, true);
  assert.deepEqual(x.getState(), emptyState());
  x.mounted.destroy(); x.dom.window.close();
});
