const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const ui = require('../integrada/euplus-sync-ui.js');

const FRONT_ID = require('node:path').basename(process.cwd());
const future = new Date(Date.now() + 86400000).toISOString();
const emptyState = () => ({ modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} });
const tick = () => new Promise((resolve) => setImmediate(resolve));

class MapStorage {
  constructor() { this.data = new Map(); }
  getItem(key) { return this.data.has(key) ? this.data.get(key) : null; }
  setItem(key, value) { this.data.set(key, String(value)); }
  removeItem(key) { this.data.delete(key); }
}

function clientStub(calls, overrides = {}) {
  let optedIn = false;
  return {
    isEnabled: true,
    setOptIn(value) { optedIn = value; },
    isOptedIn() { return optedIn; },
    clearSession() { calls.clear += 1; },
    requestCourseAccessCode(email) { calls.guestRequest += 1; calls.lastEmail = email; return Promise.resolve({ sent: true }); },
    verifyCourseAccessCode(email, code) { calls.guestConfirm += 1; calls.lastCode = code; return Promise.resolve({ accessToken: 'guest-pass', expiresAt: future }); },
    requestEmailCode(email) { calls.accountRequest += 1; calls.lastEmail = email; return Promise.resolve({ sent: true }); },
    confirmEmailCode(email, code) { calls.accountConfirm += 1; calls.lastCode = code; return Promise.resolve({ accountId: 'account-' + FRONT_ID, expiresAt: future }); },
    registerAccount() { calls.register += 1; return Promise.resolve({ accountId: 'account-' + FRONT_ID, expiresAt: future }); },
    getContactMaterialsConsent() { return Promise.resolve({ consented: false }); },
    consentLearning() { calls.consent += 1; return Promise.resolve(); },
    getLearningState() { calls.load += 1; return Promise.resolve({ found: false }); },
    saveLearningState() { calls.save += 1; return Promise.resolve({ saved: true, revision: 1 }); },
    ...overrides,
  };
}

async function guestUnlock(mounted) {
  const panel = mounted.panel;
  const win = panel.ownerDocument.defaultView;
  panel.querySelector('[data-send] input[name=email]').value = 'aluno@example.com';
  panel.querySelector('[data-send]').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  panel.querySelector('[data-verify] input[name=code]').value = '123456';
  panel.querySelector('[data-verify]').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
}

function mount(client, state, replaceState) {
  const dom = new JSDOM('<!doctype html><p id="save-status"></p><section id="root"></section>');
  const mounted = ui.mount({
    root: dom.window.document.getElementById('root'), storage: new MapStorage(), frontId: FRONT_ID,
    client, getState: () => state, replaceState,
  });
  return { dom, mounted };
}

test('fluxo v8 temporário → cadastro → logout → reentrada usa request/confirmEmailCode sem reload', async () => {
  const calls = { guestRequest: 0, guestConfirm: 0, accountRequest: 0, accountConfirm: 0, register: 0, consent: 0, load: 0, save: 0, clear: 0 };
  const state = { modules: { aula: { concluida: true } }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
  const dom = new JSDOM('<!doctype html><section id="root"></section>');
  const client = clientStub(calls);
  const mounted = ui.mount({ root: dom.window.document.querySelector('#root'), storage: new MapStorage(), frontId: FRONT_ID, client, getState: () => state });
  try {
    await guestUnlock(mounted);
    const panel = mounted.panel;
    panel.querySelector('[data-action="temporary"]').click();
    assert.equal(panel.querySelector('[data-temporary-reentry]').hidden, false);
    assert.equal(calls.consent, 0);

    panel.querySelector('[data-action="temporary-register"]').click();
    panel.querySelector('[data-register] input[name=firstName]').value = 'Ana';
    panel.querySelector('[data-register] input[name=currentRole]').value = 'Analista';
    panel.querySelector('[data-register] input[name=desiredRole]').value = 'Gestora';
    panel.querySelector('[data-register] input[name=email]').value = 'aluno@example.com';
    panel.querySelector('[data-register] input[name=saveProgress]').checked = true;
    panel.querySelector('[data-register]').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
    await tick(); await tick();
    assert.equal(calls.register, 1);
    assert.equal(calls.consent, 1);
    assert.equal(state.modules.aula.concluida, true);

    panel.querySelector('[data-action="logout"]').click();
    assert.equal(panel.querySelector('[data-send]').hidden, false);
    await guestUnlock(mounted);
    panel.querySelector('[data-action="temporary"]').click();
    panel.querySelector('[data-action="temporary-resume"]').click();
    await tick();
    assert.equal(calls.accountRequest, 0);
    panel.querySelector('[data-action="request-account-code"]').click();
    await tick();
    assert.equal(calls.accountRequest, 1);
    panel.querySelector('[data-verify] input[name=code]').value = '654321';
    panel.querySelector('[data-verify]').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
    await tick(); await tick();
    assert.equal(calls.accountConfirm, 1);
    assert.match(panel.querySelector('[data-status]').textContent, /sincronizado|Cadastro retomado/);
    assert.equal(state.modules.aula.concluida, true);
  } finally { mounted.destroy(); dom.window.close(); }
});

test('identidade v8 troca estado, restaura remoto e expõe conflito sem sobrescrever', async () => {
  let state = { modules: { local: { concluida: true } }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
  const remote = { modules: { remote: { concluida: true } }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
  const calls = { guestRequest: 0, guestConfirm: 0, accountRequest: 0, accountConfirm: 0, register: 0, consent: 0, load: 0, save: 0, clear: 0 };
  const client = clientStub(calls, {
    getLearningState: () => Promise.resolve({ found: true, revision: 4, state: remote }),
  });
  const coordinator = ui.createCoordinator({ client, getState: () => state, clearState: () => { state = emptyState(); }, replaceState: (next, isCurrent) => { if (!isCurrent()) return false; state = next; return true; } });
  coordinator.setIdentity('identity-a');
  await assert.rejects(() => coordinator.syncAll(), (error) => error && error.conflict === true);
  assert.deepEqual(state, { modules: { local: { concluida: true } }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} });
  await coordinator.resolveConflict('remote');
  assert.deepEqual(state, remote);
  coordinator.setIdentity('identity-b');
  assert.deepEqual(state, emptyState());
  coordinator.close();
});
