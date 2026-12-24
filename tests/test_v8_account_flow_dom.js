const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const ui = require('../integrada/euplus-sync-ui.js');

const tick = () => new Promise((resolve) => setImmediate(resolve));
const emptyState = () => ({ modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} });

function make(results, calls) {
  return {
    isEnabled: true,
    requestEmailCode(email) { calls.requests.push(email); return Promise.resolve({ sent: true }); },
    confirmEmailCode(email, code) { calls.confirmations.push({ email, code }); return Promise.resolve(results.shift()); },
    consentLearning() { calls.consent += 1; return Promise.resolve(); },
    getLearningState() { calls.load += 1; return Promise.resolve({ found: false }); },
    saveLearningState() { calls.save += 1; return Promise.resolve({ saved: true, revision: 1 }); },
    clearSession() { calls.clear += 1; },
  };
}

async function login(dom, mounted, email) {
  const p = mounted.panel;
  p.querySelector('[data-action="open-login"]').click();
  p.querySelector('[data-login] [name=email]').value = email;
  p.querySelector('[data-login]').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  p.querySelector('[data-login] [name=code]').value = '654321';
  p.querySelector('[data-login]').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick(); await tick();
}

test('fluxo atual estudo aberto → login OTP → logout → novo login sem endpoint de passe', async () => {
  const calls = { requests: [], confirmations: [], consent: 0, load: 0, save: 0, clear: 0 };
  const dom = new JSDOM('<!doctype html><section id="root"></section>');
  const client = make([{ accountId: 'account-a', state: { saveProgressConsent: true } }, { accountId: 'account-b', state: { saveProgressConsent: false } }], calls);
  const mounted = ui.mount({ root: dom.window.document.querySelector('#root'), eventTarget: dom.window, client });
  await login(dom, mounted, 'a@example.com');
  assert.equal(calls.requests.length, 1);
  assert.equal(calls.confirmations[0].email, 'a@example.com');
  assert.equal(calls.consent, 1);
  mounted.panel.querySelector('[data-action="logout"]').click();
  await login(dom, mounted, 'b@example.com');
  assert.equal(calls.requests.length, 2);
  assert.equal(calls.confirmations[1].email, 'b@example.com');
  assert.equal(calls.consent, 1, 'conta B sem opt-in não sincroniza');
  assert.match(mounted.panel.querySelector('[data-account-label]').textContent, /somente neste navegador/i);
  mounted.destroy(); dom.window.close();
});

test('identidade nova começa sem estado privado da conta anterior', async () => {
  let state = { modules: { A: { concluida: true } }, books: { privado: true }, assessments: {}, certificates: {}, profile: {}, journey: {} };
  const calls = { requests: [], confirmations: [], consent: 0, load: 0, save: 0, clear: 0 };
  const dom = new JSDOM('<!doctype html><section id="root"></section>');
  const client = make([{ accountId: 'account-a', state: { saveProgressConsent: true } }, { accountId: 'account-b', state: { saveProgressConsent: true } }], calls);
  const mounted = ui.mount({ root: dom.window.document.querySelector('#root'), eventTarget: dom.window, client, getState: () => state, clearState: () => { state = emptyState(); }, replaceState: (next, guard) => { if (!guard()) return false; state = next; return true; } });
  await login(dom, mounted, 'a@example.com');
  mounted.panel.querySelector('[data-action="logout"]').click();
  await login(dom, mounted, 'b@example.com');
  assert.deepEqual(state, emptyState());
  assert.equal(calls.confirmations.length, 2);
  mounted.destroy(); dom.window.close();
});
