const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const ui = require('../integrada/euplus-sync-ui.js');

const tick = () => new Promise((resolve) => setImmediate(resolve));
const emptyState = () => ({ modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} });

function client(calls) {
  return {
    isEnabled: true,
    requestEmailCode: async () => ({ sent: true }),
    confirmEmailCode: async () => ({ accountId: 'account-a', state: { saveProgressConsent: false } }),
    clearSession() { calls.clear += 1; },
    getContactMaterialsConsent: async () => ({ consented: false }),
  };
}

async function login(dom, mounted) {
  const p = mounted.panel;
  p.querySelector('[data-action="open-login"]').click();
  p.querySelector('[data-login] [name=email]').value = 'ana@example.com';
  p.querySelector('[data-login]').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  p.querySelector('[data-login] [name=code]').value = '123456';
  p.querySelector('[data-login]').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick(); await tick();
}

test('modo temporário continua aberto, logout real e reload não exigem passe guest', async () => {
  const calls = { clear: 0 };
  const dom = new JSDOM('<!doctype html><section id="root"></section>', { url: 'http://localhost/empreender/' });
  let state = { modules: { aula: { concluida: true } }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
  const mounted = ui.mount({ root: dom.window.document.querySelector('#root'), eventTarget: dom.window, frontId: 'empreender', client: client(calls), getState: () => state, clearState: () => { state = emptyState(); } });
  await login(dom, mounted);
  const p = mounted.panel;
  assert.equal(p.querySelector('[data-account]').hidden, false);
  p.querySelector('[data-action="logout"]').click();
  assert.equal(calls.clear, 1);
  assert.equal(p.querySelector('[data-entry]').hidden, false);
  p.querySelector('[data-action="study"]').click();
  assert.match(p.querySelector('[data-status]').textContent, /sem conta e sem código/i);
  mounted.destroy(); dom.window.close();

  const reload = new JSDOM('<!doctype html><section id="root"></section>', { url: 'http://localhost/empreender/' });
  const second = ui.mount({ root: reload.window.document.querySelector('#root'), eventTarget: reload.window, frontId: 'empreender', client: client({ clear: 0 }) });
  assert.equal(second.panel.querySelector('[data-entry]').hidden, false, 'reload inicia em modo aberto');
  assert.equal(second.panel.querySelector('[data-action="open-login"]').hidden, false);
  second.destroy(); reload.window.close();
});
