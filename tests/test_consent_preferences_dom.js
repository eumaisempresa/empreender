const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const ui = require('../integrada/euplus-sync-ui.js');

const tick = () => new Promise((resolve) => setImmediate(resolve));

function setup({ saveProgressConsent = false, result, error = null } = {}) {
  const dom = new JSDOM('<!doctype html><section id="root"></section>');
  const events = [];
  const calls = [];
  let account = { saveProgressConsent, newsConsent: false };
  const client = {
    isEnabled: true,
    setOptIn() {},
    isOptedIn() { return account.saveProgressConsent === true; },
    clearSession() {},
    getAccountState() { return account; },
    requestEmailCode() { return Promise.resolve({ sent: true }); },
    confirmEmailCode() { return Promise.resolve({ accountId: 'account-a', sessionToken: 'session-a', state: account }); },
    getLearningState() { return Promise.resolve({ found: false }); },
    saveLearningState() { return Promise.resolve({ saved: true, revision: 1 }); },
    setConsentPreferences(save, news) {
      calls.push({ save, news });
      if (error) return Promise.reject(error);
      account = { ...account, saveProgressConsent: save, newsConsent: news };
      return Promise.resolve(result || { saved: true, saveProgressConsent: save, newsConsent: news });
    },
  };
  dom.window.addEventListener('euplus:access-mode-changed', (event) => events.push(event.detail));
  const mounted = ui.mount({ root: dom.window.document.querySelector('#root'), eventTarget: dom.window, frontId: 'empreender', client });
  return { dom, mounted, client, events, calls };
}

async function login(x) {
  const form = x.mounted.panel.querySelector('[data-login]');
  x.mounted.panel.querySelector('[data-action="open-login"]').click();
  form.elements.email.value = 'ana@example.com';
  form.dispatchEvent(new x.dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  form.elements.code.value = '123456';
  form.dispatchEvent(new x.dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick(); await tick();
}

test('opt-in confirmado atualiza o coordenador e publica o consentimento da mesma conta', async () => {
  const x = setup();
  await login(x);
  const panel = x.mounted.panel;
  panel.querySelector('[data-save-progress]').checked = true;
  panel.querySelector('[data-news]').checked = true;
  panel.querySelector('[data-action="save-news"]').click();
  await tick();
  assert.deepEqual(x.calls, [{ save: true, news: true }]);
  assert.equal(x.mounted.coordinator.isOptedIn(), true);
  assert.deepEqual(x.events.at(-1), { mode: 'account', frontId: 'empreender', identityKey: 'account-a', isNewAccount: false });
  x.mounted.destroy(); x.dom.window.close();
});

test('opt-out confirmado desliga sincronização sem encerrar a sessão', async () => {
  const x = setup({ saveProgressConsent: true });
  await login(x);
  const panel = x.mounted.panel;
  panel.querySelector('[data-save-progress]').checked = false;
  panel.querySelector('[data-news]').checked = false;
  panel.querySelector('[data-action="save-news"]').click();
  await tick();
  assert.deepEqual(x.calls, [{ save: false, news: false }]);
  assert.equal(x.mounted.coordinator.isOptedIn(), false);
  assert.equal(panel.querySelector('[data-account]').hidden, false);
  x.mounted.destroy(); x.dom.window.close();
});

test('falha de consentimento não publica transição nem altera sincronização', async () => {
  const x = setup({ saveProgressConsent: false, error: new Error('falha') });
  await login(x);
  const before = x.events.length;
  const panel = x.mounted.panel;
  panel.querySelector('[data-save-progress]').checked = true;
  panel.querySelector('[data-action="save-news"]').click();
  await tick();
  assert.equal(x.mounted.coordinator.isOptedIn(), false);
  assert.equal(x.events.length, before);
  assert.match(panel.querySelector('[data-status]').textContent, /Preferência não salva/);
  x.mounted.destroy(); x.dom.window.close();
});

test('preferência antiga não altera coordinator nem status após escolha mais nova', async () => {
  const x = setup();
  await login(x);
  const panel = x.mounted.panel;
  const pending = [];
  x.client.setConsentPreferences = (save, news) => new Promise((resolve) => pending.push({ save, news, resolve }));
  const save = panel.querySelector('[data-save-progress]');
  const news = panel.querySelector('[data-news]');
  save.checked = true; news.checked = true;
  panel.querySelector('[data-action="save-news"]').click();
  assert.equal(panel.querySelector('[data-action="save-news"]').disabled, true);
  save.checked = false; news.checked = false;
  panel.querySelector('[data-action="save-news"]').click();
  await tick();
  assert.equal(pending.length, 1, 'a segunda chamada deve aguardar a primeira');
  pending[0].resolve({ saved: true, saveProgressConsent: true, newsConsent: true, message: 'A' });
  await tick(); await tick();
  assert.equal(pending.length, 1, 'o segundo clique bloqueado não pode iniciar gravação real');
  assert.equal(x.mounted.coordinator.isOptedIn(), true);
  assert.match(panel.querySelector('[data-status]').textContent, /Autorização registrada/);
  x.mounted.destroy(); x.dom.window.close();
});
