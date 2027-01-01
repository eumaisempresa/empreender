const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const ui = require('../integrada/euplus-sync-ui.js');

const tick = () => new Promise((resolve) => setImmediate(resolve));
const profile = { firstName: 'Ana', currentRole: 'Analista', desiredRole: 'Gestora', email: 'ana@example.com', whatsapp: '' };

function makeClient(results, calls) {
  let optedIn = false;
  return {
    isEnabled: true,
    setOptIn(value) { optedIn = value; calls.optIns.push(value); },
    isOptedIn() { return optedIn; },
    clearSession() { calls.clears += 1; },
    requestEmailCode() { return Promise.resolve({ sent: true }); },
    confirmEmailCode() { calls.logins += 1; return Promise.resolve(results.shift()); },
    getAccountState() { return null; },
    getContactMaterialsConsent() { return Promise.resolve({ consented: false }); },
    consentLearning() { calls.consents += 1; return Promise.resolve(); },
    getLearningState() { calls.loads += 1; return Promise.resolve({ found: false }); },
    saveLearningState() { calls.saves += 1; return Promise.resolve({ saved: true, revision: 1 }); }
  };
}

async function openLoginAndSubmit(dom, mounted, email = profile.email) {
  const panel = mounted.panel;
  panel.querySelector('[data-action="open-login"]').click();
  const emailInput = panel.querySelector('[data-login] [name=email]');
  emailInput.value = email;
  emailInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  const form = panel.querySelector('[data-login]');
  const codeInput = form.querySelector('[name=code]');
  codeInput.value = '';
  form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  codeInput.value = '123456';
  codeInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
}

test('A logouta limpa o estado, publica temporary e B sem consentimento não sincroniza Books de A', async () => {
  const dom = new JSDOM('<!doctype html><section id="root"></section>');
  let state = { modules: { a: { concluida: true } }, books: { bookA: { text: 'privado' } }, assessments: {}, certificates: {}, profile: {}, journey: {} };
  const calls = { clears: 0, consents: 0, loads: 0, saves: 0, logins: 0, optIns: [] };
  const events = [];
  dom.window.addEventListener('euplus:access-mode-changed', (event) => events.push(event.detail));
  const client = makeClient([
    { accountId: 'account-a', state: { saveProgressConsent: true } },
    { accountId: 'account-b', state: { saveProgressConsent: false } }
  ], calls);
  const mounted = ui.mount({
    root: dom.window.document.querySelector('#root'), eventTarget: dom.window, frontId: 'empreender', client,
    getState: () => state, clearState: () => { calls.clears += 1; state = { modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} }; },
    replaceState: (next, guard) => { if (!guard()) return false; state = next; return true; }
  });
  openLoginAndSubmit(dom, mounted); await tick(); await tick();
  assert.equal(calls.consents, 0);
  assert.deepEqual(events.at(-1), { mode: 'account', frontId: 'empreender', identityKey: 'account-a', isNewAccount: false });
  mounted.panel.querySelector('[data-action="logout"]').click();
  assert.equal(calls.clears, 2);
  assert.deepEqual(events.at(-1), { mode: 'temporary', frontId: 'empreender', identityKey: '', isNewAccount: false });
  assert.deepEqual(state.books, {});
  openLoginAndSubmit(dom, mounted, 'b@example.com'); await tick(); await tick();
  assert.equal(calls.logins, 2);
  assert.equal(calls.consents, 0);
  assert.equal(calls.saves, 1);
  assert.deepEqual(events.at(-1), { mode: 'account', frontId: 'empreender', identityKey: 'account-b', isNewAccount: false });
  assert.match(mounted.panel.querySelector('[data-account-label]').textContent, /somente neste navegador/);
  mounted.destroy(); dom.window.close();
});

test('resposta tardia da conta A não reativa a UI nem aplica estado após logout', async () => {
  const dom = new JSDOM('<!doctype html><section id="root"></section>');
  let release;
  let state = { modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
  const calls = { clears: 0, consents: 0, loads: 0, saves: 0, logins: 0, optIns: [] };
  const client = makeClient([{ accountId: 'account-a', state: { saveProgressConsent: true } }], calls);
  client.getLearningState = () => { calls.loads += 1; return new Promise((resolve) => { release = resolve; }); };
  const mounted = ui.mount({
    root: dom.window.document.querySelector('#root'), eventTarget: dom.window, frontId: 'empreender', client,
    getState: () => state, clearState: () => { calls.clears += 1; state = { modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} }; },
    replaceState: (next, guard) => { if (!guard()) return false; state = next; return true; }
  });
  openLoginAndSubmit(dom, mounted); await tick();
  assert.equal(calls.loads, 1);
  mounted.panel.querySelector('[data-action="logout"]').click();
  release({ found: true, revision: 2, state: { modules: { leaked: { concluida: true } }, books: { leaked: true } } });
  await tick(); await tick();
  assert.equal(mounted.panel.querySelector('[data-account]').hidden, true);
  assert.equal(mounted.panel.querySelector('[data-entry]').hidden, false);
  assert.deepEqual(state.books, {});
  mounted.destroy(); dom.window.close();
});
