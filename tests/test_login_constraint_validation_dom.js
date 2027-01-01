const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const ui = require('../integrada/euplus-sync-ui.js');

const tick = () => new Promise((resolve) => setImmediate(resolve));

function setup() {
  const dom = new JSDOM('<!doctype html><section id="root"></section>');
  const calls = { requests: [], confirmations: [] };
  const client = {
    isEnabled: true,
    requestEmailCode(email) { calls.requests.push(email); return Promise.resolve({ sent: true }); },
    confirmEmailCode(email, code) { calls.confirmations.push({ email, code }); return Promise.resolve({ accountId: 'account-a', state: {} }); },
    getContactMaterialsConsent() { return Promise.resolve({ consented: false }); },
  };
  const mounted = ui.mount({
    root: dom.window.document.querySelector('#root'),
    client,
  });
  mounted.panel.querySelector('[data-action="open-login"]').click();
  const form = mounted.panel.querySelector('[data-login]');
  form.elements.email.value = 'ana@example.com';
  return { dom, mounted, form, calls };
}

test('clique real envia código quando o campo está vazio, sem relaxar autenticação final', async () => {
  const x = setup();
  const submit = x.form.querySelector('button[type="submit"]');

  assert.equal(x.form.elements.code.required, false);
  assert.equal(x.form.checkValidity(), true);
  x.form.elements.code.value = '';
  submit.click();
  await tick();

  assert.deepEqual(x.calls.requests, ['ana@example.com']);
  assert.deepEqual(x.calls.confirmations, []);

  x.form.elements.code.value = '12345';
  assert.equal(x.form.checkValidity(), false);
  submit.click();
  await tick();
  assert.deepEqual(x.calls.confirmations, []);
  assert.deepEqual(x.calls.requests, ['ana@example.com']);

  x.form.elements.code.value = '123456';
  assert.equal(x.form.checkValidity(), true);
  submit.click();
  await tick();
  assert.deepEqual(x.calls.confirmations, [{ email: 'ana@example.com', code: '123456' }]);

  x.mounted.destroy();
  x.dom.window.close();
});

test('OTP pendente fica vinculado ao mesmo e-mail e troca de e-mail solicita novo código', async () => {
  const x = setup();
  const submit = x.form.querySelector('button[type="submit"]');
  submit.click();
  await tick();
  x.form.elements.email.value = 'outra@example.com';
  x.form.elements.code.value = '123456';
  submit.click();
  await tick();
  assert.deepEqual(x.calls.requests, ['ana@example.com', 'outra@example.com']);
  assert.deepEqual(x.calls.confirmations, []);
  x.mounted.destroy();
  x.dom.window.close();
});
