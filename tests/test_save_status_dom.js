const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const ui = require('../integrada/euplus-sync-ui.js');

const FRONT_ID = path.basename(process.cwd());
const future = new Date(Date.now() + 86400000).toISOString();
const pendingMessage = 'Andamento atualizado nesta sessão; aguardando confirmação da conta.';

class MapStorage {
  constructor() { this.data = new Map(); }
  getItem(key) { return this.data.has(key) ? this.data.get(key) : null; }
  setItem(key, value) { this.data.set(key, String(value)); }
  removeItem(key) { this.data.delete(key); }
}

function clientStub(overrides = {}) {
  let optedIn = false;
  return {
    isEnabled: true,
    setOptIn: (value) => { optedIn = value; },
    isOptedIn: () => optedIn,
    validateCourseAccess: async () => ({ valid: true, expiresAt: future }),
    requestCourseAccessCode: async (email) => ({ sent: true, email }),
    verifyCourseAccessCode: async (email, code) => ({ accessToken: 'test-token', expiresAt: future }),
    requestEmailCode: async (email) => ({ sent: true, email }),
    confirmEmailCode: async (email, code) => ({ accountId: 'account-test', expiresAt: future }),
    getContactMaterialsConsent: async () => ({ consented: false }),
    consentLearning: async () => {},
    getLearningState: async () => ({ found: false }),
    saveLearningState: async () => ({ saved: true, revision: 1 }),
    ...overrides,
  };
}

function setup(client, syncOptions = {}) {
  const storage = new MapStorage();
  storage.setItem(ui.ACCESS_KEY_PREFIX + FRONT_ID, JSON.stringify({ frontId: FRONT_ID, accessToken: 'test-token', expiresAt: future }));
  const dom = new JSDOM('<!doctype html><p id="save-status">' + pendingMessage + '</p><section id="root"></section>', { url: 'http://localhost/' + FRONT_ID + '/' });
  const mounted = ui.mount({ root: dom.window.document.getElementById('root'), storage, frontId: FRONT_ID, client, title: 'EU+', ...syncOptions });
  return { dom, mounted };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

async function resume(mounted) {
  const panel = mounted.panel;
  const win = panel.ownerDocument.defaultView;
  panel.querySelector('[data-send] input[name=email]').value = 'aluno@example.com';
  panel.querySelector('[data-send]').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  panel.querySelector('[data-verify] input[name=code]').value = '123456';
  panel.querySelector('[data-verify]').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  panel.querySelector('[data-action=temporary]').click();
  panel.querySelector('[data-action=temporary-resume]').click();
  await tick();
  panel.querySelector('[data-action=request-account-code]').click();
  await tick();
  panel.querySelector('[data-verify] input[name=code]').value = '654321';
  panel.querySelector('[data-verify]').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
  await tick(); await tick();
}

test('resposta positiva do salvamento atualiza painel e faixa superior', async () => {
  const { dom, mounted } = setup(clientStub());
  try {
    await resume(mounted);
    assert.equal(dom.window.document.getElementById('save-status').textContent, 'Andamento salvo na conta.');
    assert.match(mounted.panel.querySelector('[data-status]').textContent, /sincronizado/);
  } finally {
    mounted.destroy(); dom.window.close();
  }
});

test('restauração do estado remoto atualiza a faixa superior', async () => {
  const remote = { modules: { curso: { '1': { passed: true } } }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
  let local = {};
  const client = clientStub({ getLearningState: async () => ({ found: true, revision: 4, state: remote }) });
  const { dom, mounted } = setup(client, {
    getState: () => local,
    replaceState: (state, isCurrent) => { if (!isCurrent()) return false; local = state; return true; },
  });
  try {
    await resume(mounted);
    assert.deepEqual(local, remote);
    assert.equal(dom.window.document.getElementById('save-status').textContent, 'Andamento recuperado da conta.');
    assert.match(mounted.panel.querySelector('[data-status]').textContent, /sincronizado/);
  } finally {
    mounted.destroy(); dom.window.close();
  }
});

test('falha do servidor não mostra confirmação positiva na faixa', async () => {
  const client = clientStub({ saveLearningState: async () => ({ saved: false }) });
  const { dom, mounted } = setup(client);
  try {
    await resume(mounted);
    assert.equal(dom.window.document.getElementById('save-status').textContent, pendingMessage);
    assert.match(mounted.panel.querySelector('[data-status]').textContent, /sincronização não confirmada/);
  } finally {
    mounted.destroy(); dom.window.close();
  }
});
